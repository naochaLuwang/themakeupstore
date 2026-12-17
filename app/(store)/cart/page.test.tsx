import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CartClient from './cart-client'
import CartPage from './page'
import { useCart, type CartItem } from '@/components/store/use-cart'
import { evaluatePromotionSnapshot, type PromotionSnapshot } from '@/lib/promotion-preview'

const mocks=vi.hoisted(()=>({
  fetch:vi.fn(),
  push:vi.fn(),
  getUser:vi.fn(),
  getActivePromos:vi.fn(),
  wishlistLookup:vi.fn(),
  wishlistInsert:vi.fn(),
  getLatestReorderSummary:vi.fn(),
  getReorderCartItems:vi.fn(),
  getCartTopUpCandidates:vi.fn(),
}))
vi.mock('next/link',()=>({default:({href,children,...props}:{href:string;children:ReactNode})=><a href={href} {...props}>{children}</a>}))
vi.mock('next/navigation',()=>({useRouter:()=>({push:mocks.push})}))
// The test verifies cart state and controls, not Next.js image optimization.
// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image',()=>({default:({src,alt}:{src:string;alt:string})=><img src={src} alt={alt}/>}))
vi.mock('next/dynamic',()=>({default:()=>()=>null}))
vi.mock('@/components/store/product-card',()=>({ProductCard:()=>null}))
vi.mock('@/components/store/cart-offer-cards',()=>({CartOfferCards:()=>null}))
vi.mock('@/hooks/use-recently-viewed',()=>{
  const state={items:[],clear:()=>{}}
  return {useRecentlyViewed:(selector:(value:typeof state)=>unknown)=>selector(state)}
})
vi.mock('@/app/actions/promo',()=>({validatePromoCode:vi.fn(),getActivePromos:mocks.getActivePromos}))
vi.mock('@/app/actions/cart-topups',()=>({getCartTopUpCandidates:mocks.getCartTopUpCandidates}))
vi.mock('@/app/actions/reorder',()=>({
  getLatestReorderSummary:mocks.getLatestReorderSummary,
  getReorderCartItems:mocks.getReorderCartItems,
}))
vi.mock('sonner',()=>({toast:{success:vi.fn(),error:vi.fn(),info:vi.fn()}}))
vi.mock('@/utils/supabase/client',()=>({createClient:()=>({
  auth:{
    getUser:mocks.getUser,
    onAuthStateChange:()=>({data:{subscription:{unsubscribe:()=>{}}}}),
  },
  from:(table:string)=>table==='wishlist'?({
    select:()=>({eq:()=>({eq:()=>({maybeSingle:mocks.wishlistLookup})})}),
    insert:mocks.wishlistInsert,
  }):({select:()=>({eq:()=>({in:()=>({limit:async()=>({data:[]})})})})}),
})}))

const item:CartItem={id:'p',productId:'p',variantId:'v',categoryId:'c',categoryIds:['c'],brand:'Milani',name:'Lipstick',variantTitle:'Rose',
  price:800,mrp:1000,originalPrice:1000,image:'/p.jpg',quantity:3,stock:20}
const catalog=():PromotionSnapshot=>({ownerId:null,bxgyRules:[],giftRules:[],giftOptions:[],usedBXGY:[],usedGifts:[],expiresAt:Date.now()+30000})
function validQuote(stock=20,quantity=3){const snapshot=catalog();return {...evaluatePromotionSnapshot([{...item,stock,quantity,brand:'Milani',categoryIds:['c']}],snapshot),previewCatalog:snapshot}}
const response=(data:unknown)=>({json:async()=>data})
let root:Root,container:HTMLDivElement
beforeEach(()=>{
  vi.useFakeTimers();vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);vi.stubGlobal('fetch',mocks.fetch);mocks.fetch.mockReset()
  mocks.push.mockReset()
  mocks.getUser.mockReset();mocks.getUser.mockResolvedValue({data:{user:{id:'u1'}}})
  mocks.getActivePromos.mockReset();mocks.getActivePromos.mockResolvedValue([])
  mocks.wishlistLookup.mockReset();mocks.wishlistLookup.mockResolvedValue({data:null,error:null})
  mocks.wishlistInsert.mockReset();mocks.wishlistInsert.mockResolvedValue({error:null})
  mocks.getLatestReorderSummary.mockReset();mocks.getLatestReorderSummary.mockResolvedValue(null)
  mocks.getReorderCartItems.mockReset();mocks.getReorderCartItems.mockResolvedValue({ok:true,items:[],skippedNames:[]})
  mocks.getCartTopUpCandidates.mockReset();mocks.getCartTopUpCandidates.mockResolvedValue([])
  window.history.replaceState({}, '', '/cart')
  useCart.getState().clearCart();useCart.setState({offerCatalog:null,items:[{...item}],offerStatus:'idle',offerError:'',offerVerifiedUntil:0})
  container=document.createElement('div');document.body.append(container);root=createRoot(container)
})
afterEach(async()=>{await act(async()=>root.unmount());container.remove();vi.unstubAllGlobals();vi.useRealTimers()})
async function render(){await act(async()=>root.render(<CartClient/>))}
async function settle(ms=0){await act(async()=>{await vi.advanceTimersByTimeAsync(ms)})}
const links=()=>container.querySelectorAll('a[href="/checkout"]')
const disabled=()=>[...container.querySelectorAll('button:disabled')].filter(b=>/out of stock|quantities|availability/i.test(b.textContent||''))

it('replaces saved positive stock with zero and disables both checkout controls when verification rejects the cart',async()=>{
  let resolve!:(value:unknown)=>void
  mocks.fetch.mockImplementation(()=>new Promise(r=>{resolve=r}))
  await render()
  expect(links()).toHaveLength(0);expect(disabled()).toHaveLength(2)
  await act(async()=>resolve(response({success:false,message:'Lipstick is out of stock.',stock:[{variantId:'v',stock:0}]})))
  expect(useCart.getState().items[0]).toMatchObject({stock:0,quantity:3})
  expect([...container.querySelectorAll('span')].filter(s=>s.textContent==='Out of Stock')).toHaveLength(2)
  expect(container.textContent).not.toContain('Lipstick is out of stock.')
  expect([...container.querySelectorAll('button')].some(b=>b.textContent?.includes('Try again'))).toBe(false)
  expect(links()).toHaveLength(0);expect(disabled()).toHaveLength(2)
})
it('blocks quantities above available stock, then enables checkout after the customer reduces quantity and a quote succeeds',async()=>{
  mocks.fetch.mockResolvedValueOnce(response({success:false,message:'Only 2 available.',stock:[{variantId:'v',stock:2}]}))
  await render()
  expect(container.textContent).toContain('Only 2 available')
  expect(links()).toHaveLength(0);expect(disabled()).toHaveLength(2)
  mocks.fetch.mockResolvedValue(response({success:true,quote:validQuote(2,2)}))
  const minus=[...container.querySelectorAll('button')].find(b=>b.querySelector('svg.lucide-minus'))!
  await act(async()=>minus.click());await settle(120)
  expect(useCart.getState().items[0].quantity).toBe(2)
  expect(container.textContent).not.toContain('Only 2 available')
  expect(links()).toHaveLength(2)
})
it('keeps checkout blocked when availability cannot be verified and allows a successful retry',async()=>{
  mocks.fetch.mockRejectedValueOnce(new Error('Network unavailable'))
  await render()
  expect(links()).toHaveLength(0)
  expect(disabled().every(b=>b.textContent?.includes('Unable to verify availability'))).toBe(true)
  mocks.fetch.mockResolvedValue(response({success:true,quote:validQuote()}))
  const retry=[...container.querySelectorAll('button')].find(b=>b.textContent?.includes('Try again'))!
  await act(async()=>retry.click());await settle()
  expect(links()).toHaveLength(2)
})
it('links cart items to their product page',async()=>{
  await render()
  const productLinks=[...container.querySelectorAll('a[href="/products/p"]')]
  expect(productLinks.length).toBeGreaterThan(0)
  expect(productLinks.some(link=>link.textContent?.includes('Lipstick'))).toBe(true)
})
it('keeps checkout instant for a warm cart with a valid current quote',async()=>{
  useCart.getState().applyOfferQuote(validQuote())
  await render()
  expect(links()).toHaveLength(2);expect(mocks.fetch).not.toHaveBeenCalled()
})
it('opens a styled confirmation card before removing an item and supports dismissing or removing it',async()=>{
  useCart.getState().applyOfferQuote(validQuote())
  const confirmSpy=vi.fn();vi.stubGlobal('confirm',confirmSpy)
  await render()
  const removeTrigger=[...container.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Remove')!
  await act(async()=>removeTrigger.click())
  expect(confirmSpy).not.toHaveBeenCalled()
  const dialog=document.body.querySelector('[role="dialog"]')!
  expect(dialog).toBeTruthy()
  expect(dialog.textContent).toContain('Remove from bag?')
  expect(dialog.textContent).toContain('Lipstick')
  expect(dialog.textContent).toContain('Shade: Rose')
  expect(dialog.textContent).toContain('Move to Wishlist')
  const closeButton=dialog.querySelector('button[aria-label="Close remove confirmation"]') as HTMLButtonElement
  await act(async()=>closeButton.click())
  expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  expect(useCart.getState().items).toHaveLength(1)

  await act(async()=>{useCart.setState({items:[{...item,quantity:1}]})})
  await render()
  const minus=[...container.querySelectorAll('button')].find(b=>b.querySelector('svg.lucide-minus'))!
  await act(async()=>minus.click())
  const confirmDialog=document.body.querySelector('[role="dialog"]')!
  expect(confirmDialog).toBeTruthy()
  const confirmRemove=[...confirmDialog.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Remove')!
  await act(async()=>confirmRemove.click())
  expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  expect(useCart.getState().items).toHaveLength(0)
})
it('moves an item to the wishlist and removes it from the bag for signed-in shoppers',async()=>{
  useCart.getState().applyOfferQuote(validQuote())
  const onWishlistUpdate=vi.fn()
  window.addEventListener('wishlist-updated',onWishlistUpdate)
  try{
    await render()
    const removeTrigger=[...container.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Remove')!
    await act(async()=>removeTrigger.click())
    const dialog=document.body.querySelector('[role="dialog"]')!
    const moveButton=[...dialog.querySelectorAll('button')].find(b=>b.textContent?.includes('Move to Wishlist'))!
    await act(async()=>{moveButton.click();await Promise.resolve()})
    expect(mocks.wishlistInsert).toHaveBeenCalledWith({user_id:'u1',product_id:'p'})
    expect(onWishlistUpdate).toHaveBeenCalledOnce()
    expect(useCart.getState().items).toHaveLength(0)
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  }finally{
    window.removeEventListener('wishlist-updated',onWishlistUpdate)
  }
})
it('avoids duplicate wishlist inserts if already saved and redirects guests to login',async()=>{
  useCart.getState().applyOfferQuote(validQuote())
  mocks.wishlistLookup.mockResolvedValueOnce({data:{id:'w1'},error:null})
  await render()
  const removeTrigger=[...container.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Remove')!
  await act(async()=>removeTrigger.click())
  let dialog=document.body.querySelector('[role="dialog"]')!
  let moveButton=[...dialog.querySelectorAll('button')].find(b=>b.textContent?.includes('Move to Wishlist'))!
  await act(async()=>{moveButton.click();await Promise.resolve()})
  expect(mocks.wishlistInsert).not.toHaveBeenCalled()
  expect(useCart.getState().items).toHaveLength(0)

  await act(async()=>{useCart.setState({items:[{...item}]})})
  mocks.getUser.mockResolvedValueOnce({data:{user:null}})
  await render()
  const nextRemove=[...container.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Remove')!
  await act(async()=>nextRemove.click())
  dialog=document.body.querySelector('[role="dialog"]')!
  moveButton=[...dialog.querySelectorAll('button')].find(b=>b.textContent?.includes('Move to Wishlist'))!
  await act(async()=>{moveButton.click();await Promise.resolve()})
  expect(mocks.push).toHaveBeenCalledWith('/login?next=%2Fcart')
  expect(useCart.getState().items).toHaveLength(1)
})
it('resets transient pickup shipping selection when returning to cart',async()=>{
  useCart.getState().applyOfferQuote(validQuote())
  useCart.getState().setShippingMethod({id:'pickup',name:'Wangkhei Store Pickup',price:0})
  useCart.getState().setShippingPincode('795005')
  await render()
  expect(useCart.getState().selectedShippingId).toBeNull()
  expect(useCart.getState().shippingLabel).toBe('')
  expect(useCart.getState().shippingPincode).toBe('')
})
it('lets shoppers save an item for later directly from the bag row',async()=>{
  useCart.getState().applyOfferQuote(validQuote())
  await render()
  const saveButton=container.querySelector('button[aria-label="Save Lipstick for later"]') as HTMLButtonElement
  expect(saveButton).toBeTruthy()
  await act(async()=>{saveButton.click();await Promise.resolve()})
  expect(mocks.wishlistInsert).toHaveBeenCalledWith({user_id:'u1',product_id:'p'})
  expect(useCart.getState().items).toHaveLength(0)
})
it('renders empty-cart quick refill and loads shared ?bag= items into the cart',async()=>{
  useCart.setState({items:[],offerCatalog:null,offerStatus:'idle',offerError:'',offerVerifiedUntil:0})
  mocks.getLatestReorderSummary.mockResolvedValueOnce({
    orderId:'o1',
    code:'MUS-ORD1',
    itemCount:1,
    previewName:'Snail Essence',
    createdAt:'2026-12-01T10:00:00Z',
  })
  mocks.getReorderCartItems.mockResolvedValueOnce({
    ok:true,
    items:[{...item,id:'v-old',variantId:'v-old',productId:'p-old',name:'Snail Essence',quantity:1,regularPrice:1000}],
    skippedNames:[],
  })
  window.history.replaceState({},'','/cart?bag=11111111-1111-4111-8111-111111111111:1')
  const emptySnapshot=catalog()
  const emptyQuote={...evaluatePromotionSnapshot([],emptySnapshot),previewCatalog:emptySnapshot}
  mocks.fetch.mockImplementation(async (url: unknown) => {
    if (String(url).includes('/api/cart/shared')) {
      return response({
        ok:true,
        skippedCount:0,
        items:[{...item,id:'11111111-1111-4111-8111-111111111111',variantId:'11111111-1111-4111-8111-111111111111',name:'Shared Serum',quantity:1,regularPrice:1000}],
      })
    }
    return response({ success: true, quote: emptyQuote })
  })
  await render()
  await settle()
  expect(container.textContent).toContain('Shared Serum')
  expect(container.textContent).toContain('Quick Refill · MUS-ORD1')

  const buyAgain=[...container.querySelectorAll('button')].find(b=>b.textContent?.includes('Buy Again'))!
  await act(async()=>{buyAgain.click();await Promise.resolve()})
  expect(useCart.getState().items.some((i)=>i.name==='Snail Essence')).toBe(true)

  const addShared=[...container.querySelectorAll('button')].find(b=>b.textContent?.includes('Add All to Bag'))!
  await act(async()=>{addShared.click();await Promise.resolve()})
  expect(useCart.getState().items.some((i)=>i.name==='Shared Serum')).toBe(true)

  const waShare=container.querySelector('a[href^="https://wa.me/?text="]') as HTMLAnchorElement | null
  expect(waShare).toBeTruthy()
  expect(decodeURIComponent(waShare!.href)).toContain('/cart?bag=')
  window.history.replaceState({},'','/cart')
})

it('excludes wheel coupons from the Welcome Gift banner while preserving actual welcome offers',async()=>{
  mocks.fetch.mockResolvedValue(response({success:true,quote:validQuote()}))
  mocks.getActivePromos.mockResolvedValue([
    {id:'wheel',code:'SPINABC1234567',discount_type:'fixed',discount_value:50,min_order_amount:999,assigned_user_id:'u1',welcome_source:'wheel',is_active:true},
    {id:'welcome',code:'WELCOME7K9P2M',discount_type:'fixed',discount_value:200,min_order_amount:999,assigned_user_id:'u1',welcome_source:'referral',is_active:true},
  ])
  await render()
  await settle()
  expect(container.textContent).not.toContain('Welcome Gift · ₹50 Off (SPINABC1234567)')
  expect(container.textContent).toContain('Welcome Gift · ₹200 Off (WELCOME7K9P2M)')
})

it('preloads promos, top-ups and reorder summary on SSR and skips redundant client startup calls',async()=>{
  mocks.fetch.mockResolvedValue(response({success:true,quote:validQuote()}))
  mocks.getActivePromos.mockResolvedValue([
    {id:'welcome',code:'WELCOMESSR1',discount_type:'fixed',discount_value:200,min_order_amount:999,assigned_user_id:'u1',welcome_source:'app_signup',is_active:true},
  ])
  mocks.getCartTopUpCandidates.mockResolvedValue([])
  mocks.getLatestReorderSummary.mockResolvedValue(null)

  const pageEl=await CartPage()
  expect(mocks.getActivePromos).toHaveBeenCalledTimes(1)
  expect(mocks.getCartTopUpCandidates).toHaveBeenCalledTimes(1)
  expect(mocks.getLatestReorderSummary).toHaveBeenCalledTimes(1)

  mocks.getActivePromos.mockClear()
  mocks.getCartTopUpCandidates.mockClear()
  mocks.getLatestReorderSummary.mockClear()

  await act(async()=>root.render(pageEl))
  await settle()

  expect(mocks.getActivePromos).not.toHaveBeenCalled()
  expect(mocks.getCartTopUpCandidates).not.toHaveBeenCalled()
  expect(container.textContent).toContain('GRAND TOTAL')
  expect(container.textContent).not.toContain('GRAND TOTAL · 3 ITEMS')
})
