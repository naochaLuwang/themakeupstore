import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { computeLoyaltyTier, normalizeLoyaltyTier, qualifyingOrderSpend, type LoyaltyTier } from '@/lib/loyalty-tiers'

export const ADMIN_TIER_OVERRIDE_COOKIE = 'admin_loyalty_tier_override'
export type AdminTierOverrideMode = LoyaltyTier | 'auto'

export function normalizeAdminTierOverrideMode(value?: string | null): AdminTierOverrideMode | null {
  const normalized = (value || '').trim().toLowerCase()
  if (normalized === 'auto' || normalized === 'bronze' || normalized === 'silver' || normalized === 'gold') {
    return normalized
  }
  return null
}

async function readAdminTierOverrideCookie(): Promise<AdminTierOverrideMode | null> {
  try {
    const { cookies } = await import('next/headers')
    const store = await cookies()
    return normalizeAdminTierOverrideMode(store.get(ADMIN_TIER_OVERRIDE_COOKIE)?.value)
  } catch {
    return null
  }
}

async function isAdminProfile(db: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { data, error } = await db
      .from('profiles')
      .select('is_admin, user_type, deleted_at')
      .eq('id', userId)
      .maybeSingle()

    if (error || !data || data.deleted_at) return false
    return data.is_admin === true || data.user_type === 'admin'
  } catch {
    return false
  }
}

export async function resolveEffectiveLoyaltyTier(
  db: SupabaseClient,
  userId: string,
  baseTier: LoyaltyTier
): Promise<{ tier: LoyaltyTier; isAdmin: boolean; mode: AdminTierOverrideMode; isOverridden: boolean }> {
  const isAdmin = await isAdminProfile(db, userId)
  if (!isAdmin) {
    return { tier: baseTier, isAdmin: false, mode: 'auto', isOverridden: false }
  }

  const cookieMode = await readAdminTierOverrideCookie()
  if (cookieMode === 'auto') {
    return { tier: baseTier, isAdmin: true, mode: 'auto', isOverridden: false }
  }

  const effectiveMode: LoyaltyTier = cookieMode ?? 'gold'
  return {
    tier: effectiveMode,
    isAdmin: true,
    mode: effectiveMode,
    isOverridden: effectiveMode !== baseTier,
  }
}

async function computeDeliveredPaidSpend(db: SupabaseClient, userId: string): Promise<number> {
  const { data: rawOrders, error } = await db
    .from('orders')
    .select('id, total, status, payment_status, cancellation_started_at')
    .eq('user_id', userId)

  const orders = (rawOrders || []).filter((o) => o.status !== 'cancelled' && !o.cancellation_started_at)
  if (error || !orders.length) return 0

  const orderIds = orders.map((o) => o.id as string).filter(Boolean)
  const [refundsRes, settlementsRes] = orderIds.length
    ? await Promise.all([
        db.from('order_refunds').select('order_id, amount').in('order_id', orderIds),
        db.from('order_edit_settlements').select('order_id, amount, status, kind').in('order_id', orderIds),
      ])
    : [{ data: [], error: null }, { data: [], error: null }]

  const refundByOrder = new Map<string, number>()
  for (const row of refundsRes.data || []) {
    refundByOrder.set(row.order_id, (refundByOrder.get(row.order_id) || 0) + Number(row.amount || 0))
  }
  for (const row of settlementsRes.data || []) {
    if (row.status === 'complete' && row.kind === 'refund') {
      refundByOrder.set(row.order_id, (refundByOrder.get(row.order_id) || 0) + Number(row.amount || 0))
    }
  }

  return orders.reduce((sum, order) => {
    const refunded = refundByOrder.get(order.id as string) || 0
    return sum + qualifyingOrderSpend({ ...order, refunded_amount: refunded })
  }, 0)
}

export async function readUserLoyaltyTier(db: SupabaseClient, userId: string | null | undefined): Promise<LoyaltyTier | null> {
  if (!userId) return null
  const { data, error } = await db
    .from('loyalty_points')
    .select('tier')
    .eq('user_id', userId)
    .maybeSingle()

  const baseTier = !error && data?.tier
    ? normalizeLoyaltyTier(data.tier)
    : computeLoyaltyTier(await computeDeliveredPaidSpend(db, userId))

  const resolved = await resolveEffectiveLoyaltyTier(db, userId, baseTier)
  return resolved.tier
}

export async function readCurrentSessionUserTier(): Promise<LoyaltyTier | null> {
  try {
    const auth = await createClient()
    const { data: { user } } = await auth.auth.getUser()
    if (!user) return null
    const db = await createAdminClient()
    return await readUserLoyaltyTier(db, user.id)
  } catch {
    return null
  }
}

export async function readUserQualifyingSpend(db: SupabaseClient, userId: string) {
  const spend = await computeDeliveredPaidSpend(db, userId)
  return { totalSpend: Math.round(spend), tier: computeLoyaltyTier(spend) }
}
