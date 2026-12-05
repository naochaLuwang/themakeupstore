export const APP_STORE_URL = "https://apps.apple.com/in/app/the-makeup-store/id6807716530"
export const GOOGLE_PLAY_URL = "https://play.google.com/store/apps/details?id=com.themakeupstorewangkhei.twa"
export const STORE_SITE_URL = "https://themakeupstorewangkhei.com"
export const PENDING_REFERRAL_STORAGE_KEY = "tms_pending_referral_code"
export const PENDING_REFERRAL_COOKIE = "tms_referral_code"

export interface GrowthCampaignSettings {
  invite_enabled: boolean
  referrer_coins: number
  app_qr_welcome_enabled: boolean
  welcome_discount_amount: number
  welcome_min_order: number
  welcome_expiry_days: number
}

export const DEFAULT_GROWTH_SETTINGS: GrowthCampaignSettings = {
  invite_enabled: true,
  referrer_coins: 100,
  app_qr_welcome_enabled: true,
  welcome_discount_amount: 200,
  welcome_min_order: 999,
  welcome_expiry_days: 30,
}

export const NEW_SIGNUP_WINDOW_MS = 48 * 3_600_000

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

export function normalizeReferralCode(raw?: string | null): string | null {
  const cleaned = (raw || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "")
  if (cleaned.length < 4 || cleaned.length > 20) return null
  return cleaned
}

export function generatePersonalWelcomeCode(randomBytes?: Uint8Array): string {
  const bytes = randomBytes && randomBytes.length >= 6
    ? randomBytes
    : crypto.getRandomValues(new Uint8Array(6))
  let suffix = ""
  for (let i = 0; i < 6; i++) {
    suffix += CODE_CHARS[bytes[i] % CODE_CHARS.length]
  }
  return `WELCOME${suffix}`
}

export function isEligibleNewSignup(
  createdAtIso?: string | null,
  priorOrderCount = 0,
  now = Date.now()
): boolean {
  if (priorOrderCount > 0 || !createdAtIso) return false
  const createdMs = Date.parse(createdAtIso)
  if (!Number.isFinite(createdMs)) return false
  return now - createdMs <= NEW_SIGNUP_WINDOW_MS
}

export function detectStorePlatform(
  userAgent: string,
  platform = "",
  maxTouchPoints = 0
): "ios" | "android" {
  const isIOS =
    /iPad|iPhone|iPod/.test(userAgent) ||
    (platform === "MacIntel" && maxTouchPoints > 1)
  return isIOS ? "ios" : "android"
}

export interface ReferralRecordSummary {
  status: string
  referrer_coins?: number | null
}

export function summarizeReferrals(rows: ReferralRecordSummary[]) {
  let invitedCount = 0
  let pendingCount = 0
  let rewardedCount = 0
  let coinsEarned = 0

  for (const row of rows) {
    invitedCount++
    if (row.status === "pending") pendingCount++
    if (row.status === "rewarded") {
      rewardedCount++
      coinsEarned += Math.max(0, Number(row.referrer_coins || 0))
    }
  }

  return { invitedCount, pendingCount, rewardedCount, coinsEarned }
}
