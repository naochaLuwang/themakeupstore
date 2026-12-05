// @vitest-environment node
import { expect, it } from 'vitest'
import {
  LOYALTY_TIERS,
  computeLoyaltyTier,
  isQualifyingTierOrder,
  loyaltyTierInfo,
  loyaltyTierLabel,
  nextLoyaltyTier,
  normalizeLoyaltyTier,
  qualifyingOrderSpend,
} from './loyalty-tiers'

it('maps internal tier keys to M Insider / M Pro / M Privé labels and thresholds', () => {
  expect(loyaltyTierLabel('bronze')).toBe('M Insider')
  expect(loyaltyTierLabel('silver')).toBe('M Pro')
  expect(loyaltyTierLabel('gold')).toBe('M Privé')
  expect(normalizeLoyaltyTier('UNKNOWN')).toBe('bronze')

  expect(computeLoyaltyTier(0)).toBe('bronze')
  expect(computeLoyaltyTier(9999)).toBe('bronze')
  expect(computeLoyaltyTier(10000)).toBe('silver')
  expect(computeLoyaltyTier(24999)).toBe('silver')
  expect(computeLoyaltyTier(25000)).toBe('gold')

  expect(nextLoyaltyTier('bronze')).toMatchObject({ tier: 'silver', label: 'M Pro', minSpend: 10000 })
  expect(nextLoyaltyTier('silver')).toMatchObject({ tier: 'gold', label: 'M Privé', minSpend: 25000 })
  expect(nextLoyaltyTier('gold')).toBeNull()

  expect(LOYALTY_TIERS.map((t) => t.id)).toEqual(['bronze', 'silver', 'gold'])
  for (const tier of LOYALTY_TIERS) {
    expect(tier.benefits.length).toBeGreaterThan(0)
  }
  expect(loyaltyTierInfo('gold').benefits.some((b) => b.toLowerCase().includes('early access'))).toBe(true)
})

it('counts only delivered, picked-up, or paid non-cancelled orders net of refunds', () => {
  expect(isQualifyingTierOrder({ status: 'pending', payment_status: 'unpaid', total: 30000 })).toBe(false)
  expect(isQualifyingTierOrder({ status: 'cancelled', payment_status: 'paid', total: 30000 })).toBe(false)
  expect(isQualifyingTierOrder({ status: 'confirmed', payment_status: 'paid', cancellation_started_at: '2026-12-01T00:00:00Z', total: 30000 })).toBe(false)
  expect(isQualifyingTierOrder({ status: 'delivered', payment_status: 'refunded', total: 30000 })).toBe(false)

  expect(qualifyingOrderSpend({ status: 'pending', payment_status: 'paid', total: 12000 })).toBe(12000)
  expect(qualifyingOrderSpend({ status: 'delivered', payment_status: 'unpaid', total: 8000 })).toBe(8000)
  expect(qualifyingOrderSpend({ status: 'picked_up', payment_status: 'unpaid', total: 5000 })).toBe(5000)
  expect(qualifyingOrderSpend({ status: 'confirmed', payment_status: 'partially_refunded', total: 10000, refunded_amount: 3500 })).toBe(6500)
  expect(qualifyingOrderSpend({ status: 'pending', payment_status: 'unpaid', total: 30000 })).toBe(0)
})
