"use server"

import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"
import { recordUserNotifications } from "@/lib/user-notifications"
import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { requireAdmin } from "@/lib/admin"
import {
  DEFAULT_GROWTH_SETTINGS,
  PENDING_REFERRAL_COOKIE,
  generatePersonalWelcomeCode,
  isEligibleNewSignup,
  normalizeReferralCode,
  summarizeReferrals,
  type GrowthCampaignSettings,
} from "@/lib/growth-rewards"

async function readGrowthSettings(db: Awaited<ReturnType<typeof createAdminClient>>): Promise<GrowthCampaignSettings> {
  try {
    const { data, error } = await db
      .from("growth_campaign_settings")
      .select("invite_enabled, referrer_coins, app_qr_welcome_enabled, welcome_discount_amount, welcome_min_order, welcome_expiry_days")
      .eq("id", "default")
      .maybeSingle()

    if (error || !data) return DEFAULT_GROWTH_SETTINGS
    return {
      invite_enabled: Boolean(data.invite_enabled),
      referrer_coins: Number(data.referrer_coins ?? DEFAULT_GROWTH_SETTINGS.referrer_coins),
      app_qr_welcome_enabled: Boolean(data.app_qr_welcome_enabled),
      welcome_discount_amount: Number(data.welcome_discount_amount ?? DEFAULT_GROWTH_SETTINGS.welcome_discount_amount),
      welcome_min_order: Number(data.welcome_min_order ?? DEFAULT_GROWTH_SETTINGS.welcome_min_order),
      welcome_expiry_days: Number(data.welcome_expiry_days ?? DEFAULT_GROWTH_SETTINGS.welcome_expiry_days),
    }
  } catch {
    return DEFAULT_GROWTH_SETTINGS
  }
}

async function ensureUserReferralCode(
  db: Awaited<ReturnType<typeof createAdminClient>>,
  userId: string
): Promise<string | null> {
  const { data: profile } = await db
    .from("profiles")
    .select("referral_code")
    .eq("id", userId)
    .maybeSingle()

  if (profile?.referral_code) return profile.referral_code

  const candidate = `TMW${crypto.randomUUID().replace(/-/g, "").slice(0, 5).toUpperCase()}`
  const { data: updated } = await db
    .from("profiles")
    .update({ referral_code: candidate })
    .eq("id", userId)
    .is("referral_code", null)
    .select("referral_code")
    .maybeSingle()

  return updated?.referral_code || profile?.referral_code || null
}

export async function claimGrowthWelcomeAndReferral(input: {
  referralCode?: string | null
  isNativeApp?: boolean
  deviceId?: string | null
}) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return { ok: false as const, newlyIssuedCode: null, referralLinked: false }

  const db = await createAdminClient()
  const settings = await readGrowthSettings(db)

  let cookieReferral: string | null = null
  try {
    const store = await cookies()
    cookieReferral = store.get(PENDING_REFERRAL_COOKIE)?.value || null
  } catch { /* ignore outside cookie context */ }

  const requestedCode =
    normalizeReferralCode(input.referralCode) ||
    normalizeReferralCode(typeof user.user_metadata?.referral_code === "string" ? user.user_metadata.referral_code : null) ||
    normalizeReferralCode(cookieReferral)

  const [ordersCountRes, existingReferralRes, existingVoucherRes] = await Promise.all([
    db.from("orders").select("id", { count: "exact", head: true }).eq("user_id", user.id).neq("status", "cancelled"),
    db.from("referrals").select("id, status").eq("referred_user_id", user.id).maybeSingle(),
    db.from("welcome_vouchers").select("id, code").eq("user_id", user.id).maybeSingle(),
  ])

  const priorOrderCount = ordersCountRes.count ?? 0
  const eligibleNew = isEligibleNewSignup(user.created_at, priorOrderCount)

  await ensureUserReferralCode(db, user.id).catch(() => null)

  let referralLinked = false
  if (settings.invite_enabled && requestedCode && !existingReferralRes.data && eligibleNew) {
    const { data: referrer } = await db
      .from("profiles")
      .select("id")
      .ilike("referral_code", requestedCode)
      .is("deleted_at", null)
      .maybeSingle()

    if (referrer?.id && referrer.id !== user.id) {
      const { error: refErr } = await db.from("referrals").insert({
        referrer_id: referrer.id,
        referred_user_id: user.id,
        referral_code: requestedCode,
        status: "pending",
        referrer_coins: settings.referrer_coins,
      })
      if (!refErr) referralLinked = true
    }
  }

  let newlyIssuedCode: string | null = null
  const wantsAppWelcome = Boolean(input.isNativeApp) && settings.app_qr_welcome_enabled
  const wantsReferralWelcome = (referralLinked || Boolean(existingReferralRes.data)) && settings.invite_enabled
  const source: "referral" | "app_signup" | null = wantsReferralWelcome
    ? "referral"
    : wantsAppWelcome
    ? "app_signup"
    : null

  if (source && !existingVoucherRes.data && eligibleNew && settings.welcome_discount_amount > 0) {
    const cleanDeviceId = (input.deviceId || "").trim().slice(0, 128) || null
    let deviceAlreadyUsed = false
    if (cleanDeviceId) {
      const { data: deviceVoucher } = await db
        .from("welcome_vouchers")
        .select("id")
        .eq("device_id", cleanDeviceId)
        .maybeSingle()
      if (deviceVoucher) deviceAlreadyUsed = true
    }

    if (!deviceAlreadyUsed) {
      const now = new Date()
      const expiresAt = new Date(now.getTime() + settings.welcome_expiry_days * 86_400_000).toISOString()
      const code = generatePersonalWelcomeCode()

      const { data: promo, error: promoErr } = await db
        .from("promo_codes")
        .insert({
          code,
          description:
            source === "referral"
              ? `Invite welcome offer: ₹${settings.welcome_discount_amount} off on ₹${settings.welcome_min_order}+`
              : `App welcome offer: ₹${settings.welcome_discount_amount} off on ₹${settings.welcome_min_order}+`,
          discount_type: "fixed",
          discount_value: settings.welcome_discount_amount,
          apply_to: "all",
          min_order_amount: settings.welcome_min_order,
          max_discount_amount: settings.welcome_discount_amount,
          usage_limit: 1,
          used_count: 0,
          once_per_user: true,
          is_active: true,
          starts_at: now.toISOString(),
          expires_at: expiresAt,
          assigned_user_id: user.id,
          welcome_source: source,
        })
        .select("id, code")
        .single()

      if (!promoErr && promo) {
        const { error: voucherErr } = await db.from("welcome_vouchers").insert({
          user_id: user.id,
          promo_code_id: promo.id,
          code: promo.code,
          source,
          device_id: cleanDeviceId,
        })

        if (voucherErr) {
          await db.from("promo_codes").delete().eq("id", promo.id)
        } else {
          newlyIssuedCode = promo.code
          await recordUserNotifications(db, [user.id], {
            title: "Welcome Gift: ₹200 Off Unlocked!",
            body: `Use promo code ${promo.code} at checkout to save ₹200 on orders of ₹${settings.welcome_min_order}+.`,
            type: "promo",
            linkUrl: "/profile/invite",
          })
        }
      }
    }
  }

  try {
    const store = await cookies()
    if (store.get(PENDING_REFERRAL_COOKIE)) {
      store.delete(PENDING_REFERRAL_COOKIE)
    }
  } catch { /* ignore in non-mutable cookie contexts */ }

  if (newlyIssuedCode || referralLinked) {
    revalidatePath("/rewards")
    revalidatePath("/profile/invite")
    revalidatePath("/profile/notifications")
    revalidatePath("/checkout")
  }

  return { ok: true as const, newlyIssuedCode, referralLinked }
}

export async function getMyGrowthSummary() {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return null

  const db = await createAdminClient()
  const [settings, referralCode, referralsRes, voucherRes] = await Promise.all([
    readGrowthSettings(db),
    ensureUserReferralCode(db, user.id),
    db
      .from("referrals")
      .select("id, status, referrer_coins, created_at, rewarded_at")
      .eq("referrer_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("welcome_vouchers")
      .select("id, code, source, promo_code_id, created_at, promo_codes(discount_value, min_order_amount, expires_at, used_count, is_active)")
      .eq("user_id", user.id)
      .maybeSingle(),
  ])

  const summary = summarizeReferrals(referralsRes.data || [])
  const rawVoucher = voucherRes.data as {
    id: string
    code: string
    source: "app_signup" | "referral"
    created_at: string
    promo_codes?: {
      discount_value?: number
      min_order_amount?: number
      expires_at?: string | null
      used_count?: number
      is_active?: boolean
    } | null
  } | null

  let welcomeVoucher: {
    code: string
    source: "app_signup" | "referral"
    discountAmount: number
    minOrderAmount: number
    expiresAt: string | null
    status: "available" | "redeemed" | "expired"
  } | null = null

  if (rawVoucher?.promo_codes) {
    const p = rawVoucher.promo_codes
    const isRedeemed = Number(p.used_count || 0) >= 1 || !p.is_active
    const isExpired = !isRedeemed && !!p.expires_at && Date.parse(p.expires_at) <= Date.now()
    welcomeVoucher = {
      code: rawVoucher.code,
      source: rawVoucher.source,
      discountAmount: Number(p.discount_value || settings.welcome_discount_amount),
      minOrderAmount: Number(p.min_order_amount || settings.welcome_min_order),
      expiresAt: p.expires_at || null,
      status: isRedeemed ? "redeemed" : isExpired ? "expired" : "available",
    }
  }

  return {
    referralCode,
    settings,
    referrals: summary,
    welcomeVoucher,
  }
}

export async function getGrowthAdminReport() {
  const { supabase } = await requireAdmin()
  const [settings, referralsRes, vouchersRes] = await Promise.all([
    readGrowthSettings(supabase),
    supabase
      .from("referrals")
      .select("id, status, referrer_coins, created_at, rewarded_at, referral_code")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("welcome_vouchers")
      .select("id, code, source, created_at, promo_codes(used_count, discount_value)")
      .order("created_at", { ascending: false })
      .limit(100),
  ])

  const refRows = referralsRes.data || []
  const voucherRows = (vouchersRes.data || []) as {
    id: string
    code: string
    source: string
    created_at: string
    promo_codes?: { used_count?: number; discount_value?: number } | null
  }[]

  const refSummary = summarizeReferrals(refRows)
  const vouchersClaimed = voucherRows.length
  const vouchersRedeemed = voucherRows.filter((v) => Number(v.promo_codes?.used_count || 0) >= 1).length
  const appSignupVouchers = voucherRows.filter((v) => v.source === "app_signup").length
  const referralVouchers = voucherRows.filter((v) => v.source === "referral").length

  return {
    settings,
    stats: {
      ...refSummary,
      vouchersClaimed,
      vouchersRedeemed,
      appSignupVouchers,
      referralVouchers,
    },
    recentReferrals: refRows.slice(0, 20),
    recentVouchers: voucherRows.slice(0, 20),
  }
}

export async function updateGrowthSettings(formData: FormData) {
  const { supabase } = await requireAdmin()

  const referrer_coins = Math.max(0, Math.min(10000, Math.floor(Number(formData.get("referrer_coins") ?? 100))))
  const welcome_discount_amount = Math.max(0, Math.min(10000, Math.floor(Number(formData.get("welcome_discount_amount") ?? 200))))
  const welcome_min_order = Math.max(0, Math.floor(Number(formData.get("welcome_min_order") ?? 999)))
  const welcome_expiry_days = Math.max(1, Math.min(365, Math.floor(Number(formData.get("welcome_expiry_days") ?? 30))))

  if (
    !Number.isFinite(referrer_coins) ||
    !Number.isFinite(welcome_discount_amount) ||
    !Number.isFinite(welcome_min_order) ||
    !Number.isFinite(welcome_expiry_days)
  ) {
    return { success: false, message: "Enter valid whole numbers" }
  }

  const { error } = await supabase
    .from("growth_campaign_settings")
    .upsert({
      id: "default",
      invite_enabled: formData.get("invite_enabled") === "on",
      referrer_coins,
      app_qr_welcome_enabled: formData.get("app_qr_welcome_enabled") === "on",
      welcome_discount_amount,
      welcome_min_order,
      welcome_expiry_days,
      updated_at: new Date().toISOString(),
    })

  if (error) return { success: false, message: error.message }

  revalidatePath("/admin/growth")
  revalidatePath("/profile/invite")
  revalidatePath("/rewards")
  revalidatePath("/welcome")
  return { success: true }
}
