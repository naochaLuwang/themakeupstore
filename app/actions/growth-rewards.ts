"use server"

import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"
import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import {
  DEFAULT_GROWTH_SETTINGS,
  PENDING_REFERRAL_COOKIE,
  generatePersonalWelcomeCode,
  isEligibleNewSignup,
  normalizeReferralCode,
  summarizeReferrals,
  type GrowthCampaignSettings,
} from "@/lib/growth-rewards"
import { recordUserNotifications } from "@/lib/user-notifications"
import { requireAdmin } from "@/lib/admin"

export async function getGrowthCampaignSettings(): Promise<GrowthCampaignSettings> {
  try {
    const db = await createAdminClient()
    const { data } = await db
      .from("growth_campaign_settings")
      .select("invite_enabled, referrer_coins, app_qr_welcome_enabled, welcome_discount_amount, welcome_min_order, welcome_expiry_days")
      .eq("id", "default")
      .maybeSingle()

    if (!data) return DEFAULT_GROWTH_SETTINGS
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

export async function claimGrowthWelcomeAndReferral(input: {
  referralCode?: string | null
  isNativeApp?: boolean
  deviceId?: string | null
  devicePlatform?: string | null
  deviceModel?: string | null
  deviceOs?: string | null
}) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return { ok: false as const, reason: "unauthorized" as const }

  const db = await createAdminClient()
  const settings = await getGrowthCampaignSettings()

  const [{ count: priorOrdersCount }, existingReferralRes, existingVoucherRes] = await Promise.all([
    db.from("orders").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    db.from("referrals").select("id, status").eq("referred_user_id", user.id).maybeSingle(),
    db.from("welcome_vouchers").select("id, code").eq("user_id", user.id).maybeSingle(),
  ])

  const eligibleNew = isEligibleNewSignup(user.created_at, priorOrdersCount ?? 0)
  let cookieReferral: string | null = null
  try {
    const cookieStore = await cookies()
    cookieReferral = cookieStore.get(PENDING_REFERRAL_COOKIE)?.value || null
  } catch { /* ignore outside Next request context */ }
  const metadataReferral = typeof user.user_metadata?.referral_code === "string" ? user.user_metadata.referral_code : null
  const requestedCode = normalizeReferralCode(input.referralCode || cookieReferral || metadataReferral)
  let referralLinked = false

  if (settings.invite_enabled && eligibleNew && requestedCode && !existingReferralRes.data) {
    const { data: referrer } = await db
      .from("profiles")
      .select("id")
      .eq("referral_code", requestedCode)
      .maybeSingle()

    if (referrer && referrer.id !== user.id) {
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
    const rawPlatform = (input.devicePlatform || "").trim().toLowerCase()
    const cleanPlatform =
      rawPlatform === "android" || rawPlatform === "ios" || rawPlatform === "web"
        ? rawPlatform
        : input.isNativeApp
        ? null
        : "web"
    const cleanModel = (input.deviceModel || "").trim().slice(0, 100) || null
    const cleanOs = (input.deviceOs || "").trim().slice(0, 64) || null

    let deviceAlreadyUsed = false
    if (cleanDeviceId) {
      const { data: deviceVoucher } = await db
        .from("welcome_vouchers")
        .select("id, user_id")
        .eq("device_id", cleanDeviceId)
        .maybeSingle()
      if (deviceVoucher && deviceVoucher.user_id !== user.id) {
        deviceAlreadyUsed = true
        try {
          const sinceIso = new Date(Date.now() - 86_400_000).toISOString()
          const { count: recentAttemptCount } = await db
            .from("welcome_device_attempts")
            .select("id", { count: "exact", head: true })
            .eq("user_id", user.id)
            .eq("device_id", cleanDeviceId)
            .gte("created_at", sinceIso)

          if ((recentAttemptCount ?? 0) === 0) {
            await db.from("welcome_device_attempts").insert({
              user_id: user.id,
              device_id: cleanDeviceId,
              device_platform: cleanPlatform,
              device_model: cleanModel,
              device_os: cleanOs,
              source,
              existing_voucher_id: deviceVoucher.id,
              existing_user_id: deviceVoucher.user_id,
              outcome: "blocked_duplicate_device",
            })
          }
        } catch {
          // Optional audit table if migration has not run yet
        }
      }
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
        const baseVoucher = {
          user_id: user.id,
          promo_code_id: promo.id,
          code: promo.code,
          source,
          device_id: cleanDeviceId,
        }
        let { error: voucherErr } = await db.from("welcome_vouchers").insert({
          ...baseVoucher,
          device_platform: cleanPlatform,
          device_model: cleanModel,
          device_os: cleanOs,
        })
        if (voucherErr && /device_platform|device_model|device_os/i.test(voucherErr.message || "")) {
          const fallback = await db.from("welcome_vouchers").insert(baseVoucher)
          voucherErr = fallback.error
        }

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
    revalidatePath("/profile")
    revalidatePath("/profile/invite")
    revalidatePath("/welcome")
    revalidatePath("/rewards")
    revalidatePath("/checkout")
    revalidatePath("/cart")
  } catch { /* ignore outside request scope */ }

  return {
    ok: true as const,
    referralLinked,
    newlyIssuedCode,
    existingCode: existingVoucherRes.data?.code ?? null,
  }
}

export async function getMyGrowthSummary() {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return null

  const db = await createAdminClient()
  const [settings, profileRes, referralsRes, voucherRes] = await Promise.all([
    getGrowthCampaignSettings(),
    db.from("profiles").select("referral_code").eq("id", user.id).maybeSingle(),
    db
      .from("referrals")
      .select("id, status, referrer_coins, created_at, rewarded_at")
      .eq("referrer_id", user.id)
      .order("created_at", { ascending: false }),
    db
      .from("welcome_vouchers")
      .select("code, source, created_at, promo_codes(discount_value, min_order_amount, expires_at, used_count, is_active)")
      .eq("user_id", user.id)
      .maybeSingle(),
  ])

  const referralCode = profileRes.data?.referral_code || null

  const rawVoucher = voucherRes.data as unknown as {
    code: string
    source: "app_signup" | "referral"
    created_at: string
    promo_codes:
      | {
          discount_value: number
          min_order_amount: number | null
          expires_at: string | null
          used_count: number | null
          is_active: boolean | null
        }
      | {
          discount_value: number
          min_order_amount: number | null
          expires_at: string | null
          used_count: number | null
          is_active: boolean | null
        }[]
      | null
  } | null

  const voucherPromo = rawVoucher?.promo_codes
    ? Array.isArray(rawVoucher.promo_codes)
      ? rawVoucher.promo_codes[0] || null
      : rawVoucher.promo_codes
    : null

  let welcomeVoucher: {
    code: string
    source: "app_signup" | "referral"
    discountAmount: number
    minOrderAmount: number
    expiresAt: string | null
    status: "available" | "redeemed" | "expired"
  } | null = null

  if (rawVoucher && voucherPromo) {
    const p = voucherPromo
    const redeemed = Number(p.used_count || 0) >= 1
    const expired = Boolean(p.expires_at && Date.parse(p.expires_at) < Date.now())
    welcomeVoucher = {
      code: rawVoucher.code,
      source: rawVoucher.source,
      discountAmount: Number(p.discount_value || settings.welcome_discount_amount),
      minOrderAmount: Number(p.min_order_amount || settings.welcome_min_order),
      expiresAt: p.expires_at,
      status: redeemed ? "redeemed" : expired || !p.is_active ? "expired" : "available",
    }
  }

  return {
    settings,
    referralCode,
    referrals: summarizeReferrals(referralsRes.data || []),
    welcomeVoucher,
  }
}

export async function getGrowthAdminReport() {
  await requireAdmin()
  const db = await createAdminClient()

  const [settings, referralsRes, vouchersRes] = await Promise.all([
    getGrowthCampaignSettings(),
    db
      .from("referrals")
      .select("id, status, referrer_coins, referral_code, created_at, rewarded_at")
      .order("created_at", { ascending: false })
      .limit(200),
    db
      .from("welcome_vouchers")
      .select("id, code, source, created_at, promo_codes(used_count, discount_value)")
      .order("created_at", { ascending: false })
      .limit(200),
  ])

  const referralSummary = summarizeReferrals(referralsRes.data || [])
  type VoucherPromoMeta = { used_count: number | null; discount_value: number | null }
  const rawVoucherRows = (vouchersRes.data || []) as unknown as {
    id: string
    code: string
    source: string
    created_at: string
    promo_codes: VoucherPromoMeta | VoucherPromoMeta[] | null
  }[]

  const voucherRows = rawVoucherRows.map((v) => ({
    ...v,
    promo_codes: Array.isArray(v.promo_codes) ? v.promo_codes[0] || null : v.promo_codes,
  }))

  const vouchersClaimed = voucherRows.length
  const vouchersRedeemed = voucherRows.filter((v) => Number(v.promo_codes?.used_count || 0) >= 1).length
  const appSignupVouchers = voucherRows.filter((v) => v.source === "app_signup").length
  const referralVouchers = voucherRows.filter((v) => v.source === "referral").length

  return {
    settings,
    stats: {
      ...referralSummary,
      vouchersClaimed,
      vouchersRedeemed,
      appSignupVouchers,
      referralVouchers,
    },
    recentVouchers: voucherRows.slice(0, 20),
  }
}

export async function updateGrowthSettings(formData: FormData) {
  await requireAdmin()
  const db = await createAdminClient()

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
    return { success: false, message: "Please provide valid numeric values." }
  }

  const { error } = await db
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

  if (error) {
    return { success: false, message: error.message }
  }

  revalidatePath("/admin/growth")
  revalidatePath("/welcome")
  revalidatePath("/profile/invite")
  return { success: true }
}
