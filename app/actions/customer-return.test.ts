// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { submitReturnRequest } from './customer-return'

const mocks = vi.hoisted(() => ({
    getUser: vi.fn(),
    from: vi.fn(),
    upload: vi.fn(),
    inserted: [] as Record<string, unknown>[],
}))

vi.mock('@/utils/supabase/server', () => ({
    createClient: async () => ({ auth: { getUser: mocks.getUser }, from: mocks.from }),
}))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ check: () => ({ success: true }) }) }))
vi.mock('@/lib/storage', () => ({ uploadStoreImage: mocks.upload }))

const orderId = '11111111-1111-4111-8111-111111111111'
const itemId = '22222222-2222-4222-8222-222222222222'
const productId = '33333333-3333-4333-8333-333333333333'
const oldVariant = '44444444-4444-4444-8444-444444444444'
const newVariant = '55555555-5555-4555-8555-555555555555'

function query(result: unknown) {
    const q = {
        eq: vi.fn(), in: vi.fn(), limit: vi.fn(),
        maybeSingle: vi.fn(async () => result),
        single: vi.fn(async () => result),
    }
    q.eq.mockReturnValue(q)
    q.in.mockReturnValue(q)
    q.limit.mockReturnValue(q)
    return q
}

function form(requestType: 'return' | 'exchange' = 'exchange') {
    const data = new FormData()
    data.set('order_id', orderId)
    data.set('order_item_id', itemId)
    data.set('request_type', requestType)
    data.set('return_method', 'store')
    data.set('reason', 'Shade was too light for me')
    if (requestType === 'exchange') data.set('exchange_variant_id', newVariant)
    data.append('images', new File(['proof'], 'proof.jpg', { type: 'image/jpeg' }))
    return data
}

beforeEach(() => {
    vi.clearAllMocks()
    mocks.inserted.length = 0
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'customer' } } })
    mocks.upload.mockResolvedValue('https://example.com/proof.jpg')
    mocks.from.mockImplementation((table: string) => {
        if (table === 'orders') return { select: () => query({ data: { id: orderId, status: 'delivered' } }) }
        if (table === 'order_items') return { select: () => query({ data: { product_id: productId, product_variant_id: oldVariant, order_id: orderId } }) }
        if (table === 'product_variants') return { select: () => query({ data: { id: newVariant, stock: 4 } }) }
        if (table === 'return_requests') {
            return {
                select: () => query({ data: null }),
                insert: (payload: Record<string, unknown>) => {
                    mocks.inserted.push(payload)
                    return { select: () => ({ single: async () => ({ data: { id: 'return-1' }, error: null }) }) }
                },
            }
        }
        return { insert: async () => ({ error: null }) }
    })
})

it('submits an exchange with the requested shade and return method', async () => {
    await expect(submitReturnRequest(form())).resolves.toEqual({ id: 'return-1', requestType: 'exchange' })
    expect(mocks.inserted[0]).toMatchObject({
        order_id: orderId,
        product_id: productId,
        product_variant_id: oldVariant,
        request_type: 'exchange',
        return_method: 'store',
        exchange_variant_id: newVariant,
        status: 'pending',
    })
})

it('rejects an order that is not delivered or picked up', async () => {
    mocks.from.mockImplementation((table: string) => {
        if (table === 'orders') return { select: () => query({ data: null }) }
        return { select: () => query({ data: null }) }
    })
    await expect(submitReturnRequest(form())).rejects.toThrow('not eligible')
    expect(mocks.inserted).toHaveLength(0)
})

it('submits a plain return with no replacement variant', async () => {
    await expect(submitReturnRequest(form('return'))).resolves.toEqual({ id: 'return-1', requestType: 'return' })
    expect(mocks.inserted[0]).toMatchObject({
        request_type: 'return',
        return_method: 'store',
        preferred_refund_method: 'original',
        exchange_variant_id: null,
    })
})

it('records instant Store Wallet preference on a return request', async () => {
    const data = form('return')
    data.set('preferred_refund_method', 'wallet')
    await expect(submitReturnRequest(data)).resolves.toEqual({ id: 'return-1', requestType: 'return' })
    expect(mocks.inserted[0]).toMatchObject({
        request_type: 'return',
        preferred_refund_method: 'wallet',
        exchange_variant_id: null,
    })
})

it('rejects an exchange that picks the variant already owned', async () => {
    const data = form()
    data.set('exchange_variant_id', oldVariant)
    await expect(submitReturnRequest(data)).rejects.toThrow('different shade')
    expect(mocks.inserted).toHaveLength(0)
})

it('rejects an exchange when the requested shade has no stock', async () => {
    mocks.from.mockImplementation((table: string) => {
        if (table === 'orders') return { select: () => query({ data: { id: orderId, status: 'delivered' } }) }
        if (table === 'order_items') return { select: () => query({ data: { product_id: productId, product_variant_id: oldVariant, order_id: orderId } }) }
        if (table === 'product_variants') return { select: () => query({ data: { id: newVariant, stock: 0 } }) }
        if (table === 'return_requests') return { select: () => query({ data: null }) }
        return { insert: async () => ({ error: null }) }
    })
    await expect(submitReturnRequest(form())).rejects.toThrow('not available')
    expect(mocks.inserted).toHaveLength(0)
})

it('rejects a second request for the same order item', async () => {
    mocks.from.mockImplementation((table: string) => {
        if (table === 'orders') return { select: () => query({ data: { id: orderId, status: 'picked_up' } }) }
        if (table === 'order_items') return { select: () => query({ data: { product_id: productId, product_variant_id: oldVariant, order_id: orderId } }) }
        if (table === 'return_requests') return { select: () => query({ data: { id: 'existing' } }) }
        return { insert: async () => ({ error: null }) }
    })
    await expect(submitReturnRequest(form())).rejects.toThrow('already has')
    expect(mocks.inserted).toHaveLength(0)
})
