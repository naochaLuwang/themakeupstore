"use server"

import { revalidatePath } from "next/cache"
import { requireAdmin } from "@/lib/admin"
import {
  ADMIN_TEST_SPINS,
  getIstClaimPeriod,
  getNextIstMonthLabel,
  isUuid,
  validateRewardWheelConfiguration,
  type ClaimRewardWheelResult,
  type RewardWheelAdminInput,
  type RewardWheelAuditRow,
  type RewardWheelConfig,
  type RewardWheelData,
  type RewardWheelPromo,
  type RewardWheelSlice,
} from "@/lib/reward-wheel"
import { createAdminClient } from "@/utils/supabase/admin"
import { createClient } from "@/utils/supabase/server"

function isVerified(user: { email_confirmed_at?: string; phone_confirmed_at?: string }) {
  return Boolean(user.email_confirmed_at || user.phone_confirmed_at)
}

type PromoRow = {
  id: string
  code: string
  discount_type: "fixed" | "percentage"
  discount_value: number | string
  min_order_amount: number | string | null
  expires_at: string | null
  created_at?: string
}

type AuditQueryRow = Omit<RewardWheelAuditRow, "customer_name" | "promo_used" | "promo_expires_at" | "reward_value" | "coins_awarded"> & {
  reward_value: number | string
  coins_awarded: number | string | null
  profiles: { full_name: string | null } | Array<{ full_name: string | null }> | null
  promo_codes: { used_count: number | null; expires_at: string | null } | Array<{ used_count: number | null; expires_at: string | null }> | null
}

function firstEmbedded<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] || null : value
}

function normalizePromo(row: PromoRow): RewardWheelPromo {
  return {
    id: row.id,
    code: row.code,
    discount_type: row.discount_type,
    discount_value: Number(row.discount_value),
    min_order_amount: Number(row.min_order_amount || 0),
    expires_at: row.expires_at || null,
    created_at: row.created_at || undefined,
  }
}

export async function getRewardWheelData(): Promise<RewardWheelData | null> {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user || !isVerified(user)) return null

  try {
    const db = await createAdminClient()
    const now = new Date()
    const period = getIstClaimPeriod(now)
    const [configRes, slicesRes, monthlyRes, orderClaimsRes, ordersRes, promosRes, profileRes, adminTestRes] = await Promise.all([
      db.from("reward_wheel_config").select("is_enabled, monthly_free_spins, order_spin_min_amount, updated_at, updated_by").eq("id", "default").maybeSingle(),
      db.from("reward_wheel_slices").select("id, position, label, reward_type, reward_value, min_order_amount, expiry_days, weight, color, is_active").eq("is_active", true).order("position"),
      db.from("reward_wheel_spins").select("id").eq("user_id", user.id).eq("claim_source", "monthly").eq("claim_period", period).maybeSingle(),
      db.from("reward_wheel_spins").select("order_id").eq("user_id", user.id).eq("claim_source", "order"),
      db.from("orders").select("id, total").eq("user_id", user.id).in("status", ["delivered", "picked_up"]),
      db.from("promo_codes").select("id, code, discount_type, discount_value, min_order_amount, expires_at, created_at")
        .eq("assigned_user_id", user.id).eq("welcome_source", "wheel").eq("is_active", true).eq("used_count", 0)
        .or(`expires_at.gt.${now.toISOString()},expires_at.is.null`)
        .or(`starts_at.lte.${now.toISOString()},starts_at.is.null`)
        .order("created_at", { ascending: false }).limit(6),
      db.from("profiles").select("is_admin, user_type").eq("id", user.id).maybeSingle(),
      db.from("reward_wheel_spins").select("id").eq("user_id", user.id).eq("claim_source", "admin_test").eq("claim_period", period),
    ])

    const firstError = [configRes.error, slicesRes.error, monthlyRes.error, orderClaimsRes.error, ordersRes.error, promosRes.error, profileRes.error, adminTestRes.error].find(Boolean)
    if (firstError || !configRes.data) return null

    const config: RewardWheelConfig = {
      is_enabled: Boolean(configRes.data.is_enabled),
      monthly_free_spins: Number(configRes.data.monthly_free_spins),
      order_spin_min_amount: Number(configRes.data.order_spin_min_amount),
      updated_at: configRes.data.updated_at,
      updated_by: configRes.data.updated_by,
    }
    const claimedOrderIds = new Set((orderClaimsRes.data || []).map((row) => row.order_id).filter(Boolean))
    const orderSpins = (ordersRes.data || []).filter((order) => Number(order.total) >= config.order_spin_min_amount && !claimedOrderIds.has(order.id)).length
    const monthlySpins = config.monthly_free_spins > 0 && !monthlyRes.data ? 1 : 0
    const isAdmin = Boolean(profileRes.data?.is_admin || profileRes.data?.user_type === "admin")
    const adminTestSpins = isAdmin ? Math.max(0, ADMIN_TEST_SPINS - (adminTestRes.data?.length || 0)) : 0

    return {
      config,
      slices: (slicesRes.data || []).map((slice) => ({
        ...slice,
        reward_value: Number(slice.reward_value),
        min_order_amount: Number(slice.min_order_amount),
        weight: Number(slice.weight),
      })) as RewardWheelSlice[],
      availability: {
        monthly: monthlySpins,
        orders: orderSpins,
        adminTest: adminTestSpins,
        total: monthlySpins + orderSpins + adminTestSpins,
        nextMonthLabel: getNextIstMonthLabel(now),
      },
      activePromos: (promosRes.data || []).map(normalizePromo),
    }
  } catch {
    return null
  }
}

export async function claimRewardWheelSpin(requestId: string): Promise<ClaimRewardWheelResult> {
  if (!isUuid(requestId)) return { ok: false, reason: "invalid_request", message: "Invalid spin request. Refresh and try again." }
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return { ok: false, reason: "unauthorized", message: "Sign in to spin the Glow Wheel." }
  if (!isVerified(user)) return { ok: false, reason: "unverified", message: "Verify your account before spinning." }

  const db = await createAdminClient()
  const { data, error } = await db.rpc("claim_reward_wheel_spin", { p_user_id: user.id, p_request: requestId })
  if (error || !data) {
    console.error("Glow Wheel claim failed", { code: error?.code, message: error?.message, hasData: Boolean(data) })
    return { ok: false, reason: "error", message: "We couldn’t confirm your spin. Please retry before starting a new one." }
  }

  const result = data as ClaimRewardWheelResult
  if (result.ok) {
    revalidatePath("/rewards")
    revalidatePath("/rewards/wheel")
    revalidatePath("/rewards/history")
    revalidatePath("/offers")
    revalidatePath("/checkout")
    revalidatePath("/profile/notifications")
  }
  return result
}

export async function getRewardWheelAdminData(): Promise<{
  config: RewardWheelConfig
  slices: RewardWheelSlice[]
  audit: RewardWheelAuditRow[]
}> {
  const { supabase } = await requireAdmin()
  const [configRes, slicesRes, spinsRes] = await Promise.all([
    supabase.from("reward_wheel_config").select("is_enabled, monthly_free_spins, order_spin_min_amount, updated_at, updated_by").eq("id", "default").maybeSingle(),
    supabase.from("reward_wheel_slices").select("id, position, label, reward_type, reward_value, min_order_amount, expiry_days, weight, color, is_active").order("position"),
    supabase.from("reward_wheel_spins").select(`
      id, user_id, claim_source, claim_period, order_id, slice_id, slice_label,
      reward_type, reward_value, coins_awarded, promo_code, created_at,
      profiles!reward_wheel_spins_user_id_fkey(full_name),
      promo_codes!reward_wheel_spins_promo_code_id_fkey(used_count, expires_at)
    `).order("created_at", { ascending: false }).limit(50),
  ])
  if (configRes.error || slicesRes.error || spinsRes.error || !configRes.data) {
    throw new Error("Unable to load Glow Wheel configuration. Run the migration and refresh.")
  }

  const config: RewardWheelConfig = {
    is_enabled: Boolean(configRes.data.is_enabled),
    monthly_free_spins: Number(configRes.data.monthly_free_spins),
    order_spin_min_amount: Number(configRes.data.order_spin_min_amount),
    updated_at: configRes.data.updated_at,
    updated_by: configRes.data.updated_by,
  }
  const slices = (slicesRes.data || []).map((slice) => ({
    ...slice,
    reward_value: Number(slice.reward_value),
    min_order_amount: Number(slice.min_order_amount),
    weight: Number(slice.weight),
  })) as RewardWheelSlice[]
  const audit = (spinsRes.data || []).map((row: AuditQueryRow): RewardWheelAuditRow => {
    const profile = firstEmbedded(row.profiles)
    const promo = firstEmbedded(row.promo_codes)
    return {
      id: row.id,
      user_id: row.user_id,
      claim_source: row.claim_source,
      claim_period: row.claim_period,
      order_id: row.order_id,
      slice_id: row.slice_id,
      slice_label: row.slice_label,
      reward_type: row.reward_type,
      reward_value: Number(row.reward_value),
      coins_awarded: Number(row.coins_awarded || 0),
      promo_code: row.promo_code,
      created_at: row.created_at,
      customer_name: profile?.full_name || "Customer",
      promo_used: Number(promo?.used_count || 0) > 0,
      promo_expires_at: promo?.expires_at || null,
    }
  })
  return { config, slices, audit }
}

export async function saveRewardWheelConfiguration(input: RewardWheelAdminInput) {
  const { supabase, user } = await requireAdmin()
  const validated = validateRewardWheelConfiguration(input)
  if (!validated.ok) return { success: false as const, message: validated.error }

  const { error } = await supabase.rpc("save_reward_wheel_config", {
    p_actor: user.id,
    p_config: validated.value.config,
    p_slices: validated.value.slices,
  })
  if (error) return { success: false as const, message: "Unable to save the Glow Wheel. Refresh and try again." }

  revalidatePath("/admin/rewards/wheel")
  revalidatePath("/admin/rewards")
  revalidatePath("/rewards")
  revalidatePath("/rewards/wheel")
  revalidatePath("/offers")
  revalidatePath("/checkout")
  return { success: true as const }
}
