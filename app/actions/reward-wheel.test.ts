import { beforeEach, expect, it, vi } from "vitest"
import { claimRewardWheelSpin, saveRewardWheelConfiguration } from "./reward-wheel"
import type { RewardWheelAdminInput } from "@/lib/reward-wheel"

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  requireAdmin: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser } }),
}))
vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: async () => ({ rpc: mocks.rpc }),
}))
vi.mock("@/lib/admin", () => ({ requireAdmin: mocks.requireAdmin }))
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }))

const requestId = "33333333-3333-4333-8333-333333333333"
const userId = "44444444-4444-4444-8444-444444444444"

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getUser.mockResolvedValue({ data: { user: { id: userId, email_confirmed_at: "2026-01-01T00:00:00Z" } } })
  mocks.requireAdmin.mockResolvedValue({ user: { id: "99999999-9999-4999-8999-999999999999" }, supabase: { rpc: mocks.rpc } })
})

it("rejects guests, unverified accounts and malformed request IDs without issuing a reward", async () => {
  mocks.getUser.mockResolvedValueOnce({ data: { user: null } })
  expect(await claimRewardWheelSpin(requestId)).toMatchObject({ ok: false, reason: "unauthorized" })

  mocks.getUser.mockResolvedValueOnce({ data: { user: { id: userId } } })
  expect(await claimRewardWheelSpin(requestId)).toMatchObject({ ok: false, reason: "unverified" })
  expect(await claimRewardWheelSpin("not-a-uuid")).toMatchObject({ ok: false, reason: "invalid_request" })
  expect(mocks.rpc).not.toHaveBeenCalled()
})

it("passes only the authenticated user and idempotency request to the authoritative RPC", async () => {
  const response = {
    ok: true,
    spin: { id: "spin", claim_source: "monthly", slice_id: "slice-2", reward_type: "coins", coins_awarded: 10 },
    balance: 110,
    promo: null,
  }
  mocks.rpc.mockResolvedValue({ data: response, error: null })

  expect(await claimRewardWheelSpin(requestId)).toEqual(response)
  expect(mocks.rpc).toHaveBeenCalledWith("claim_reward_wheel_spin", { p_user_id: userId, p_request: requestId })
  expect(mocks.revalidatePath).toHaveBeenCalledWith("/rewards")
  expect(mocks.revalidatePath).toHaveBeenCalledWith("/rewards/history")
  expect(mocks.revalidatePath).toHaveBeenCalledWith("/profile/notifications")
})

it("returns no-spin responses and uncertain RPC failures without refreshing reward state", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: { ok: false, reason: "no_spins" }, error: null })
  expect(await claimRewardWheelSpin(requestId)).toEqual({ ok: false, reason: "no_spins" })
  mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "database unavailable" } })
  expect(await claimRewardWheelSpin(requestId)).toMatchObject({ ok: false, reason: "error" })
  expect(mocks.revalidatePath).not.toHaveBeenCalled()
})

function adminInput(): RewardWheelAdminInput {
  return {
    config: { is_enabled: true, monthly_free_spins: 1, order_spin_min_amount: 0 },
    slices: [
      { id: "11111111-1111-4111-8111-111111111111", position: 0, label: "10 Coins", reward_type: "coins", reward_value: 10, min_order_amount: 0, expiry_days: 30, weight: 3, color: "#FC2779", is_active: true },
      { id: "22222222-2222-4222-8222-222222222222", position: 1, label: "Try Again", reward_type: "none", reward_value: 0, min_order_amount: 0, expiry_days: 30, weight: 1, color: "#2D1423", is_active: true },
    ],
  }
}

it("guards admin saves, validates before writing, and submits normalized slices", async () => {
  const input = adminInput()
  input.config.monthly_free_spins = 2
  expect(await saveRewardWheelConfiguration(input)).toMatchObject({ success: false })
  expect(mocks.rpc).not.toHaveBeenCalled()

  const valid = adminInput()
  valid.slices[0].label = "  10 Coins  "
  mocks.rpc.mockResolvedValue({ data: null, error: null })
  expect(await saveRewardWheelConfiguration(valid)).toEqual({ success: true })
  expect(mocks.requireAdmin).toHaveBeenCalled()
  expect(mocks.rpc).toHaveBeenCalledWith("save_reward_wheel_config", expect.objectContaining({
    p_actor: "99999999-9999-4999-8999-999999999999",
    p_config: valid.config,
    p_slices: expect.arrayContaining([expect.objectContaining({ label: "10 Coins", position: 0 })]),
  }))
})
