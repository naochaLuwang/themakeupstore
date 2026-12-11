import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { RewardWheelCard } from "./reward-wheel-card"
import type { RewardWheelData, RewardWheelSlice } from "@/lib/reward-wheel"

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  refresh: vi.fn(),
  writeText: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock("@/app/actions/reward-wheel", () => ({ claimRewardWheelSpin: mocks.claim }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))
vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>()
  return { ...actual, useReducedMotion: () => true }
})

const requestId = "33333333-3333-4333-8333-333333333333"
const slices: RewardWheelSlice[] = [
  { id: "11111111-1111-4111-8111-111111111111", position: 0, label: "10 M Coins", reward_type: "coins", reward_value: 10, min_order_amount: 0, expiry_days: 30, weight: 3, color: "#FC2779", is_active: true },
  { id: "22222222-2222-4222-8222-222222222222", position: 1, label: "₹50 Off", reward_type: "promo_fixed", reward_value: 50, min_order_amount: 999, expiry_days: 30, weight: 1, color: "#3B2432", is_active: true },
]

function data(overrides: Partial<RewardWheelData> = {}): RewardWheelData {
  return {
    config: { is_enabled: true, monthly_free_spins: 1, order_spin_min_amount: 999 },
    slices,
    availability: { monthly: 1, orders: 2, adminTest: 0, total: 3, nextMonthLabel: "1 January 2027" },
    activePromos: [{ id: "promo-old", code: "SPINOLD1234567", discount_type: "fixed", discount_value: 50, min_order_amount: 999, expires_at: "2027-01-31T18:29:59Z" }],
    ...overrides,
  }
}

function coinResult(source: "monthly" | "order" | "admin_test" = "monthly") {
  return {
    ok: true as const,
    balance: 130,
    promo: null,
    spin: {
      id: "spin-1",
      claim_source: source,
      claim_period: source === "order" ? null : "2026-12",
      order_id: source === "order" ? "order-1" : null,
      slice_id: slices[0].id,
      slice_label: "10 M Coins",
      reward_type: "coins" as const,
      reward_value: 10,
      coins_awarded: 10,
      promo_code: null,
      created_at: "2026-12-11T12:00:00Z",
    },
  }
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("crypto", { randomUUID: () => requestId })
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: mocks.writeText } })
  mocks.writeText.mockResolvedValue(undefined)
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

it("renders the breakdown, slices and active codes with inline copy feedback", async () => {
  await act(async () => root.render(<RewardWheelCard data={data()} />))
  expect(host.querySelector("[data-wheel-total]")?.textContent).toBe("3 spins")
  expect(host.querySelector("[data-wheel-monthly]")?.textContent).toBe("1")
  expect(host.querySelector("[data-wheel-orders]")?.textContent).toBe("2")
  expect(host.querySelector('svg[role="img"]')?.getAttribute("aria-label")).toContain("10 M Coins")
  expect(host.querySelector('[data-wheel-promo-code="SPINOLD1234567"]')).toBeTruthy()

  await act(async () => {
    (host.querySelector('button[aria-label="Copy SPINOLD1234567"]') as HTMLButtonElement).click()
    await Promise.resolve()
  })
  expect(mocks.writeText).toHaveBeenCalledWith("SPINOLD1234567")
  expect(host.textContent).toContain("Copied")
})

it("previews a hovered prize in the pointer spotlight", async () => {
  await act(async () => root.render(<RewardWheelCard data={data()} />))
  const spotlight = host.querySelector("[data-wheel-spotlight]")
  expect(spotlight?.textContent).toContain("10 M Coins")

  await act(async () => {
    host.querySelector('[data-wheel-slice="1"]')?.dispatchEvent(new Event("pointerover", { bubbles: true }))
  })
  expect(spotlight?.textContent).toContain("₹50 Off")
  expect(spotlight?.textContent).toContain("chance")
})

it("shows and consumes admin test spins", async () => {
  mocks.claim.mockResolvedValue(coinResult("admin_test"))
  await act(async () => root.render(<RewardWheelCard data={data({ availability: { monthly: 0, orders: 0, adminTest: 2, total: 2, nextMonthLabel: "1 January 2027" } })} />))
  expect(host.querySelector("[data-wheel-admin-test]")?.textContent).toBe("2")

  await act(async () => {
    const button = [...host.querySelectorAll("button")].find((item) => item.textContent?.includes("Spin the Glow Wheel"))!
    button.click()
  })
  expect(host.querySelector("[data-wheel-admin-test]")?.textContent).toBe("1")
  expect(host.querySelector("[data-wheel-spotlight]")?.textContent).toContain("+10 M Coins")
})

it("reveals server-awarded coins with reduced motion and refreshes the live balance", async () => {
  mocks.claim.mockResolvedValue(coinResult())
  await act(async () => root.render(<RewardWheelCard data={data()} />))
  const button = [...host.querySelectorAll("button")].find((item) => item.textContent?.includes("Spin the Glow Wheel"))!
  await act(async () => button.click())
  expect(mocks.claim).toHaveBeenCalledTimes(1)
  expect(mocks.claim).toHaveBeenCalledWith(requestId)
  expect(host.querySelector("[data-wheel-result]")?.textContent).toContain("You won 10 M Coins!")
  expect(host.querySelector("[data-wheel-result]")?.textContent).toContain("New balance: 130 M Coins")
  expect(host.querySelector("[data-wheel-monthly]")?.textContent).toBe("0")
  expect(host.querySelector("[data-wheel-orders]")?.textContent).toBe("2")
  expect(host.querySelector("[data-wheel-total]")?.textContent).toBe("2 spins")
  expect(mocks.refresh).toHaveBeenCalled()
})

it("reveals a personal SPIN code with minimum spend and expiry details", async () => {
  mocks.claim.mockResolvedValue({
    ok: true,
    balance: 120,
    spin: { ...coinResult("order").spin, slice_id: slices[1].id, slice_label: "₹50 Off", reward_type: "promo_fixed", reward_value: 50, coins_awarded: 0, promo_code: "SPINNEW1234567" },
    promo: { id: "promo-new", code: "SPINNEW1234567", discount_type: "fixed", discount_value: 50, min_order_amount: 999, expires_at: "2027-02-28T18:29:59Z" },
  })
  await act(async () => root.render(<RewardWheelCard data={data({ availability: { monthly: 0, orders: 1, adminTest: 0, total: 1, nextMonthLabel: "1 January 2027" } })} />))
  await act(async () => {
    const button = [...host.querySelectorAll("button")].find((item) => item.textContent?.includes("Spin the Glow Wheel"))!
    button.click()
  })
  const result = host.querySelector("[data-wheel-result]")
  expect(result?.textContent).toContain("SPINNEW1234567")
  expect(result?.textContent).toContain("Min. spend ₹999")
  expect(result?.textContent).toContain("Expires 28 Feb 2027")
  expect(host.querySelector("[data-wheel-monthly]")?.textContent).toBe("0")
  expect(host.querySelector("[data-wheel-orders]")?.textContent).toBe("0")
})

it("explains the next unlock and disables the campaign cleanly", async () => {
  await act(async () => root.render(<RewardWheelCard data={data({ availability: { monthly: 0, orders: 0, adminTest: 0, total: 0, nextMonthLabel: "1 January 2027" } })} />))
  expect(host.querySelector("[data-wheel-next-unlock]")?.textContent).toContain("1 January 2027")
  expect(host.querySelector("[data-wheel-next-unlock]")?.textContent).toContain("₹999+")
  expect((([...host.querySelectorAll("button")].find((item) => item.textContent?.includes("No Spins Available"))) as HTMLButtonElement).disabled).toBe(true)

  await act(async () => root.render(<RewardWheelCard data={data({ config: { is_enabled: false, monthly_free_spins: 1, order_spin_min_amount: 999 } })} />))
  expect(host.textContent).toContain("The Glow Wheel is taking a short break")
  expect(mocks.claim).not.toHaveBeenCalled()
})
