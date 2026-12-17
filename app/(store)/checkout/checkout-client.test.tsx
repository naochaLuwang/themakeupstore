import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Capacitor } from '@capacitor/core'
import CheckoutClient from './checkout-client'
import { useCart, type CartItem } from '@/components/store/use-cart'
import { evaluatePromotionSnapshot, type PromotionSnapshot } from '@/lib/promotion-preview'

const mocks=vi.hoisted(()=>({checkout:vi.fn(),place:vi.fn(),push:vi.fn(),fetch:vi.fn(),info:vi.fn(),error:vi.fn(),gift:vi.fn(),walletBalance:vi.fn(),deleteAddress:vi.fn(),validatePromo:vi.fn(),getActivePromos:vi.fn(),shippingZoneEq:vi.fn()}))
vi.mock('@/app/actions/offer-quote',()=>({getCheckoutQuote:mocks.checkout}))
vi.mock('@/app/actions/orders',()=>({placeOrder:mocks.place}))
vi.mock('@/app/actions/promo',()=>({validatePromoCode:mocks.validatePromo,getActivePromos:mocks.getActivePromos}))
vi.mock('@/app/actions/growth-rewards',()=>({claimGrowthWelcomeAndReferral:async()=>({ok:true,referralLinked:false,newlyIssuedCode:null,existingCode:null})}))
vi.mock('@/app/actions/gift-cards',()=>({validateGiftCard:mocks.gift}))
vi.mock('@/app/actions/loyalty',()=>({getAvailableBalance:async()=>100}))
vi.mock('@/app/actions/wallet',()=>({getAvailableWalletBalance:mocks.walletBalance}))
vi.mock('@/app/actions/addresses',()=>({deleteSavedAddress:mocks.deleteAddress}))
vi.mock('next/navigation',()=>({useRouter:()=>({push:mocks.push})}))
vi.mock('sonner',()=>({toast:{success:vi.fn(),error:mocks.error,info:mocks.info}}))
vi.mock('@/components/store/address-form',()=>({AddressForm:()=>null}))
vi.mock('@/utils/supabase/client',()=>({createClient:()=>({
  auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe:()=>{}}}})},
  from:()=>({select:()=>({eq:mocks.shippingZoneEq})}),
})}))
const address={id:'address',is_default:true,full_name:'Test Customer',phone:'0000000000',street:'Test street',city:'Imphal',state:'Manipur',pincode:'795001'}
const item=(variantId='dior',price=1500):CartItem=>({id:variantId,productId:variantId,variantId,name:variantId==='dior'?'Dior Rouge Blush':'Milani Lipstick',variantTitle:'Rose',
  price,mrp:price,originalPrice:price,quantity:1,stock:5,brand:'Brand',categoryId:'cat',categoryIds:['cat'],image:'/p.jpg'})
function catalog():PromotionSnapshot{return {ownerId:'customer',bxgyRules:[],giftRules:[],giftOptions:[],usedBXGY:[],usedGifts:[],expiresAt:Date.now()+30000}}
function quote(items=useCart.getState().items){
  const snapshot=catalog(),merchandise=evaluatePromotionSnapshot(items.filter(i=>!i.is_gift&&!i.is_bxgy_free).map(i=>({...i,brand:i.brand||'',categoryIds:i.categoryIds||[]})),snapshot)
  const shippingPrice=merchandise.subtotal>=3000?0:50
  return {...merchandise,previewCatalog:snapshot,shippingBasePrice:50,shippingPrice,shippingLabel:'Delivery',deliveryTimeLabel:'Tomorrow',promoDiscount:0,promoId:null,
    promoEligibleVariantIds:[],giftCardDiscount:0,coinDiscount:0,total:merchandise.subtotal-merchandise.bxgyDiscount+shippingPrice}
}
const result=()=>({success:true,quote:quote(),fingerprint:'fingerprint'})
let root:Root,container:HTMLDivElement
beforeEach(()=>{
  vi.useFakeTimers();vi.clearAllMocks();vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);vi.stubGlobal('fetch',mocks.fetch);sessionStorage.clear();localStorage.removeItem('tms:checkout-prefs:v1:customer')
  useCart.getState().clearCart();useCart.setState({offerCatalog:null});useCart.getState().applyOfferQuote(quote([item(),item('milani',1600)]))
  useCart.getState().setShippingMethod({id:'ship',name:'Delivery',price:50,delivery_time_label:'Tomorrow'});useCart.getState().setShippingPincode('795001')
  mocks.checkout.mockImplementation(async()=>result());mocks.place.mockResolvedValue({success:true,orderId:'placed'})
  mocks.walletBalance.mockResolvedValue(500)
  mocks.getActivePromos.mockResolvedValue([])
  mocks.deleteAddress.mockResolvedValue({ok:true,nextDefaultId:null})
  mocks.shippingZoneEq.mockResolvedValue({data:[{id:'zone',shipping_methods:[{id:'ship',name:'Delivery',price:50,delivery_time_label:'Tomorrow'}]}],error:null})
  mocks.fetch.mockImplementation(async()=>({ok:true,json:async()=>result()}))
  container=document.createElement('div');document.body.appendChild(container);root=createRoot(container)
})
afterEach(async()=>{await act(async()=>root.unmount());container.remove();vi.unstubAllGlobals();vi.useRealTimers();sessionStorage.clear()})
async function render(){await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid'}} initialAddresses={[address]}/>))}
async function settle(ms=0){await act(async()=>{await vi.advanceTimersByTimeAsync(ms)})}
function button(label:string){const found=[...container.querySelectorAll('button')].find(b=>b.textContent?.includes(label)||b.getAttribute('aria-label')?.includes(label));if(!found)throw Error('Missing button '+label);return found}
async function soldOut(){await act(async()=>useCart.getState().applyCartStock([{variantId:'dior',stock:0},{variantId:'milani',stock:5}],'Dior Rouge Blush is out of stock. Please remove it.'))}

it('marks a product that sells out while checkout is open and blocks new payment',async()=>{
  await render();await soldOut()
  const row=container.querySelector('[data-checkout-variant="dior"]')!
  expect(row).toHaveTextContent('Just sold out');expect(button('Update items to continue')).toBeDisabled()
  expect(button('Remove item: Dior Rouge Blush')).toBeEnabled()
  expect(container.textContent).not.toContain('Dior Rouge Blush is out of stock. Please remove it.')
  expect(mocks.checkout).not.toHaveBeenCalled();expect(mocks.place).not.toHaveBeenCalled()
})
it('removes the unavailable item in checkout, retains address/payment choices and requires review of new shipping and total',async()=>{
  await render()
  await act(async()=>button('Cash on Delivery').click())
  await soldOut()
  await act(async()=>button('Remove item: Dior Rouge Blush').click());await settle(120)
  expect(container.querySelector('[data-checkout-variant="dior"]')).toBeNull()
  expect(container.textContent).toContain('Test Customer');expect(container.textContent).toContain('Test street')
  expect(button('Review updated total')).toBeDisabled()
  expect(button('Confirm updated total')).toHaveTextContent('1,650')
  await act(async()=>button('Confirm updated total').click())
  expect(button('Place Order • COD')).toBeEnabled()
  expect(mocks.checkout).toHaveBeenCalledOnce();expect(mocks.place).not.toHaveBeenCalled()
  await act(async()=>button('Place Order • COD').click())
  expect(mocks.place).toHaveBeenCalledOnce()
  expect(mocks.place.mock.calls[0][0]).toEqual(address)
  expect(mocks.place.mock.calls[0][1].map((i:CartItem)=>i.variantId)).toEqual(['milani'])
})
it('offers a quantity correction when fewer units remain',async()=>{
  const items=[{...item(),quantity:3},item('milani',1600)]
  useCart.getState().applyOfferQuote(quote(items))
  await render()
  await act(async()=>useCart.getState().applyCartStock([{variantId:'dior',stock:2}],'Only 2 available'))
  expect(container.querySelector('[data-checkout-variant="dior"]')).toHaveTextContent('Only 2 available')
  await act(async()=>button('Use 2').click());await settle(120)
  expect(useCart.getState().items[0].quantity).toBe(2)
  expect(button('Review updated total')).toBeDisabled()
  await act(async()=>button('Confirm updated total').click())
  expect(button('Pay ₹')).toBeEnabled()
})
it('updates the affected row when stock fails the final checkout quote, without starting payment',async()=>{
  await render()
  mocks.checkout.mockResolvedValue({success:false,message:'Out of stock',stock:[{variantId:'dior',stock:0}]})
  await act(async()=>button('Pay ₹').click())
  expect(container.querySelector('[data-checkout-variant="dior"]')).toHaveTextContent('Just sold out')
  expect(button('Update items to continue')).toBeDisabled()
  expect(mocks.fetch).not.toHaveBeenCalled();expect(mocks.place).not.toHaveBeenCalled()
})
it('handles stock disappearing at payment-order creation without opening the gateway',async()=>{
  await render()
  mocks.fetch.mockResolvedValue({ok:false,json:async()=>({error:'Out of stock',stock:[{variantId:'dior',stock:0}]})})
  await act(async()=>button('Pay ₹').click())
  expect(mocks.fetch).toHaveBeenCalledWith('/api/create-order',expect.anything())
  expect(container.querySelector('[data-checkout-variant="dior"]')).toHaveTextContent('Just sold out')
  expect(button('Update items to continue')).toBeDisabled();expect(mocks.place).not.toHaveBeenCalled()
})
it('shows an empty-bag recovery if the last paid item is removed',async()=>{
  useCart.getState().applyOfferQuote(quote([item()]))
  await render();await soldOut()
  await act(async()=>button('Remove item: Dior Rouge Blush').click())
  expect(container.textContent).toContain('Your bag is empty')
  expect(button('Add items to continue')).toBeDisabled()
  await act(async()=>button('Continue shopping').click())
  expect(mocks.push).toHaveBeenCalledWith('/shop')
})
it('keeps captured-payment confirmation retryable and prevents removing items from that paid attempt',async()=>{
  const args=Array.from({length:10},()=>null)
  sessionStorage.setItem('checkout-payment-confirmation:customer',JSON.stringify({userId:'customer',args}))
  await render();await soldOut()
  expect([...container.querySelectorAll('button')].some(b=>b.textContent?.includes('Remove item'))).toBe(false)
  expect(button('Confirm Paid Order')).toBeEnabled()
  await act(async()=>button('Confirm Paid Order').click())
  expect(mocks.place).toHaveBeenCalledWith(...args)
  expect(mocks.push).toHaveBeenCalledWith('/checkout/success?orderId=placed')
  expect(mocks.checkout).not.toHaveBeenCalled();expect(mocks.fetch).not.toHaveBeenCalled()
})
it('rejects an older successful preflight if newer background stock reports an unavailable item',async()=>{
  let resolve!:(value:unknown)=>void
  await render();const old=result()
  mocks.checkout.mockImplementation(()=>new Promise(r=>{resolve=r}))
  await act(async()=>button('Pay ₹').click())
  await soldOut()
  await act(async()=>resolve(old))
  expect(useCart.getState().items[0].stock).toBe(0)
  expect(button('Update items to continue')).toBeDisabled()
  expect(mocks.place).not.toHaveBeenCalled();expect(mocks.fetch).not.toHaveBeenCalled()
})
it('requires review again if the authoritative total changes while acknowledging it',async()=>{
  await render();await soldOut()
  await act(async()=>button('Remove item: Dior Rouge Blush').click());await settle(120)
  mocks.checkout.mockImplementationOnce(async()=>{const changed=quote([{...item('milani',1500)}]);return {success:true,quote:changed,fingerprint:'new'}})
  await act(async()=>button('Confirm updated total').click())
  expect(button('Review updated total')).toBeDisabled()
  expect(button('Confirm updated total')).toHaveTextContent('1,550')
  expect(mocks.place).not.toHaveBeenCalled()
  await act(async()=>button('Confirm updated total').click())
  expect(button('Pay ₹')).toBeEnabled()
})
it('refreshes stock and stays in checkout when COD placement encounters a last-unit race',async()=>{
  await render()
  await act(async()=>button('Cash on Delivery').click())
  mocks.place.mockResolvedValue({success:false,message:'Out of stock'})
  mocks.fetch.mockResolvedValue({json:async()=>({success:false,message:'Out of stock',stock:[{variantId:'dior',stock:0}]})})
  await act(async()=>button('Place Order • COD').click());await settle()
  expect(container.querySelector('[data-checkout-variant="dior"]')).toHaveTextContent('Just sold out')
  expect(button('Update items to continue')).toBeDisabled()
  expect(mocks.push).not.toHaveBeenCalled()
})
it('preserves an applied gift card and uses it when confirming the revised total',async()=>{
  await render()
  mocks.gift.mockResolvedValue({success:true,giftCard:{code:'GIFT100',remaining_balance:100}})
  const input=container.querySelector('input[placeholder="Enter gift card code"]') as HTMLInputElement
  await act(async()=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,'GIFT100')
    input.dispatchEvent(new Event('input',{bubbles:true}))
  })
  const apply=[...container.querySelectorAll('button')].find(b=>b.textContent==='Apply')!
  await act(async()=>apply.click())
  expect(container.textContent).toContain('GIFT100')
  await soldOut()
  await act(async()=>button('Remove item: Dior Rouge Blush').click());await settle(120)
  expect(container.textContent).toContain('GIFT100')
  expect(button('Confirm updated total')).toHaveTextContent('1,550')
  mocks.checkout.mockImplementation(async()=>{const checked=result();checked.quote.giftCardDiscount=100;checked.quote.total-=100;return checked})
  await act(async()=>button('Confirm updated total').click())
  expect(mocks.checkout.mock.calls[0][1].giftCardCode).toBe('GIFT100')
  expect(button('Pay ₹1,550')).toBeEnabled()
})
it('shows the delivery estimate and lets customers switch saved addresses inline',async()=>{
  const home={...address,id:'home',label:'Home',pincode:'795005',is_default:false}
  await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid'}} initialAddresses={[address,home]}/>))
  expect(container.textContent).toContain('Delivery: Tomorrow')
  await act(async()=>button('Home · 795005').click())
  await settle()
  expect(container.textContent).toContain('795005')
})
it('shows an Add Address CTA instead of payment when no address is selected and opens a dialog to pick or add an address',async()=>{
  await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid',full_name:'Bina',phone:'9876543210'}} initialAddresses={[]}/>))
  expect([...container.querySelectorAll('button')].some(b=>b.textContent?.includes('Pay ₹'))).toBe(false)
  const addAddressBtn=button('Add Address')
  expect(addAddressBtn).toBeEnabled()
  await act(async()=>addAddressBtn.click())
  const picker=document.body.querySelector('[role="dialog"][data-state="open"]')!
  expect(picker).toBeTruthy()
  expect(picker.textContent).toContain('Select Delivery Address')
  expect(picker.textContent).toContain('No saved addresses yet')
  const addNewFromPicker=[...picker.querySelectorAll('button')].find(b=>b.textContent?.includes('Add New Address'))!
  await act(async()=>addNewFromPicker.click())
  const newAddressDialog=document.body.querySelector('[role="dialog"][data-state="open"]')!
  expect(newAddressDialog).toBeTruthy()
  expect(newAddressDialog.textContent).toContain('New Address')
  const close=newAddressDialog.querySelector('button[aria-label="Close new address dialog"]') as HTMLButtonElement
  await act(async()=>close.click())
  expect(document.body.querySelector('[role="dialog"][data-state="open"]')).toBeNull()
})
it('allows Free Store Pickup checkout even with no saved addresses and zero shipping',async()=>{
  await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid',full_name:'Bina',phone:'9876543210'}} initialAddresses={[]}/>))
  await act(async()=>button('Free Store Pickup').click())
  expect(container.textContent).toContain('The Makeup Store — Wangkhei')
  expect(container.textContent).toContain('Pay at Store')
  expect(button('Pay ₹')).toBeEnabled()
  mocks.checkout.mockResolvedValue({success:true,quote:{...quote([item(),item('milani',1600)]),fulfillmentType:'pickup',shippingBasePrice:0,shippingPrice:0,shippingLabel:'Wangkhei Store Pickup',deliveryTimeLabel:'Ready in ~2 hours (9:00 AM – 6:00 PM)',total:3100},fingerprint:'pickup-fp'})
  await act(async()=>button('Pay at Store').click())
  await act(async()=>button('Place Order • Pay at Store').click());await settle()
  expect(mocks.checkout).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({fulfillmentType:'pickup',shippingMethodId:''}))
  expect(mocks.place).toHaveBeenCalledWith(expect.objectContaining({full_name:'Bina',phone:'9876543210',street:'Michael Plaza 1st Floor, Wangkhei Angom Leikai'}),expect.anything(),expect.objectContaining({order_type:'pickup',shipping_method_id:null}),undefined,undefined,undefined,undefined,undefined,undefined,expect.any(String))
})
it('blocks Free Store Pickup checkout when mobile number is invalid and normalizes +91 prefixes',async()=>{
  await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid',full_name:'Bina',phone:'12345'}} initialAddresses={[]}/>))
  await act(async()=>button('Free Store Pickup').click())
  expect(container.textContent).toContain('Enter a valid 10-digit Indian mobile number')
  const phoneInput=container.querySelector('#pickup-phone') as HTMLInputElement
  await act(async()=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(phoneInput,'+91 9876543210')
    phoneInput.dispatchEvent(new Event('input',{bubbles:true}))
  })
  expect(container.textContent).not.toContain('Enter a valid 10-digit Indian mobile number')
  mocks.checkout.mockResolvedValue({success:true,quote:{...quote([item(),item('milani',1600)]),fulfillmentType:'pickup',shippingBasePrice:0,shippingPrice:0,shippingLabel:'Wangkhei Store Pickup',deliveryTimeLabel:'Ready in ~2 hours (9:00 AM – 6:00 PM)',total:3100},fingerprint:'pickup-fp'})
  await act(async()=>button('Pay at Store').click())
  await act(async()=>button('Place Order • Pay at Store').click());await settle()
  expect(mocks.place).toHaveBeenCalledWith(expect.objectContaining({full_name:'Bina',phone:'9876543210'}),expect.anything(),expect.objectContaining({order_type:'pickup'}),undefined,undefined,undefined,undefined,undefined,undefined,expect.any(String))
})
it('remembers fulfillment but resets payment to Pay Online across checkout sessions',async()=>{
  await render()
  await act(async()=>button('Free Store Pickup').click())
  await act(async()=>button('Pay at Store').click())
  await act(async()=>root.unmount())
  root=createRoot(container)
  await render()
  expect(container.textContent).toContain('Pickup Contact Name')
  expect(button('Pay Online').className).toContain('bg-pink-50/50')
  expect(button('Pay ₹')).toBeTruthy()
})
it('surfaces a one-tap welcome offer banner in checkout for personal promo codes',async()=>{
  const welcomePromo={id:'wp1',code:'WELCOME7K9P2M',apply_to:'all',discount_type:'fixed',discount_value:200,min_order_amount:999,assigned_user_id:'customer',is_active:true}
  await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid'}} initialAddresses={[address]} allPromos={[welcomePromo]}/>))
  expect(container.textContent).toContain('Welcome Gift · Save ₹200 (WELCOME7K9P2M)')
  expect(container.textContent).toContain('Unlocked! Tap Apply to save instantly.')
})
it('does not label wheel coupons as Welcome Gift when a real personal welcome offer exists',async()=>{
  const wheelPromo={id:'wheel',code:'SPINABC1234567',apply_to:'all',discount_type:'fixed',discount_value:50,min_order_amount:999,assigned_user_id:'customer',welcome_source:'wheel',is_active:true}
  const welcomePromo={id:'welcome',code:'WELCOME7K9P2M',apply_to:'all',discount_type:'fixed',discount_value:200,min_order_amount:999,assigned_user_id:'customer',welcome_source:'referral',is_active:true}
  await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid'}} initialAddresses={[address]} allPromos={[wheelPromo,welcomePromo]}/>))
  expect(container.textContent).not.toContain('Welcome Gift · Save ₹50 (SPINABC1234567)')
  expect(container.textContent).toContain('Welcome Gift · Save ₹200 (WELCOME7K9P2M)')
})
it('blocks applying app_signup welcome vouchers on the website and unlocks them inside the native mobile app',async()=>{
  const appPromo={id:'wp2',code:'APPWELCOME200',apply_to:'all',discount_type:'fixed',discount_value:200,min_order_amount:999,assigned_user_id:'customer',welcome_source:'app_signup',is_active:true}
  const spy=vi.spyOn(Capacitor,'isNativePlatform').mockReturnValue(false)
  await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid'}} initialAddresses={[address]} allPromos={[appPromo]}/>))
  expect(container.textContent).toContain('App Only')
  expect(container.textContent).not.toContain('Unlocked! Tap Apply to save instantly.')

  spy.mockReturnValue(true)
  await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid'}} initialAddresses={[address]} allPromos={[appPromo]}/>))
  expect(container.textContent).toContain('Unlocked! Tap Apply to save instantly.')
  spy.mockRestore()
})
it('lets customers delete a saved address from the checkout address picker',async()=>{
  const secondAddress={id:'addr-2',is_default:false,full_name:'Second Customer',phone:'9999999999',street:'Wangkhei Road',city:'Imphal',state:'Manipur',pincode:'795005',label:'Work'}
  mocks.deleteAddress.mockResolvedValue({ok:true,nextDefaultId:'addr-2'})
  await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid'}} initialAddresses={[address,secondAddress]}/>))

  await act(async()=>{button('Change').click()})
  const delBtn=document.body.querySelector('button[aria-label="Delete saved address Test Customer"]') as HTMLButtonElement
  expect(delBtn).toBeTruthy()

  await act(async()=>{delBtn.click()})
  const confirmBtn=[...document.body.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Delete') as HTMLButtonElement
  expect(confirmBtn).toBeTruthy()

  await act(async()=>{confirmBtn.click();await Promise.resolve()})
  expect(mocks.deleteAddress).toHaveBeenCalledWith('address')
  expect(document.body.querySelector('[data-checkout-address-card="address"]')).toBeNull()
  expect(document.body.textContent).toContain('Saved address removed')
})
it('disables home delivery COD above ₹19,999 MRP even when discounted lower, while keeping Store Pickup Pay at Store enabled',async()=>{
  const discountedLuxury:CartItem={...item('dior',12000),mrp:22000,originalPrice:22000,price:12000}
  useCart.getState().clearCart()
  useCart.getState().applyOfferQuote(quote([discountedLuxury]))
  await render()

  const codBtn=button('Cash on Delivery')
  expect(codBtn).toBeDisabled()
  expect(container.textContent).toContain('Unavailable above ₹19,999 MRP')
  expect(button('Pay ₹12,000')).toBeTruthy()

  await act(async()=>{button('Free Store Pickup').click()})
  const pickupBtn=button('Pay at Store')
  expect(pickupBtn).toBeEnabled()
})
it('keeps home delivery COD enabled at exactly ₹19,999 MRP',async()=>{
  const exactCapItem:CartItem={...item('dior',19999),mrp:19999,originalPrice:19999,price:19999}
  useCart.getState().clearCart()
  useCart.getState().applyOfferQuote(quote([exactCapItem]))
  await render()

  const codBtn=button('Cash on Delivery')
  expect(codBtn).toBeEnabled()
})
it('surfaces available gift cards on checkout for one-tap apply',async()=>{
  const savedCard={id:'gc-1',code:'GC-SAVED500',remaining_balance:500,original_balance:500,expires_at:null}
  mocks.gift.mockResolvedValue({success:true,giftCard:savedCard})
  await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid'}} initialAddresses={[address]} availableGiftCards={[savedCard]}/>))

  expect(container.querySelector('[data-available-gift-cards]')?.textContent).toContain('GC-SAVED500')
  expect(container.textContent).toContain('1 available')

  const useBtn=button('Use gift card GC-SAVED500')
  await act(async()=>useBtn.click())

  expect(mocks.gift).toHaveBeenCalledWith('GC-SAVED500')
  expect(container.textContent).toContain('Applied')
  expect(container.textContent).toContain('Balance: ₹500')
})
it('combines M Wallet with M Coins on checkout and passes canonical walletAmount to order placement',async()=>{
  mocks.walletBalance.mockResolvedValue(2000)
  await act(async()=>root.render(<CheckoutClient profile={{id:'customer',email:'test@example.invalid'}} initialAddresses={[address]} initialWalletBalance={2000}/>))

  const walletToggle=container.querySelector('button[aria-label="Toggle M Wallet payment"]') as HTMLButtonElement
  await act(async()=>walletToggle.click())
  expect(walletToggle.getAttribute('aria-pressed')).toBe('true')
  expect(container.textContent).toContain('M Wallet')
  expect(button('Pay ₹1,100')).toBeEnabled()

  // Partial M Wallet amount selection via quick chip / custom input leaves remaining balance in wallet
  const chip500 = [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === '₹500') as HTMLButtonElement
  await act(async () => chip500.click())
  expect(container.textContent).toContain('Using ₹500 · ₹1,500 stays in M Wallet')
  expect(button('Pay ₹2,600')).toBeEnabled()

  // Switch back to Max before testing ₹0 full-wallet coverage
  const maxBtn = [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Max') as HTMLButtonElement
  await act(async () => maxBtn.click())
  expect(button('Pay ₹1,100')).toBeEnabled()

  // Full-wallet coverage when order total is ₹1,550
  await act(async()=>{useCart.getState().applyOfferQuote(quote([item('dior',1500)]));useCart.getState().setShippingMethod({id:'ship',name:'Delivery',price:50,delivery_time_label:'Tomorrow'});useCart.getState().setShippingPincode('795001')})
  mocks.checkout.mockResolvedValueOnce({success:true,quote:{...quote([item('dior',1500)]),shippingBasePrice:50,shippingPrice:50,walletDiscount:1550,total:0},fingerprint:'wallet-fp'})
  await act(async()=>button('Place Order • Paid in Full').click());await settle()
  expect(mocks.place).toHaveBeenCalledWith(expect.anything(),expect.anything(),expect.objectContaining({walletAmount:1550,total:0}),undefined,undefined,undefined,undefined,undefined,undefined,expect.any(String))
})
it('toggles preloaded M Wallet and M Coins optimistically without waiting on server actions, and applies typed coupon codes inline', async () => {
  let resolveWallet!: (val: number) => void
  mocks.walletBalance.mockImplementationOnce(() => new Promise<number>((r) => { resolveWallet = r }))
  mocks.validatePromo.mockResolvedValue({ success: true, code: 'GLOW150', discount_type: 'fixed', discount_value: 150, apply_to: 'all', min_order_amount: 0 })

  await act(async () => root.render(
    <CheckoutClient
      profile={{ id: 'customer', email: 'test@example.invalid' }}
      initialAddresses={[address]}
      initialWalletBalance={500}
      initialCoinBalance={120}
    />
  ))

  const walletToggle = container.querySelector('button[aria-label="Toggle M Wallet payment"]') as HTMLButtonElement
  const coinsToggle = container.querySelector('button[aria-label="Toggle M Coins redemption"]') as HTMLButtonElement

  // Flip both immediately even before background wallet verification resolves
  await act(async () => {
    walletToggle.click()
    coinsToggle.click()
  })
  expect(walletToggle.getAttribute('aria-pressed')).toBe('true')
  expect(coinsToggle.getAttribute('aria-pressed')).toBe('true')
  expect(container.textContent).toContain('−₹620 applied')
  expect(button('Pay ₹2,480')).toBeEnabled()

  await act(async () => { resolveWallet(500) })

  const couponInput = container.querySelector('input[placeholder="Have a coupon code? Enter here"]') as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(couponInput, 'glow150')
    couponInput.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    button('Apply Code').click()
  })
  expect(mocks.validatePromo).toHaveBeenCalledWith('GLOW150', expect.anything(), expect.anything())
  expect(container.textContent).toContain('You saved ₹150')
})
it('opens the checkout welcome coupon pop-up once for usable welcome vouchers and supports 1-tap apply', async () => {
  const welcomePromo = { id: 'wp-pop', code: 'WELCOME9X2A4B', apply_to: 'all', discount_type: 'fixed', discount_value: 200, min_order_amount: 999, assigned_user_id: 'customer', welcome_source: 'referral', is_active: true }
  mocks.validatePromo.mockResolvedValue({ success: true, code: 'WELCOME9X2A4B', discount_type: 'fixed', discount_value: 200, apply_to: 'all', min_order_amount: 999 })

  await act(async () => root.render(
    <CheckoutClient profile={{ id: 'customer', email: 'test@example.invalid' }} initialAddresses={[address]} allPromos={[welcomePromo]} />
  ))

  const dialog = document.body.querySelector('[role="dialog"][data-state="open"]')
  expect(dialog?.textContent).toContain('Welcome Gift Unlocked')
  expect(dialog?.textContent).toContain('WELCOME9X2A4B')

  const applyPopupBtn = [...dialog!.querySelectorAll('button')].find((b) => b.textContent?.includes('Apply ₹200 Off Now')) as HTMLButtonElement
  expect(applyPopupBtn).toBeTruthy()
  await act(async () => { applyPopupBtn.click() })

  expect(mocks.validatePromo).toHaveBeenCalledWith('WELCOME9X2A4B', expect.anything(), expect.anything())
  expect(document.body.querySelector('[role="dialog"][data-state="open"]')).toBeNull()
  expect(container.textContent).toContain('You saved ₹200')
})
it('refreshes checkout promos live when tms:growth-voucher-issued fires after delayed signup claim', async () => {
  const spy = vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true)
  const lateWelcome = { id: 'wp-late', code: 'WELCOMELATE1', apply_to: 'all', discount_type: 'fixed', discount_value: 200, min_order_amount: 999, assigned_user_id: 'customer', welcome_source: 'app_signup', is_active: true }
  mocks.getActivePromos.mockResolvedValue([lateWelcome])

  await act(async () => root.render(
    <CheckoutClient profile={{ id: 'customer', email: 'test@example.invalid' }} initialAddresses={[address]} allPromos={[]} />
  ))
  expect(container.textContent).not.toContain('WELCOMELATE1')

  await act(async () => {
    window.dispatchEvent(new CustomEvent('tms:growth-voucher-issued', { detail: { code: 'WELCOMELATE1' } }))
    await Promise.resolve()
  })

  expect(mocks.getActivePromos).toHaveBeenCalled()
  expect(container.textContent).toContain('WELCOMELATE1')
  expect(document.body.querySelector('[role="dialog"][data-state="open"]')?.textContent).toContain('WELCOMELATE1')
  spy.mockRestore()
})
it('applies SSR-joined address shipping_methods instantly without client zone queries', async () => {
  const ssrPrimary = {
    ...address,
    id: 'addr-ssr-1',
    pincode: '795001',
    shipping_methods: { id: 'ship-fast', name: 'Express Local', price: 60, delivery_time_label: 'Same Day' },
  }
  const ssrSecondary = {
    id: 'addr-ssr-2',
    label: 'Office',
    is_default: false,
    full_name: 'Office Desk',
    phone: '9999999999',
    street: 'Thangal Bazar',
    city: 'Imphal',
    state: 'Manipur',
    pincode: '795004',
    shipping_methods: { id: 'ship-zone-2', name: 'Zone 2 Courier', price: 110, delivery_time_label: 'Next Day' },
  }

  await act(async () => root.render(
    <CheckoutClient profile={{ id: 'customer', email: 'test@example.invalid' }} initialAddresses={[ssrPrimary, ssrSecondary]} />
  ))

  expect(mocks.shippingZoneEq).not.toHaveBeenCalled()
  expect(useCart.getState().selectedShippingId).toBe('ship-fast')
  expect(useCart.getState().shippingPincode).toBe('795001')

  await act(async () => {
    button('Office · 795004').click()
  })

  expect(mocks.shippingZoneEq).not.toHaveBeenCalled()
  expect(useCart.getState().selectedShippingId).toBe('ship-zone-2')
  expect(useCart.getState().shippingLabel).toBe('Zone 2 Courier')
  expect(useCart.getState().baseShippingPrice).toBe(110)
  expect(useCart.getState().deliveryTimeLabel).toBe('Next Day')
  expect(useCart.getState().shippingPincode).toBe('795004')
})
it('shows per-address shipping fee hints on saved-address chips and skips eager Razorpay script load on mount or COD', async () => {
  document.querySelectorAll('script[src*="razorpay.com"]').forEach((s) => s.remove())
  useCart.getState().clearCart()
  useCart.getState().applyOfferQuote(quote([item('dior', 1200)]))
  const ssrPrimary = {
    ...address,
    id: 'addr-fee-1',
    label: 'Home',
    pincode: '795001',
    shipping_methods: { id: 'ship-fast', name: 'Local', price: 60, delivery_time_label: 'Same Day' },
  }
  const ssrSecondary = {
    ...address,
    id: 'addr-fee-2',
    is_default: false,
    label: 'Office',
    pincode: '795004',
    shipping_methods: { id: 'ship-zone-2', name: 'Courier', price: 110, delivery_time_label: 'Next Day' },
  }

  await act(async () => root.render(
    <CheckoutClient profile={{ id: 'customer', email: 'test@example.invalid' }} initialAddresses={[ssrPrimary, ssrSecondary]} />
  ))

  expect(button('Home · 795001 · ₹60')).toBeTruthy()
  expect(button('Office · 795004 · ₹110')).toBeTruthy()
  expect(document.querySelector('script[src*="razorpay.com"]')).toBeNull()

  await act(async () => button('Cash on Delivery').click())
  await settle(700)
  expect(document.querySelector('script[src*="razorpay.com"]')).toBeNull()
})
