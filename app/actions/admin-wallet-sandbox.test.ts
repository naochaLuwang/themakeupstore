// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  claimMockGiftCardNow,
  createMockGiftCard,
  mockWalletFlowEvent,
  mockWalletTopup,
  resetMySandboxWallet,
} from './admin-wallet-sandbox'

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

describe('Admin M Wallet Mock & Test Sandbox', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAdmin.mockResolvedValue({ user: { id: adminId, email: 'admin@test' } })
    mocks.from.mockImplementation((table: string) => {
      if (table === 'wallet_topups' || table === 'gift_cards') {
        return {
          insert: vi.fn(async () => ({ error: null })),
          update: () => ({
            eq: () => ({
              eq: () => ({
                ilike: async () => ({ error: null }),
              }),
            }),
          }),
        }
      }
      if (table === 'wallet_accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { balance: 750 }, error: null }),
            }),
          }),
        }
      }
      return { select: async () => ({ data: [], error: null }) }
    })
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === 'activate_paid_wallet_topup') {
        return { data: { amount: 1000, balance: 1750 }, error: null }
      }
      if (name === 'claim_gift_card_to_wallet') {
        return { data: { code: 'GC-MOCK-ABCDEF', amount: 500, balance: 1250 }, error: null }
      }
      if (name === 'admin_adjust_wallet_balance') {
        return { data: { amount: 750, balance_after: 0 }, error: null }
      }
      return { data: null, error: null }
    })
  })

  it('requires admin auth before executing any sandbox simulation', async () => {
    mocks.requireAdmin.mockRejectedValueOnce(new Error('Admin required'))
    await expect(mockWalletTopup(500)).rejects.toThrow('Admin required')
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('simulates top-up using activate_paid_wallet_topup on the admin user account', async () => {
    const res = await mockWalletTopup(1000)
    expect(res).toMatchObject({ success: true, amount: 1000, balance: 1750 })
    expect(mocks.rpc).toHaveBeenCalledWith(
      'activate_paid_wallet_topup',
      expect.objectContaining({
        p_user_id: adminId,
        p_payment_id: expect.stringMatching(/^mock_pay_/),
      })
    )
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/wallet')
  })

  it('creates GC-MOCK cards and blocks claiming non-mock gift cards from sandbox', async () => {
    const created = await createMockGiftCard(500)
    expect(created).toMatchObject({
      success: true,
      amount: 500,
    })
    if (created.success) {
      expect(created.code).toMatch(/^GC-MOCK-/)
      expect(created.claimUrl).toBe(`/wallet?claim=${created.code}`)
    }

    const blocked = await claimMockGiftCardNow('GC-REAL-123456')
    expect(blocked.success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()

    const claimed = await claimMockGiftCardNow('gc-mock-abcdef')
    expect(claimed).toMatchObject({ success: true, amount: 500, balance: 1250 })
    expect(mocks.rpc).toHaveBeenCalledWith('claim_gift_card_to_wallet', {
      p_user_id: adminId,
      p_code: 'GC-MOCK-ABCDEF',
    })
  })

  it('simulates spend/refund flows and resets sandbox balance cleanly', async () => {
    const res = await mockWalletFlowEvent({ kind: 'debit', amount: 250, scenario: 'checkout_spend' })
    expect(res.success).toBe(true)
    expect(mocks.rpc).toHaveBeenCalledWith(
      'admin_adjust_wallet_balance',
      expect.objectContaining({
        p_user_id: adminId,
        p_kind: 'debit',
        p_amount: 250,
      })
    )

    const reset = await resetMySandboxWallet()
    expect(reset).toEqual({ success: true, balance: 0 })
  })
})
