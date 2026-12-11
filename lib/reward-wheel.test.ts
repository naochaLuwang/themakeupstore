import { describe, expect, it } from "vitest"
import {
  getIstClaimPeriod,
  getNextIstMonthLabel,
  getSliceChance,
  getWheelTargetRotation,
  validateRewardWheelConfiguration,
  type RewardWheelAdminInput,
  type RewardWheelSlice,
} from "./reward-wheel"

const firstId = "11111111-1111-4111-8111-111111111111"
const secondId = "22222222-2222-4222-8222-222222222222"

function slice(id: string, position: number, weight = 1): RewardWheelSlice {
  return {
    id,
    position,
    label: `Slice ${position + 1}`,
    reward_type: position === 0 ? "coins" : "none",
    reward_value: position === 0 ? 10 : 0,
    min_order_amount: 0,
    expiry_days: 30,
    weight,
    color: "#FC2779",
    is_active: true,
  }
}

function validInput(): RewardWheelAdminInput {
  return {
    config: { is_enabled: true, monthly_free_spins: 1, order_spin_min_amount: 999 },
    slices: [slice(firstId, 0, 3), slice(secondId, 1, 1)],
  }
}

describe("IST wheel periods", () => {
  it("changes the claim month exactly at IST midnight, including year end", () => {
    expect(getIstClaimPeriod(new Date("2026-11-30T18:29:59.999Z"))).toBe("2026-11")
    expect(getIstClaimPeriod(new Date("2026-11-30T18:30:00.000Z"))).toBe("2026-12")
    expect(getIstClaimPeriod(new Date("2026-12-31T18:30:00.000Z"))).toBe("2027-01")
  })

  it("explains the next IST monthly unlock", () => {
    expect(getNextIstMonthLabel(new Date("2026-11-30T18:29:59.999Z"))).toBe("1 December 2026")
    expect(getNextIstMonthLabel(new Date("2026-12-31T18:30:00.000Z"))).toBe("1 February 2027")
  })
})

describe("weighted wheel math", () => {
  it("uses only active weights for live chance previews", () => {
    const slices = [slice(firstId, 0, 3), slice(secondId, 1, 1)]
    expect(getSliceChance(slices[0], slices)).toBe(75)
    expect(getSliceChance(slices[1], slices)).toBe(25)
    slices[1].is_active = false
    expect(getSliceChance(slices[0], slices)).toBe(100)
    expect(getSliceChance(slices[1], slices)).toBe(0)
    expect(getSliceChance(slices[0], [{ ...slices[0], weight: 0, is_active: true }])).toBe(0)
  })

  it("lands the selected slice center at the pointer and always adds five turns", () => {
    for (let index = 0; index < 4; index++) {
      const rotation = getWheelTargetRotation(0, index, 4)
      const expected = (360 - (index * 90 + 45)) % 360
      expect(rotation - 1800).toBe(expected)
      expect(getWheelTargetRotation(rotation, index, 4) - rotation).toBe(1800)
    }
    expect(getWheelTargetRotation(720, -1, 4)).toBe(720)
    expect(getWheelTargetRotation(720, 4, 4)).toBe(720)
  })
})

describe("admin validation", () => {
  it("normalizes labels, positions and colors for a valid campaign", () => {
    const input = validInput()
    input.slices[0].label = "  10 Coins  "
    input.slices[0].color = "#fc2779"
    const result = validateRewardWheelConfiguration(input)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.slices[0]).toMatchObject({ label: "10 Coins", position: 0, color: "#FC2779" })
      expect(result.value.config.order_spin_min_amount).toBe(999)
    }
  })

  it.each([
    ["more than one monthly spin", (input: RewardWheelAdminInput) => { input.config.monthly_free_spins = 2 }],
    ["fewer than two slices", (input: RewardWheelAdminInput) => { input.slices.pop() }],
    ["fewer than two active slices", (input: RewardWheelAdminInput) => { input.slices[1].is_active = false }],
    ["blank labels", (input: RewardWheelAdminInput) => { input.slices[0].label = "  " }],
    ["duplicate IDs", (input: RewardWheelAdminInput) => { input.slices[1].id = input.slices[0].id }],
    ["fractional coins", (input: RewardWheelAdminInput) => { input.slices[0].reward_value = 1.5 }],
    ["invalid percentages", (input: RewardWheelAdminInput) => { input.slices[0].reward_type = "promo_percent"; input.slices[0].reward_value = 101 }],
    ["nonzero no-reward values", (input: RewardWheelAdminInput) => { input.slices[1].reward_value = 1 }],
    ["zero weights", (input: RewardWheelAdminInput) => { input.slices[0].weight = 0 }],
    ["invalid colors", (input: RewardWheelAdminInput) => { input.slices[0].color = "pink" }],
    ["invalid expiry", (input: RewardWheelAdminInput) => { input.slices[0].expiry_days = 0 }],
  ])("rejects %s", (_label, mutate) => {
    const input = validInput()
    mutate(input)
    expect(validateRewardWheelConfiguration(input).ok).toBe(false)
  })
})
