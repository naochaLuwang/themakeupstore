// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { markRefunded } from './actions'

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock('@/lib/admin', () => ({ requireAdmin: mocks.requireAdmin }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

function query(result: unknown) {
  const q = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn(async () => result),
  }
  q.select.mockReturnValue(q)
  q.eq.mockReturnValue(q)
  return q
}

describe('markRefunded Store Wallet path', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAdmin.mockResolvedValue({
      user: { id: 'admin-1' },
      supabase: { from: mocks.from, rpc: mocks.rpc },
    })
    mocks.from.mockImplementation((table: string) => {
      if (table === 'return_requests') {
        return query({
          data: {
            order_id: 'order-1',
            status: 'approved',
            request_type: 'return',
            preferred_refund_method: 'wallet',
            orders: { payment_method: 'cod', razorpay_payment_id: null },
          },
        })
      }
      return query({ data: null })
    })
    mocks.rpc.mockResolvedValue({ data: { success: true, amount: 499 }, error: null })
  })

  it('credits Store Wallet atomically via refund_return_request_to_wallet RPC', async () => {
    const fd = new FormData()
    fd.set('id', 'ret-1')
    fd.set('refund_to', 'wallet')

    await markRefunded(fd)

    expect(mocks.rpc).toHaveBeenCalledWith('refund_return_request_to_wallet', {
      p_return_id: 'ret-1',
      p_actor: 'admin-1',
    })
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/wallet')
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/return-requests/ret-1')
  })

  it('ignores non-return or unapproved requests without triggering wallet RPC', async () => {
    mocks.from.mockImplementation(() =>
      query({
        data: {
          order_id: 'order-1',
          status: 'approved',
          request_type: 'exchange',
          preferred_refund_method: 'original',
          orders: { payment_method: 'cod', razorpay_payment_id: null },
        },
      })
    )

    const fd = new FormData()
    fd.set('id', 'ret-2')
    fd.set('refund_to', 'wallet')

    await markRefunded(fd)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})
