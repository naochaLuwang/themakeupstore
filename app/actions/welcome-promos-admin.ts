"use server"

import { requireAdmin } from "@/lib/admin"
import {
  buildBlockedDevicesCSV,
  buildWelcomeVouchersCSV,
  filterBlockedDeviceAttempts,
  normalizeWelcomeFilters,
  summarizeAndFilterWelcomeVouchers,
  type BlockedDeviceAttemptRecord,
  type WelcomePromoFilters,
  type WelcomeVoucherRecord,
} from "@/lib/welcome-promos-admin"

interface RawVoucherRow {
  id: string
  user_id: string
  promo_code_id: string
  code: string
  source: "app_signup" | "referral"
  device_id: string | null
  device_platform?: "android" | "ios" | "web" | null
  device_model?: string | null
  device_os?: string | null
  created_at: string
  promo_codes:
    | {
        id: string
        code: string
        discount_value: number | null
        min_order_amount: number | null
        is_active: boolean | null
        used_count: number | null
        usage_limit: number | null
        starts_at: string | null
        expires_at: string | null
      }
    | Array<{
        id: string
        code: string
        discount_value: number | null
        min_order_amount: number | null
        is_active: boolean | null
        used_count: number | null
        usage_limit: number | null
        starts_at: string | null
        expires_at: string | null
      }>
    | null
}

async function fetchWelcomeTelemetryDataset() {
  const { supabase: db } = await requireAdmin()
  let telemetryMigrationPending = false

  // Try extended telemetry columns first; fall back cleanly if migration hasn't applied yet.
  let voucherRes = await db
    .from("welcome_vouchers")
    .select(
      "id, user_id, promo_code_id, code, source, device_id, device_platform, device_model, device_os, created_at, promo_codes(id, code, discount_value, min_order_amount, is_active, used_count, usage_limit, starts_at, expires_at)"
    )
    .order("created_at", { ascending: false })
    .limit(5000)

  if (voucherRes.error && /device_platform|device_model|device_os/i.test(voucherRes.error.message || "")) {
    telemetryMigrationPending = true
    const fallback = await db
      .from("welcome_vouchers")
      .select(
        "id, user_id, promo_code_id, code, source, device_id, created_at, promo_codes(id, code, discount_value, min_order_amount, is_active, used_count, usage_limit, starts_at, expires_at)"
      )
      .order("created_at", { ascending: false })
      .limit(5000)
    voucherRes = fallback as unknown as typeof voucherRes
  }

  if (voucherRes.error) {
    throw new Error(voucherRes.error.message || "Could not load welcome promos")
  }

  const vouchers = (voucherRes.data || []) as unknown as RawVoucherRow[]

  let rawAttempts: Array<{
    id: string
    user_id: string
    device_id: string
    device_platform: "android" | "ios" | "web" | null
    device_model: string | null
    device_os: string | null
    source: "app_signup" | "referral"
    existing_user_id: string | null
    outcome: string
    created_at: string
  }> = []

  const attemptRes = await db
    .from("welcome_device_attempts")
    .select(
      "id, user_id, device_id, device_platform, device_model, device_os, source, existing_user_id, outcome, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(2000)

  if (attemptRes.error) {
    telemetryMigrationPending = true
  } else {
    rawAttempts = (attemptRes.data || []) as typeof rawAttempts
  }

  const userIds = new Set<string>()
  const codes = new Set<string>()
  for (const v of vouchers) {
    if (v.user_id) userIds.add(v.user_id)
    if (v.code) codes.add(v.code.toUpperCase())
  }
  for (const a of rawAttempts) {
    if (a.user_id) userIds.add(a.user_id)
    if (a.existing_user_id) userIds.add(a.existing_user_id)
  }

  const allUserIds = Array.from(userIds)
  const allCodes = Array.from(codes)

  const [referralsRes, pushRes, ordersRes] = await Promise.all([
    allUserIds.length > 0
      ? db
          .from("referrals")
          .select("referred_user_id, referrer_id, referral_code")
          .in("referred_user_id", allUserIds)
      : Promise.resolve({ data: [] }),
    allUserIds.length > 0
      ? db.from("push_subscriptions").select("user_id, platform").in("user_id", allUserIds)
      : Promise.resolve({ data: [] }),
    allCodes.length > 0
      ? db
          .from("orders")
          .select("id, user_id, promo_code, promo_discount_amount, total, status, created_at")
          .in("promo_code", allCodes)
          .neq("status", "cancelled")
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ])

  for (const r of (referralsRes.data || []) as Array<{ referrer_id: string | null }>) {
    if (r.referrer_id) userIds.add(r.referrer_id)
  }

  const completeUserIds = Array.from(userIds)
  const { data: profiles } = completeUserIds.length
    ? await db
        .from("profiles")
        .select("id, full_name, email, phone")
        .in("id", completeUserIds)
    : { data: [] }

  const profileMap = new Map(
    ((profiles || []) as Array<{ id: string; full_name: string | null; email: string | null; phone: string | null }>).map(
      (p) => [p.id, p]
    )
  )

  const referralMap = new Map<string, { referrerId: string; referralCode: string }>()
  for (const r of (referralsRes.data || []) as Array<{
    referred_user_id: string
    referrer_id: string
    referral_code: string
  }>) {
    referralMap.set(r.referred_user_id, {
      referrerId: r.referrer_id,
      referralCode: r.referral_code,
    })
  }

  const pushMap = new Map<string, { platforms: Set<string>; count: number }>()
  for (const ps of (pushRes.data || []) as Array<{ user_id: string; platform: string | null }>) {
    const entry = pushMap.get(ps.user_id) || { platforms: new Set<string>(), count: 0 }
    entry.count += 1
    if (ps.platform) entry.platforms.add(ps.platform.toLowerCase())
    pushMap.set(ps.user_id, entry)
  }

  const orderByCode = new Map<
    string,
    { id: string; total: number; discount: number; status: string | null; createdAt: string }
  >()
  for (const o of (ordersRes.data || []) as Array<{
    id: string
    promo_code: string | null
    promo_discount_amount: number | null
    total: number | null
    status: string | null
    created_at: string
  }>) {
    const key = String(o.promo_code || "").toUpperCase()
    if (!key || orderByCode.has(key)) continue
    orderByCode.set(key, {
      id: o.id,
      total: Number(o.total || 0),
      discount: Number(o.promo_discount_amount || 0),
      status: o.status,
      createdAt: o.created_at,
    })
  }

  const voucherRecords: WelcomeVoucherRecord[] = vouchers.map((v) => {
    const promo = Array.isArray(v.promo_codes) ? v.promo_codes[0] || null : v.promo_codes
    const prof = profileMap.get(v.user_id)
    const ref = referralMap.get(v.user_id)
    const referrerProf = ref ? profileMap.get(ref.referrerId) : null
    const push = pushMap.get(v.user_id)
    const upperCode = String(v.code || "").toUpperCase()
    const ord = orderByCode.get(upperCode)

    return {
      id: v.id,
      voucherId: v.id,
      promoCodeId: v.promo_code_id,
      code: upperCode,
      source: v.source,
      userId: v.user_id,
      customerName: prof?.full_name || prof?.email || prof?.phone || "Customer",
      customerEmail: prof?.email || "",
      customerPhone: prof?.phone || "",
      deviceId: v.device_id || null,
      devicePlatform: v.device_platform || null,
      deviceModel: v.device_model || null,
      deviceOs: v.device_os || null,
      pushPlatforms: push ? Array.from(push.platforms) : [],
      pushTokenCount: push?.count ?? 0,
      referralCode: ref?.referralCode || null,
      referrerName: referrerProf?.full_name || referrerProf?.email || null,
      referrerId: ref?.referrerId || null,
      discountValue: Number(promo?.discount_value || 0),
      minOrderAmount: Number(promo?.min_order_amount || 0),
      isActive: promo?.is_active ?? true,
      usedCount: Math.max(Number(promo?.used_count || 0), ord ? 1 : 0),
      usageLimit: promo?.usage_limit ?? 1,
      startsAt: promo?.starts_at || null,
      expiresAt: promo?.expires_at || null,
      issuedAt: v.created_at,
      redeemedAt: ord?.createdAt || null,
      orderId: ord?.id || null,
      orderTotal: ord?.total ?? 0,
      promoDiscountAmount: ord?.discount ?? 0,
      orderStatus: ord?.status || null,
    }
  })

  const attemptRecords: BlockedDeviceAttemptRecord[] = rawAttempts.map((a) => {
    const prof = profileMap.get(a.user_id)
    const origProf = a.existing_user_id ? profileMap.get(a.existing_user_id) : null
    return {
      id: a.id,
      userId: a.user_id,
      customerName: prof?.full_name || prof?.email || prof?.phone || "Account",
      customerEmail: prof?.email || "",
      customerPhone: prof?.phone || "",
      deviceId: a.device_id,
      devicePlatform: a.device_platform || null,
      deviceModel: a.device_model || null,
      deviceOs: a.device_os || null,
      source: a.source,
      existingUserId: a.existing_user_id,
      existingUserName: origProf?.full_name || origProf?.email || null,
      outcome: a.outcome,
      createdAt: a.created_at,
    }
  })

  return { voucherRecords, attemptRecords, telemetryMigrationPending }
}

export async function getWelcomePromosReport(
  rawFilters: Record<string, string | string[] | undefined>
) {
  const filters: WelcomePromoFilters = normalizeWelcomeFilters(rawFilters)
  const { voucherRecords, attemptRecords, telemetryMigrationPending } =
    await fetchWelcomeTelemetryDataset()

  const voucherResult = summarizeAndFilterWelcomeVouchers(voucherRecords, filters)
  const blockedResult = filterBlockedDeviceAttempts(attemptRecords, filters)

  return {
    filters,
    vouchers: voucherResult,
    blocked: blockedResult,
    telemetryMigrationPending,
  }
}

export async function exportWelcomePromosCSV(
  rawFilters: Record<string, string | string[] | undefined>
): Promise<string> {
  const filters: WelcomePromoFilters = normalizeWelcomeFilters(rawFilters)
  const { voucherRecords, attemptRecords } = await fetchWelcomeTelemetryDataset()

  if (filters.tab === "blocked") {
    const blocked = filterBlockedDeviceAttempts(attemptRecords, filters)
    return buildBlockedDevicesCSV(blocked.filtered)
  }

  const vouchers = summarizeAndFilterWelcomeVouchers(voucherRecords, filters)
  return buildWelcomeVouchersCSV(vouchers.filtered)
}
