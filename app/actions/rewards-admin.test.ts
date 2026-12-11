// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { getStuckPendingPoints, reconcileStuckPendingPoints } from './rewards-admin'

const mocks = vi.hoisted(() => ({ from: vi.fn(), release: vi.fn() }))
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: async () => ({ from: mocks.from }) }))
vi.mock('@/lib/admin', () => ({ requireAdmin: vi.fn(async () => ({})) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('./loyalty', () => ({ releasePendingPoints: mocks.release }))

function pendingQuery(rows: unknown[]) {
    const query = {
        select: vi.fn(),
        eq: vi.fn(),
        lt: vi.fn(),
        order: vi.fn(),
        limit: vi.fn(async () => ({ data: rows, error: null })),
    }
    query.select.mockReturnValue(query)
    query.eq.mockReturnValue(query)
    query.lt.mockReturnValue(query)
    query.order.mockReturnValue(query)
    return query
}

function ordersQuery(ids: string[]) {
    const query = { select: vi.fn(), in: vi.fn() }
    query.select.mockReturnValue(query)
    query.in.mockReturnValueOnce(query).mockResolvedValueOnce({ data: ids.map(id => ({ id })), error: null })
    return query
}

beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
})

it('lists only pending order earnings linked to fulfilled orders', async () => {
    const txQuery = pendingQuery([
        { id: 'tx-1', user_id: 'user-1', amount: 20, created_at: '2026-12-01', note: 'Order coins', reference_id: 'order-1' },
        { id: 'tx-2', user_id: 'user-2', amount: 30, created_at: '2026-12-01', note: 'Order coins', reference_id: 'order-2' },
    ])
    const profileQuery = {
        select: vi.fn(),
        in: vi.fn(async () => ({ data: [{ id: 'user-1', full_name: 'Anita', phone: '9000000000' }] })),
    }
    profileQuery.select.mockReturnValue(profileQuery)
    mocks.from.mockImplementation((table: string) => {
        if (table === 'loyalty_transactions') return txQuery
        if (table === 'orders') return ordersQuery(['order-1'])
        return profileQuery
    })

    const result = await getStuckPendingPoints()
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ id: 'tx-1', profiles: { full_name: 'Anita' } })
    expect(txQuery.eq).toHaveBeenCalledWith('reference_type', 'order')
})

it('reports reconciliation failures instead of claiming every order succeeded', async () => {
    const txQuery = pendingQuery([
        { reference_id: 'order-1' },
        { reference_id: 'order-2' },
    ])
    mocks.from.mockImplementation((table: string) => table === 'loyalty_transactions' ? txQuery : ordersQuery(['order-1', 'order-2']))
    mocks.release.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('RPC missing'))

    await expect(reconcileStuckPendingPoints()).resolves.toEqual({ released: 1, failed: 1 })
    expect(txQuery.eq).toHaveBeenCalledWith('reference_type', 'order')
})
