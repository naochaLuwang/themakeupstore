import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { RewardWheelAdminClient } from "./wheel-client"
import type { RewardWheelAuditRow, RewardWheelSlice } from "@/lib/reward-wheel"

const mocks = vi.hoisted(() => ({ save: vi.fn(), refresh: vi.fn(), success: vi.fn(), error: vi.fn() }))
vi.mock("@/app/actions/reward-wheel", () => ({ saveRewardWheelConfiguration: mocks.save }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }))

const slices: RewardWheelSlice[] = [
  { id: "11111111-1111-4111-8111-111111111111", position: 0, label: "10 Coins", reward_type: "coins", reward_value: 10, min_order_amount: 0, expiry_days: 30, weight: 3, color: "#FC2779", is_active: true },
  { id: "22222222-2222-4222-8222-222222222222", position: 1, label: "Try Again", reward_type: "none", reward_value: 0, min_order_amount: 0, expiry_days: 30, weight: 1, color: "#2D1423", is_active: true },
]
const audit: RewardWheelAuditRow[] = [{
  id: "spin-1",
  user_id: "customer-1",
  claim_source: "order",
  claim_period: null,
  order_id: "order-123456789",
  slice_id: slices[0].id,
  slice_label: "₹50 Off",
  reward_type: "promo_fixed",
  reward_value: 50,
  coins_awarded: 0,
  promo_code: "SPINABC1234567",
  created_at: "2026-12-11T12:00:00Z",
  customer_name: "Bina",
  promo_used: true,
  promo_expires_at: "2027-01-10T18:29:59Z",
}]

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("crypto", { randomUUID: () => "33333333-3333-4333-8333-333333333333" })
  mocks.save.mockResolvedValue({ success: true })
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

it("previews live weighted chances and supports add, remove, reorder and save", async () => {
  await act(async () => root.render(<RewardWheelAdminClient initialConfig={{ is_enabled: true, monthly_free_spins: 1, order_spin_min_amount: 999 }} initialSlices={slices} audit={audit} />))
  expect(host.querySelectorAll("[data-wheel-slice-chance]")[0].textContent).toBe("75.0% Chance")
  expect(host.querySelectorAll("[data-wheel-slice-chance]")[1].textContent).toBe("25.0% Chance")
  expect(host.querySelector("svg")).toBeTruthy()
  expect(host.textContent).toContain("Bina")
  expect(host.textContent).toContain("SPINABC1234567")
  expect(host.textContent).toContain("Redeemed")
  expect((host.querySelector('button[aria-label="Remove slice 1"]') as HTMLButtonElement).disabled).toBe(true)

  await act(async () => {
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Add Slice"))!
    add.click()
  })
  expect(host.querySelectorAll("[data-wheel-admin-slice]")).toHaveLength(3)
  await act(async () => (host.querySelector('button[aria-label="Remove slice 3"]') as HTMLButtonElement).click())
  expect(host.querySelectorAll("[data-wheel-admin-slice]")).toHaveLength(2)

  await act(async () => (host.querySelector('button[aria-label="Move slice 1 down"]') as HTMLButtonElement).click())
  expect(host.querySelectorAll("[data-wheel-admin-slice]")[0].getAttribute("data-wheel-admin-slice")).toBe(slices[1].id)

  const labelInput = host.querySelector(`#slice-label-${slices[1].id}`) as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(labelInput, "Updated slice")
    labelInput.dispatchEvent(new Event("input", { bubbles: true }))
  })
  await act(async () => {
    const save = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Save Glow Wheel"))!
    save.click()
    await Promise.resolve()
  })
  expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({
    slices: expect.arrayContaining([expect.objectContaining({ id: slices[1].id, label: "Updated slice", position: 0 })]),
  }))
  expect(mocks.refresh).toHaveBeenCalled()
})
