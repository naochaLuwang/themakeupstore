import type { SupabaseClient } from '@supabase/supabase-js'

export type BroadcastSegmentId = 'vip_tier' | 'active_carts' | 'unclaimed_welcome' | 'recent_buyers'

export const BROADCAST_SEGMENTS: ReadonlyArray<{
  id: BroadcastSegmentId
  label: string
  description: string
}> = [
  { id: 'vip_tier', label: 'Gold & Platinum VIPs', description: 'Top loyalty tier members' },
  { id: 'active_carts', label: 'Active Cart Shoppers', description: 'Users with items currently in bag' },
  { id: 'unclaimed_welcome', label: 'Unclaimed Welcome ₹200', description: 'Holders of unused ₹200 codes' },
  { id: 'recent_buyers', label: 'Last 30 Days Buyers', description: 'Ordered in the past 30 days' },
]

export function isBroadcastSegmentId(value: unknown): value is BroadcastSegmentId {
  return value === 'vip_tier' || value === 'active_carts' || value === 'unclaimed_welcome' || value === 'recent_buyers'
}

export async function resolveBroadcastSegmentUserIds(
  db: SupabaseClient,
  segment: BroadcastSegmentId,
): Promise<string[]> {
  if (segment === 'vip_tier') {
    const { data } = await db
      .from('loyalty_points')
      .select('user_id')
      .in('tier', ['gold', 'platinum'])
    return [...new Set((data || []).map((r: { user_id: string | null }) => r.user_id).filter(Boolean) as string[])]
  }

  if (segment === 'active_carts') {
    const { data } = await db
      .from('carts')
      .select('user_id, cart_items!inner(id)')
      .not('user_id', 'is', null)
    return [...new Set((data || []).map((r: { user_id: string | null }) => r.user_id).filter(Boolean) as string[])]
  }

  if (segment === 'unclaimed_welcome') {
    const { data } = await db
      .from('welcome_vouchers')
      .select('user_id, promo_codes!inner(used_count, is_active, expires_at)')
    const now = Date.now()
    const valid = (data || []).filter((row: { user_id: string | null; promo_codes?: unknown }) => {
      const p = (Array.isArray(row.promo_codes) ? row.promo_codes[0] : row.promo_codes) as {
        used_count?: number
        is_active?: boolean
        expires_at?: string | null
      } | undefined
      if (!p || !p.is_active || Number(p.used_count || 0) >= 1) return false
      if (p.expires_at && Date.parse(p.expires_at) <= now) return false
      return Boolean(row.user_id)
    })
    return [...new Set(valid.map((r: { user_id: string }) => r.user_id))]
  }

  // recent_buyers
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const { data } = await db
    .from('orders')
    .select('user_id')
    .gte('created_at', since)
    .neq('status', 'cancelled')
    .not('user_id', 'is', null)
  return [...new Set((data || []).map((r: { user_id: string | null }) => r.user_id).filter(Boolean) as string[])]
}

export interface BroadcastHistorySummary {
  title: string
  body: string
  linkUrl: string | null
  imageUrl: string | null
  createdAt: string
  recipients: number
  readCount: number
}

export function summarizeBroadcastHistory(
  rows: Array<{
    title: string
    body: string
    link_url: string | null
    image_url: string | null
    is_read: boolean
    created_at: string
  }>,
  limit = 10,
): BroadcastHistorySummary[] {
  const groups = new Map<string, BroadcastHistorySummary>()
  for (const row of rows) {
    const minuteBucket = String(row.created_at || '').slice(0, 16)
    const key = `${row.title}::${row.body}::${minuteBucket}`
    const existing = groups.get(key)
    if (existing) {
      existing.recipients += 1
      if (row.is_read) existing.readCount += 1
    } else {
      groups.set(key, {
        title: row.title,
        body: row.body,
        linkUrl: row.link_url,
        imageUrl: row.image_url,
        createdAt: row.created_at,
        recipients: 1,
        readCount: row.is_read ? 1 : 0,
      })
    }
  }
  return [...groups.values()].slice(0, limit)
}
