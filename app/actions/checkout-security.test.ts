// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { placeOrder } from './orders'
import { quoteFingerprint,requestFingerprint } from '@/lib/verified-payment'

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), quote: vi.fn(), verify: vi.fn(), push: vi.fn(), prior: vi.fn() }))
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'customer' } } }) } }) }))
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: async () => ({ from: mocks.from, rpc: mocks.rpc }) }))
vi.mock('@/lib/checkout-pricing', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/checkout-pricing')>(), checkoutQuote: mocks.quote }))
vi.mock('@/lib/verified-payment', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/verified-payment')>(), verifyCapturedPayment: mocks.verify }))
vi.mock('@/lib/order-push', () => ({ sendOrderPush: mocks.push }))

const key = '00000000-0000-4000-8000-000000000001'
const address = { pincode: '795001' }
const items = [{ variantId: key, quantity: 3, price: 1 }]
const shipping = { total: 1, price: 0, methodName: 'Untrusted', shipping_method_id: key,quoteFingerprint:'' }
const quote = {
  items: [{ productId: key, variantId: key, name: 'Canonical product', variantTitle: '', price: 100, mrp: 100, quantity: 3 }],
  discounts:[{rule_id:key,variant_id:key,free_quantity:1,discount_amount:100}],freeItems: [], promotions: [], subtotal: 300, promoDiscount: 0, bxgyDiscount: 100, shippingPrice: 50,
  shippingLabel: 'Verified shipping', deliveryTimeLabel: '', giftCardDiscount: 0, coinDiscount: 0, total: 250,
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.prior.mockResolvedValue({ data: null, error: null })
  mocks.from.mockImplementation((table: string) => {
    const chain = { select: vi.fn(), eq: vi.fn(), maybeSingle: table === 'orders' ? mocks.prior : vi.fn().mockResolvedValue({ data: null }) }
    chain.select.mockReturnValue(chain); chain.eq.mockReturnValue(chain)
    return chain
  })
  shipping.quoteFingerprint=quoteFingerprint(quote as unknown as Parameters<typeof quoteFingerprint>[0],{shippingMethodId:key,pincode:'795001'})
  mocks.quote.mockResolvedValue(quote)
  mocks.rpc.mockResolvedValue({ data: { order_id: 'committed-order', replayed: false }, error: null })
  mocks.verify.mockResolvedValue(undefined)
  mocks.push.mockResolvedValue({ success: true })
})
afterEach(() => vi.restoreAllMocks())

it('ignores supplied totals and BXGY discounts and commits the canonical server quote', async () => {
  const result = await placeOrder(address, items, shipping, undefined, { discount: 999999 }, undefined, undefined, undefined, undefined, key)
  expect(result).toMatchObject({ success: true, orderId: 'committed-order' })
  expect(mocks.rpc).toHaveBeenCalledWith('commit_secure_checkout', expect.objectContaining({
    p_order: expect.objectContaining({ total: 250, bxgy_discount_amount: 100, shipping_price: 50, payment_status: 'unpaid' }),
    p_items: [expect.objectContaining({ unit_price: 100, product_name: 'Canonical product' })],
  }))
})
it('fails checkout when the transaction rejects a balance debit and sends no success notification', async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: { message: 'Insufficient M Coins' } })
  expect(await placeOrder(address, items, shipping, undefined, undefined, undefined, undefined, { amount: 100 }, undefined, key)).toMatchObject({ success: false, message: 'Insufficient M Coins' })
  expect(mocks.push).not.toHaveBeenCalled()
  expect(mocks.from.mock.calls.map(([table]) => table)).not.toContain('carts')
})
it('rejects a forged paid status and incomplete Razorpay proof before committing', async () => {
  expect(await placeOrder(address, items, shipping, undefined, undefined, undefined, undefined, undefined, { method: 'COD', status: 'paid' }, key)).toMatchObject({ success: false })
  expect(await placeOrder(address, items, shipping, undefined, undefined, undefined, undefined, undefined, { method: 'razorpay', status: 'paid', payment_id: 'pay_test' }, key)).toMatchObject({ success: false })
  expect(mocks.rpc).not.toHaveBeenCalled()
})
it('does not commit a checkout with a foreign or uncaptured payment', async () => {
  mocks.verify.mockRejectedValue(new Error('Payment does not belong to this purchase'))
  const proof = { method: 'razorpay', status: 'paid', payment_id: 'pay_test', order_id: 'order_test', signature: 'proof' }
  expect(await placeOrder(address, items, shipping, undefined, undefined, undefined, undefined, undefined, proof, key)).toMatchObject({ success: false })
  expect(mocks.rpc).not.toHaveBeenCalled()
})
it('requires verified capture for the exact canonical amount before marking paid', async () => {
  const proof = { method: 'razorpay', status: 'unpaid', payment_id: 'pay_test', order_id: 'order_test', signature: 'proof' }
  await placeOrder(address, items, shipping, undefined, undefined, undefined, undefined, undefined, proof, key)
  expect(mocks.verify).toHaveBeenCalledWith(expect.objectContaining({ userId: 'customer', amountPaise: 25000, purpose: 'checkout' }))
  expect(mocks.rpc).toHaveBeenCalledWith('commit_secure_checkout', expect.objectContaining({ p_order: expect.objectContaining({ payment_status: 'paid' }) }))
})
it('returns the previously committed order on a retry without repricing, paying or spending again', async () => {
  const hash = requestFingerprint({ address, items: items.map(i => ({ variantId: i.variantId, quantity: i.quantity, gift: false, bxgy: false })), shipping: key, promo: null, giftCard: null, coins: 0, payment: null,quote:shipping.quoteFingerprint })
  mocks.prior.mockResolvedValue({ data: { id: 'original-order', checkout_request_hash: hash } })
  expect(await placeOrder(address, items, shipping, undefined, undefined, undefined, undefined, undefined, undefined, key)).toMatchObject({ success: true, orderId: 'original-order' })
  expect(mocks.quote).not.toHaveBeenCalled()
  expect(mocks.rpc).not.toHaveBeenCalled()
  expect(mocks.push).not.toHaveBeenCalled()
})
it('blocks home delivery COD when MRP exceeds 19999 even after heavy discounts, while allowing pickup and exact 19999 MRP', async () => {
  const highMrpDeliveryQuote = {
    ...quote,
    items: [{ productId: key, variantId: key, name: 'Luxury Palette', variantTitle: '', price: 4000, mrp: 20000, quantity: 1 }],
    subtotal: 4000,
    mrpTotal: 20000,
    bxgyDiscount: 0,
    shippingPrice: 0,
    fulfillmentType: 'delivery' as const,
    total: 4000,
  }
  const deliveryShipping = { ...shipping, quoteFingerprint: quoteFingerprint(highMrpDeliveryQuote as unknown as Parameters<typeof quoteFingerprint>[0], { shippingMethodId: key, pincode: '795001' }) }
  mocks.quote.mockResolvedValueOnce(highMrpDeliveryQuote)
  const blocked = await placeOrder(address, [{ variantId: key, quantity: 1, price: 4000 }], deliveryShipping, undefined, undefined, undefined, undefined, undefined, undefined, key)
  expect(blocked).toMatchObject({ success: false })
  expect(blocked.message).toContain('19,999')
  expect(mocks.rpc).not.toHaveBeenCalled()

  const highMrpPickupQuote = {
    ...highMrpDeliveryQuote,
    fulfillmentType: 'pickup' as const,
    shippingLabel: 'Wangkhei Store Pickup',
  }
  const pickupShipping = {
    ...shipping,
    order_type: 'pickup' as const,
    shipping_method_id: null,
    quoteFingerprint: quoteFingerprint(highMrpPickupQuote as unknown as Parameters<typeof quoteFingerprint>[0], { shippingMethodId: '', pincode: '795005', fulfillmentType: 'pickup' }),
  }
  mocks.quote.mockResolvedValueOnce(highMrpPickupQuote)
  const pickupAllowed = await placeOrder({ full_name: 'Test Customer', phone: '9876543210' }, [{ variantId: key, quantity: 1, price: 4000 }], pickupShipping, undefined, undefined, undefined, undefined, undefined, undefined, '00000000-0000-4000-8000-000000000002')
  expect(pickupAllowed).toMatchObject({ success: true, orderId: 'committed-order' })

  const exactCapDeliveryQuote = {
    ...highMrpDeliveryQuote,
    items: [{ productId: key, variantId: key, name: 'Cap Palette', variantTitle: '', price: 19999, mrp: 19999, quantity: 1 }],
    subtotal: 19999,
    mrpTotal: 19999,
    total: 19999,
  }
  const capShipping = { ...shipping, quoteFingerprint: quoteFingerprint(exactCapDeliveryQuote as unknown as Parameters<typeof quoteFingerprint>[0], { shippingMethodId: key, pincode: '795001' }) }
  mocks.quote.mockResolvedValueOnce(exactCapDeliveryQuote)
  const capAllowed = await placeOrder(address, [{ variantId: key, quantity: 1, price: 19999 }], capShipping, undefined, undefined, undefined, undefined, undefined, undefined, '00000000-0000-4000-8000-000000000003')
  expect(capAllowed).toMatchObject({ success: true, orderId: 'committed-order' })
})
it('commits ₹0 orders paid in full via Store Wallet with payment_method=wallet and payment_status=paid', async () => {
  const walletQuote = { ...quote, walletDiscount: 250, total: 0 }
  const walletShipping = {
    ...shipping,
    walletAmount: 250,
    quoteFingerprint: quoteFingerprint(walletQuote as unknown as Parameters<typeof quoteFingerprint>[0], { shippingMethodId: key, pincode: '795001' }),
  }
  mocks.quote.mockResolvedValueOnce(walletQuote)

  const res = await placeOrder(address, items, walletShipping, undefined, undefined, undefined, undefined, undefined, undefined, '00000000-0000-4000-8000-000000000004')
  expect(res).toMatchObject({ success: true, orderId: 'committed-order' })
  expect(mocks.verify).not.toHaveBeenCalled()
  expect(mocks.rpc).toHaveBeenCalledWith('commit_secure_checkout', expect.objectContaining({
    p_order: expect.objectContaining({
      payment_method: 'wallet',
      payment_status: 'paid',
      wallet_discount_amount: 250,
      total: 0,
    }),
  }))
})
it('rejects requests attempting to apply two promo codes at checkout', async () => {
  const commaRes = await placeOrder(address, items, shipping, { code: 'SAVE10,SAVE20', discount: 100 }, undefined, undefined, undefined, undefined, undefined, '00000000-0000-4000-8000-000000000005')
  expect(commaRes).toEqual({ success: false, message: 'Only one promo code can be applied per order' })

  const arrayRes = await placeOrder(address, items, shipping, { code: ['SAVE10', 'SAVE20'] as unknown as string, discount: 100 }, undefined, undefined, undefined, undefined, undefined, '00000000-0000-4000-8000-000000000006')
  expect(arrayRes).toEqual({ success: false, message: 'Only one promo code can be applied per order' })

  const extraFieldRes = await placeOrder(address, items, shipping, { code: 'SAVE10', codes: ['SAVE10', 'SAVE20'], discount: 100 } as unknown as { code: string; discount: number }, undefined, undefined, undefined, undefined, undefined, '00000000-0000-4000-8000-000000000007')
  expect(extraFieldRes).toEqual({ success: false, message: 'Only one promo code can be applied per order' })

  expect(mocks.quote).not.toHaveBeenCalled()
  expect(mocks.rpc).not.toHaveBeenCalled()
})
