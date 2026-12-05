export type LoyaltyTier = 'bronze' | 'silver' | 'gold'

export interface LoyaltyTierDefinition {
  id: LoyaltyTier
  label: string
  shortLabel: string
  minSpend: number
  range: string
  rank: number
  benefits: readonly string[]
}

export const LOYALTY_TIERS: readonly LoyaltyTierDefinition[] = [
  {
    id: 'bronze',
    label: 'M Insider',
    shortLabel: 'Insider',
    minSpend: 0,
    range: '₹0 – ₹9,999',
    rank: 0,
    benefits: [
      'Earn 1 M Coin per ₹100 spent (credited upon delivery)',
      'Redeem M Coins at checkout — 1 coin = ₹1 off',
      'Standard access to flash sales & storefront offers',
    ],
  },
  {
    id: 'silver',
    label: 'M Pro',
    shortLabel: 'Pro',
    minSpend: 10000,
    range: '₹10,000 – ₹24,999',
    rank: 1,
    benefits: [
      'All M Insider coin earning & redemption perks',
      'Priority early access on select flash sale campaigns',
    ],
  },
  {
    id: 'gold',
    label: 'M Privé',
    shortLabel: 'Privé',
    minSpend: 25000,
    range: '₹25,000+',
    rank: 2,
    benefits: [
      'All M Pro perks included',
      'First early access to flash sales before M Pro & public launch',
    ],
  },
] as const

export const TIER_THRESHOLDS = [
  { tier: 'gold' as const, label: 'M Privé', minSpend: 25000 },
  { tier: 'silver' as const, label: 'M Pro', minSpend: 10000 },
  { tier: 'bronze' as const, label: 'M Insider', minSpend: 0 },
] as const

export function normalizeLoyaltyTier(tier?: string | null): LoyaltyTier {
  const normalized = (tier || '').trim().toLowerCase()
  if (normalized === 'gold' || normalized === 'silver' || normalized === 'bronze') return normalized
  return 'bronze'
}

export function loyaltyTierInfo(tier?: string | null): LoyaltyTierDefinition {
  const key = normalizeLoyaltyTier(tier)
  return LOYALTY_TIERS.find((t) => t.id === key) || LOYALTY_TIERS[0]
}

export function loyaltyTierLabel(tier?: string | null): string {
  return loyaltyTierInfo(tier).label
}

export function loyaltyTierRank(tier?: string | null): number {
  return loyaltyTierInfo(tier).rank
}

export function computeLoyaltyTier(totalSpend: number): LoyaltyTier {
  const spend = Number.isFinite(Number(totalSpend)) ? Math.max(0, Number(totalSpend)) : 0
  for (const t of TIER_THRESHOLDS) {
    if (spend >= t.minSpend) return t.tier
  }
  return 'bronze'
}

export function nextLoyaltyTier(tier?: string | null) {
  const current = normalizeLoyaltyTier(tier)
  const idx = TIER_THRESHOLDS.findIndex((t) => t.tier === current)
  return idx > 0 ? TIER_THRESHOLDS[idx - 1] : null
}

export interface QualifyingOrderRow {
  total?: number | string | null
  status?: string | null
  payment_status?: string | null
  cancellation_started_at?: string | null
  refunded_amount?: number | string | null
}

export function isQualifyingTierOrder(order: QualifyingOrderRow): boolean {
  const status = (order.status || '').toLowerCase()
  const paymentStatus = (order.payment_status || '').toLowerCase()
  if (status === 'cancelled' || order.cancellation_started_at) return false
  if (paymentStatus === 'refunded') return false
  return status === 'delivered' || status === 'picked_up' || paymentStatus === 'paid' || paymentStatus === 'partially_refunded'
}

export function qualifyingOrderSpend(order: QualifyingOrderRow): number {
  if (!isQualifyingTierOrder(order)) return 0
  const total = Number(order.total || 0)
  const refunded = Number(order.refunded_amount || 0)
  if (!Number.isFinite(total)) return 0
  return Math.max(0, total - (Number.isFinite(refunded) ? Math.max(0, refunded) : 0))
}
