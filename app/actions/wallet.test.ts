// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  claimGiftCardToWallet,
  completeWalletTopup,
  getAvailableWalletBalance,
  startWalletTopup,
} from "./wallet"

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  insert: vi.fn(),
  single: vi.fn(),
  maybeSingle: vi.fn(),
  createPaymentOrder: vi.fn(),
  verifyCapturedPayment: vi.fn(),
}))

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser } }),
}))
vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: async () => ({ from: mocks.from, rpc: mocks.rpc }),
}))
vi.mock("@/lib/verified-payment", () => ({
  paymentClient: () => ({ orders: { create: mocks.createPaymentOrder } }),
  verifyCapturedPayment: mocks.verifyCapturedPayment,
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

describe("wallet server actions security", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
    mocks.getUser.mockResolvedValue({ data: { user: { id: "customer-1" } } })
    const chain = {
      select: vi.fn(),
      eq: vi.fn(),
      single: mocks.single,
      maybeSingle: mocks.maybeSingle,
      insert: mocks.insert,
    }
    chain.select.mockReturnValue(chain)
    chain.eq.mockReturnValue(chain)
    mocks.from.mockReturnValue(chain)
    mocks.insert.mockResolvedValue({ error: null })
    mocks.maybeSingle.mockResolvedValue({ data: { balance: 250 }, error: null })
    mocks.single.mockResolvedValue({
      data: {
        id: "00000000-0000-4000-8000-000000000010",
        user_id: "customer-1",
        amount: 500,
        provider_order_id: "order_wallet_1",
        wallet_transaction_id: null,
      },
      error: null,
    })
    mocks.createPaymentOrder.mockResolvedValue({ id: "order_wallet_1", amount: 50000 })
    mocks.verifyCapturedPayment.mockResolvedValue(undefined)
    mocks.rpc.mockResolvedValue({ data: { amount: 500, balance: 750 }, error: null })
  })

  afterEach(() => vi.restoreAllMocks())

  it("blocks reading another user's M Wallet balance", async () => {
    await expect(getAvailableWalletBalance("other-user")).rejects.toThrow("own M Wallet balance")
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it("creates pending Razorpay top-up order without exceeding ₹50,000 wallet limit", async () => {
    const res = await startWalletTopup(500)
    expect(res).toMatchObject({ success: true, orderId: "order_wallet_1", amountPaise: 50000 })
    expect(mocks.from).toHaveBeenCalledWith("wallet_topups")
    expect(mocks.rpc).not.toHaveBeenCalled()

    mocks.maybeSingle.mockResolvedValueOnce({ data: { balance: 45000 }, error: null })
    const capRes = await startWalletTopup(6000)
    expect(capRes.success).toBe(false)
    expect(capRes.message).toContain("50,000")
  })

  it("verifies Razorpay payment before invoking activate_paid_wallet_topup", async () => {
    mocks.verifyCapturedPayment.mockRejectedValueOnce(new Error("Payment signature mismatch"))
    const failed = await completeWalletTopup({
      topupId: "00000000-0000-4000-8000-000000000010",
      paymentId: "pay_1",
      signature: "bad",
    })
    expect(failed.success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()

    const ok = await completeWalletTopup({
      topupId: "00000000-0000-4000-8000-000000000010",
      paymentId: "pay_1",
      signature: "good",
    })
    expect(ok).toMatchObject({ success: true, amount: 500, balance: 750 })
    expect(mocks.verifyCapturedPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "customer-1",
        amountPaise: 50000,
        purpose: "wallet_topup",
        orderId: "order_wallet_1",
      })
    )
    expect(mocks.rpc).toHaveBeenCalledWith("activate_paid_wallet_topup", {
      p_topup_id: "00000000-0000-4000-8000-000000000010",
      p_user_id: "customer-1",
      p_payment_id: "pay_1",
    })
  })

  it("claims a gift card code into Store Wallet atomically", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: { code: "GC-HELLO", amount: 1000, balance: 1250 },
      error: null,
    })
    const res = await claimGiftCardToWallet("  gc-hello ")
    expect(res).toMatchObject({ success: true, code: "GC-HELLO", amount: 1000, balance: 1250 })
    expect(mocks.rpc).toHaveBeenCalledWith("claim_gift_card_to_wallet", {
      p_user_id: "customer-1",
      p_code: "GC-HELLO",
    })
  })
})
