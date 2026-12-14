// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { adjustCustomerWalletBalance, getAdminWalletLedger } from './admin-wallet'
import { adminWalletHref, formatWalletMoney, walletSourceLabel } from '@/lib/wallet'

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock('@/lib/admin', () => ({ requireAdmin: mocks.requireAdmin }))
vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: async () => ({ from: mocks.from, rpc: mocks.rpc }),
}))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

const adminId = '00000000-0000-4000-8000-000000000099'
const userId = '00000000-0000-4000-8000-000000000001'
const reqId = '00000000-0000-4000-8000-000000000002'

function buildLedgerMocks() {
  mocks.from.mockImplementation((table: string) => {
    if (table === 'wallet_accounts') {
      return {
        select: (cols: string) => {
          if (cols === 'balance') {
            return {
              gt: async () => ({ data: [{ balance: 1500 }, { balance: 500 }], error: null }),
            }
          }
          return {
            gt: () => ({
              order: () => ({
                limit: async () => ({
                  data: [{ user_id: userId, balance: 1500, updated_at: '2026-12-14T10:00:00Z' }],
                  error: null,
                }),
              }),
            }),
          }
        },
      }
    }

    if (table === 'wallet_transactions') {
      return {
        select: (cols: string) => {
          if (cols === 'kind, source, amount') {
            return {
              limit: async () => ({
                data: [
                  { kind: 'credit', source: 'topup', amount: 1000 },
                  { kind: 'credit', source: 'order_refund', amount: 800 },
                  { kind: 'debit', source: 'order_payment', amount: 300 },
                ],
                error: null,
              }),
            }
          }

          const chain = {
            eq: vi.fn(),
            or: vi.fn(),
            order: vi.fn(),
            range: vi.fn(async () => ({
              data: [
                {
                  id: 'tx-1',
                  user_id: userId,
                  kind: 'credit',
                  source: 'admin_adjustment',
                  amount: 250,
                  balance_before: 1250,
                  balance_after: 1500,
                  reference_type: 'admin_adjustment',
                  reference_id: reqId,
                  note: 'Goodwill refund bonus',
                  actor_id: adminId,
                  created_at: '2026-12-14T12:00:00Z',
                },
              ],
              count: 1,
              error: null,
            })),
          }
          chain.eq.mockReturnValue(chain)
          chain.or.mockReturnValue(chain)
          chain.order.mockReturnValue(chain)
          return chain
        },
      }
    }

    if (table === 'profiles') {
      return {
        select: () => ({
          in: async () => ({
            data: [
              { id: userId, full_name: 'Nadia Ningthoujam', email: 'nadia@example.com', phone: '9876543210' },
              { id: adminId, full_name: 'Store Owner', email: 'owner@example.com', phone: null },
            ],
            error: null,
          }),
          or: () => ({
            limit: async () => ({
              data: [{ id: userId }],
              error: null,
            }),
          }),
        }),
      }
    }

    return { select: async () => ({ data: [], error: null }) }
  })
}

describe('Phase 3 Admin Store Wallet actions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAdmin.mockResolvedValue({ user: { id: adminId } })
    buildLedgerMocks()
    mocks.rpc.mockResolvedValue({
      data: {
        id: 'tx-adj-1',
        user_id: userId,
        kind: 'credit',
        source: 'admin_adjustment',
        amount: 250,
        balance_before: 1000,
        balance_after: 1250,
        note: 'Goodwill bonus',
        created_at: '2026-12-14T12:00:00Z',
        already_processed: false,
      },
      error: null,
    })
  })

  it('requires admin authorization before loading the wallet ledger', async () => {
    mocks.requireAdmin.mockRejectedValueOnce(new Error('Admin access required'))
    await expect(getAdminWalletLedger()).rejects.toThrow('Admin access required')
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('aggregates liability, flows, top holders, and paginated entries', async () => {
    const report = await getAdminWalletLedger({ q: 'Nadia', source: 'admin_adjustment', kind: 'credit', page: '1' })
    expect(report.summary).toEqual({
      totalLiability: 2000,
      fundedAccounts: 2,
      loadedTotal: 1000,
      refundedTotal: 800,
      spentTotal: 300,
    })
    expect(report.topHolders[0]).toMatchObject({
      user_id: userId,
      full_name: 'Nadia Ningthoujam',
      balance: 1500,
    })
    expect(report.entries[0]).toMatchObject({
      id: 'tx-1',
      customer_name: 'Nadia Ningthoujam',
      actor_name: 'Store Owner',
      amount: 250,
      balance_after: 1500,
    })
  })

  it('rejects invalid adjustment inputs before touching database RPCs', async () => {
    const res = await adjustCustomerWalletBalance({
      requestId: reqId,
      userId,
      kind: 'credit',
      amount: 0,
      note: 'Too small',
    })
    expect(res.success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()

    const badNote = await adjustCustomerWalletBalance({
      requestId: reqId,
      userId,
      kind: 'debit',
      amount: 100,
      note: 'ok',
    })
    expect(badNote.success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('calls admin_adjust_wallet_balance RPC with validated parameters and revalidates paths', async () => {
    const res = await adjustCustomerWalletBalance({
      requestId: reqId,
      userId,
      kind: 'credit',
      amount: 250,
      note: 'Goodwill bonus',
    })

    expect(res).toMatchObject({
      success: true,
      receipt: {
        id: 'tx-adj-1',
        amount: 250,
        balance_before: 1000,
        balance_after: 1250,
      },
    })
    expect(mocks.rpc).toHaveBeenCalledWith('admin_adjust_wallet_balance', {
      p_request_id: reqId,
      p_user_id: userId,
      p_actor: adminId,
      p_kind: 'credit',
      p_amount: 250,
      p_note: 'Goodwill bonus',
    })
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/wallet')
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/customers/${userId}`)
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/wallet')
  })

  it('formats wallet helpers and admin ledger filter URLs consistently', () => {
    expect(formatWalletMoney(1250.5)).toBe('₹1,250.5')
    expect(walletSourceLabel('order_edit_refund')).toBe('Order Edit Refund')
    expect(adminWalletHref({ q: 'maya', source: 'topup', kind: 'credit' }, 2)).toBe(
      '/admin/wallet?q=maya&source=topup&kind=credit&page=2'
    )
    expect(adminWalletHref({ source: 'all', kind: 'all' }, 1)).toBe('/admin/wallet')
  })
})
