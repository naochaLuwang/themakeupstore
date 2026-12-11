// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { submitProductReview } from './reviews'

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser } }) }))
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: async () => ({ from: mocks.from, rpc: mocks.rpc }) }))
vi.mock('@/lib/storage', () => ({ uploadStoreImage: vi.fn(), deleteStoreImage: vi.fn(), validateImageFile: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const productId = '11111111-1111-4111-8111-111111111111'
const reviewId = '22222222-2222-4222-8222-222222222222'

function query(result: unknown) {
    const builder = {
        select: vi.fn(),
        eq: vi.fn(),
        neq: vi.fn(),
        limit: vi.fn(async () => result),
        maybeSingle: vi.fn(async () => result),
    }
    builder.select.mockReturnValue(builder)
    builder.eq.mockReturnValue(builder)
    builder.neq.mockReturnValue(builder)
    return builder
}

function form() {
    const data = new FormData()
    data.set('productId', productId)
    data.set('rating', '5')
    data.set('comment', 'Beautiful product and great quality')
    return data
}

beforeEach(() => {
    vi.clearAllMocks()
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'customer', user_metadata: {} } } })
    mocks.from.mockImplementation((table: string) => {
        if (table === 'product_reviews') return query({ data: [] })
        if (table === 'order_items') return query({ data: [] })
        return query({ data: { full_name: 'Anita' } })
    })
    mocks.rpc.mockResolvedValue({ data: reviewId, error: null })
    vi.spyOn(console, 'error').mockImplementation(() => {})
})

it('creates the review and its 20-coin reward through the atomic RPC', async () => {
    await expect(submitProductReview(form())).resolves.toEqual({ ok: true, coinsAwarded: 20 })
    expect(mocks.rpc).toHaveBeenCalledWith('submit_product_review', expect.objectContaining({
        p_user_id: 'customer',
        p_product_id: productId,
        p_rating: 5,
    }))
})

it('does not attempt another reward when the product was already reviewed', async () => {
    mocks.from.mockImplementation((table: string) => {
        if (table === 'product_reviews') return query({ data: [{ id: reviewId }] })
        if (table === 'order_items') return query({ data: [] })
        return query({ data: { full_name: 'Anita' } })
    })
    await expect(submitProductReview(form())).resolves.toEqual({ ok: false, error: 'You have already reviewed this product' })
    expect(mocks.rpc).not.toHaveBeenCalled()
})
