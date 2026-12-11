export const REWARD_WHEEL_REWARD_TYPES = ["coins", "promo_fixed", "promo_percent", "none"] as const

export const ADMIN_TEST_SPINS = 5

export type RewardWheelRewardType = (typeof REWARD_WHEEL_REWARD_TYPES)[number]

export interface RewardWheelConfig {
  is_enabled: boolean
  monthly_free_spins: number
  order_spin_min_amount: number
  updated_at?: string
  updated_by?: string | null
}

export interface RewardWheelSlice {
  id: string
  position: number
  label: string
  reward_type: RewardWheelRewardType
  reward_value: number
  min_order_amount: number
  expiry_days: number
  weight: number
  color: string
  is_active: boolean
}

export interface RewardWheelPromo {
  id: string
  code: string
  discount_type: "fixed" | "percentage"
  discount_value: number
  min_order_amount: number
  expires_at: string | null
  created_at?: string
}

export interface RewardWheelData {
  config: RewardWheelConfig
  slices: RewardWheelSlice[]
  availability: {
    monthly: number
    orders: number
    adminTest: number
    total: number
    nextMonthLabel: string
  }
  activePromos: RewardWheelPromo[]
}

export interface RewardWheelSpin {
  id: string
  claim_source: "monthly" | "order" | "admin_test"
  claim_period: string | null
  order_id: string | null
  slice_id: string | null
  slice_label: string
  reward_type: RewardWheelRewardType
  reward_value: number
  coins_awarded: number
  promo_code: string | null
  created_at: string
}

export type ClaimRewardWheelResult =
  | { ok: true; spin: RewardWheelSpin; balance: number; promo: RewardWheelPromo | null }
  | { ok: false; reason: "disabled" | "no_spins" | "unauthorized" | "unverified" | "invalid_request" | "error"; message?: string }

export interface RewardWheelAuditRow extends RewardWheelSpin {
  customer_name: string
  user_id: string
  promo_used: boolean
  promo_expires_at: string | null
}

export type RewardWheelAdminInput = {
  config: RewardWheelConfig
  slices: RewardWheelSlice[]
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value)
}

export function getIstClaimPeriod(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now)
  const year = parts.find((part) => part.type === "year")?.value
  const month = parts.find((part) => part.type === "month")?.value
  if (!year || !month) throw new Error("Unable to resolve IST claim period")
  return `${year}-${month}`
}

export function getNextIstMonthLabel(now = new Date()): string {
  const period = getIstClaimPeriod(now)
  const [year, month] = period.split("-").map(Number)
  const nextMonthAtIstMidnight = new Date(Date.UTC(year, month, 1, -5, -30))
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(nextMonthAtIstMidnight)
}

export function getSliceChance(
  slice: Pick<RewardWheelSlice, "id" | "weight" | "is_active">,
  slices: Array<Pick<RewardWheelSlice, "id" | "weight" | "is_active">>
): number {
  if (!slice.is_active) return 0
  const total = slices.reduce((sum, item) => item.is_active ? sum + Math.max(0, Number(item.weight) || 0) : sum, 0)
  return total > 0 ? (Math.max(0, Number(slice.weight) || 0) / total) * 100 : 0
}

export function getWheelTargetRotation(currentRotation: number, sliceIndex: number, sliceCount: number): number {
  if (sliceCount < 1 || sliceIndex < 0 || sliceIndex >= sliceCount) return currentRotation
  const segment = 360 / sliceCount
  const desired = (360 - (sliceIndex * segment + segment / 2)) % 360
  const current = ((currentRotation % 360) + 360) % 360
  const delta = (desired - current + 360) % 360
  return currentRotation + 360 * 5 + delta
}

export function formatWheelReward(type: RewardWheelRewardType, value: number): string {
  if (type === "coins") return `${Number(value).toLocaleString("en-IN")} M Coins`
  if (type === "promo_fixed") return `₹${Number(value).toLocaleString("en-IN")} off`
  if (type === "promo_percent") return `${Number(value).toLocaleString("en-IN")}% off`
  return "No reward this time"
}

function validNumber(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= maximum
}

export function validateRewardWheelConfiguration(input: RewardWheelAdminInput):
  | { ok: true; value: RewardWheelAdminInput }
  | { ok: false; error: string } {
  const config = input?.config
  const slices = input?.slices
  if (!config || typeof config.is_enabled !== "boolean") return { ok: false, error: "Invalid campaign enabled state." }
  if (!Number.isInteger(config.monthly_free_spins) || config.monthly_free_spins < 0 || config.monthly_free_spins > 1) {
    return { ok: false, error: "Monthly free spins must be 0 or 1." }
  }
  if (!validNumber(config.order_spin_min_amount, 0, 10_000_000)) {
    return { ok: false, error: "Enter a valid order spin minimum amount." }
  }
  if (!Array.isArray(slices) || slices.length < 2 || slices.length > 12) {
    return { ok: false, error: "Keep between 2 and 12 slices." }
  }
  if (slices.filter((slice) => slice?.is_active).length < 2) {
    return { ok: false, error: "At least two slices must be active." }
  }

  const ids = new Set<string>()
  const normalized: RewardWheelSlice[] = []
  for (let index = 0; index < slices.length; index++) {
    const slice = slices[index]
    if (!slice || typeof slice.label !== "string" || !slice.label.trim() || slice.label.trim().length > 40) {
      return { ok: false, error: `Slice ${index + 1} needs a label of 1–40 characters.` }
    }
    if (!REWARD_WHEEL_REWARD_TYPES.includes(slice.reward_type)) {
      return { ok: false, error: `Slice ${index + 1} has an invalid reward type.` }
    }
    if (!validNumber(slice.reward_value, 0, 100_000) || !validNumber(slice.min_order_amount, 0, 10_000_000)) {
      return { ok: false, error: `Slice ${index + 1} has an invalid reward or minimum order amount.` }
    }
    if (slice.reward_type === "none" && slice.reward_value !== 0) {
      return { ok: false, error: `Slice ${index + 1}: no-reward slices must have a value of 0.` }
    }
    if (slice.reward_type === "coins" && (!Number.isInteger(slice.reward_value) || slice.reward_value < 1)) {
      return { ok: false, error: `Slice ${index + 1}: coin rewards must be whole numbers of at least 1.` }
    }
    if (slice.reward_type === "promo_fixed" && slice.reward_value < 1) {
      return { ok: false, error: `Slice ${index + 1}: fixed discounts must be at least ₹1.` }
    }
    if (slice.reward_type === "promo_percent" && (slice.reward_value <= 0 || slice.reward_value > 100)) {
      return { ok: false, error: `Slice ${index + 1}: percentage discounts must be above 0 and at most 100.` }
    }
    if (!Number.isInteger(slice.expiry_days) || slice.expiry_days < 1 || slice.expiry_days > 365) {
      return { ok: false, error: `Slice ${index + 1}: expiry must be 1–365 days.` }
    }
    if (!validNumber(slice.weight, 0.000001, 100_000)) {
      return { ok: false, error: `Slice ${index + 1}: weight must be greater than 0.` }
    }
    if (typeof slice.color !== "string" || !HEX_COLOR_PATTERN.test(slice.color)) {
      return { ok: false, error: `Slice ${index + 1}: use a six-digit hex color.` }
    }
    if (typeof slice.is_active !== "boolean") return { ok: false, error: `Slice ${index + 1}: invalid active state.` }
    if (!isUuid(slice.id) || ids.has(slice.id)) return { ok: false, error: `Slice ${index + 1}: invalid or duplicate slice ID.` }
    ids.add(slice.id)
    normalized.push({
      id: slice.id,
      position: index,
      label: slice.label.trim(),
      reward_type: slice.reward_type,
      reward_value: slice.reward_value,
      min_order_amount: slice.min_order_amount,
      expiry_days: slice.expiry_days,
      weight: slice.weight,
      color: slice.color.toUpperCase(),
      is_active: slice.is_active,
    })
  }

  return {
    ok: true,
    value: {
      config: {
        is_enabled: config.is_enabled,
        monthly_free_spins: config.monthly_free_spins,
        order_spin_min_amount: config.order_spin_min_amount,
      },
      slices: normalized,
    },
  }
}
