import { describe, expect, it } from 'vitest'
import { bestCouponForItem, bestCouponOfferForItem, checkPromoEligibility, couponDiscountForSubtotal, type Promo } from './promo-helper'

const promo = (overrides: Partial<Promo> = {}): Promo => ({
  code: 'SAVE10',
  description: '10% off',
  discount_type: 'percentage',
  discount_value: 10,
  min_order_amount: 0,
  apply_to: 'all',
  ...overrides,
})

describe('couponDiscountForSubtotal', () => {
  it('caps percentage coupons at the max discount', () => {
    expect(couponDiscountForSubtotal(promo({ discount_value: 10, max_discount_amount: 60 }), 1000)).toBe(60)
    expect(couponDiscountForSubtotal(promo({ discount_value: 10 }), 1000)).toBe(100)
  })

  it('caps fixed coupons at the subtotal and max discount', () => {
    expect(couponDiscountForSubtotal(promo({ discount_type: 'fixed', discount_value: 500 }), 300)).toBe(300)
    expect(couponDiscountForSubtotal(promo({ discount_type: 'fixed', discount_value: 500, max_discount_amount: 200 }), 1000)).toBe(200)
  })

  it('keeps checkout rounding', () => {
    expect(couponDiscountForSubtotal(promo({ discount_value: 12.5 }), 199)).toBe(25)
    expect(couponDiscountForSubtotal(promo({ discount_type: 'fixed', discount_value: 12.345 }), 100)).toBe(12.35)
  })
})

describe('checkPromoEligibility', () => {
  it('matches category coupons through a secondary category', () => {
    const result = checkPromoEligibility(
      promo({ apply_to: 'specific_categories', promo_code_categories: [{ category_id: 'c2' }] }),
      [{ productId: 'p1', categoryId: 'c1', categoryIds: ['c1', 'c2'], price: 100, quantity: 1 }]
    )
    expect(result.isEligible).toBe(true)
    expect(result.eligibleSubtotal).toBe(100)
  })
})

describe('bestCouponForItem', () => {
  const product = { id: 'p1', categoryIds: ['c1'] }

  it('picks the highest saving coupon that targets the item', () => {
    const result = bestCouponForItem([
      promo({ code: 'TEN', discount_value: 10 }),
      promo({ code: 'TWENTY', discount_value: 20 }),
      promo({ code: 'OTHER', apply_to: 'specific_products', promo_code_products: [{ product_id: 'p2' }] }),
    ], product, 1000)
    expect(result?.promo.code).toBe('TWENTY')
    expect(result?.discount).toBe(200)
    expect(result?.price).toBe(800)
  })

  it('ignores coupons whose minimum is above the selected shade price', () => {
    expect(bestCouponForItem([promo({ min_order_amount: 1200 })], product, 1000)).toBeNull()
  })

  it('respects max discount and already-used coupons', () => {
    const result = bestCouponForItem([
      promo({ code: 'CAPPED', discount_value: 50, max_discount_amount: 120 }),
      promo({ code: 'USED', discount_value: 60, is_eligible: false } as Partial<Promo>),
    ], product, 1000)
    expect(result?.promo.code).toBe('CAPPED')
    expect(result?.discount).toBe(120)
    expect(result?.price).toBe(880)
  })

  it('matches category-targeted coupons', () => {
    const result = bestCouponForItem([
      promo({ apply_to: 'specific_categories', promo_code_categories: [{ category_id: 'c1' }] }),
    ], product, 500)
    expect(result?.price).toBe(450)
  })
})

describe('bestCouponOfferForItem', () => {
  const product = { id: 'p1', categoryIds: ['c1'] }

  it('returns the best coupon still below its minimum', () => {
    const result = bestCouponOfferForItem([
      promo({ code: 'TEN', discount_value: 10 }),
      promo({ code: 'FIVE_HUNDRED', discount_type: 'fixed', discount_value: 500, min_order_amount: 5000 }),
    ], product, 1000)
    expect(result?.promo.code).toBe('FIVE_HUNDRED')
    expect(result?.price).toBe(500)
    expect(result?.shortfall).toBe(4000)
  })

  it('ignores coupons whose minimum is already met', () => {
    expect(bestCouponOfferForItem([promo({ min_order_amount: 1000 })], product, 1000)).toBeNull()
  })

  it('ignores non-targeted and already-used coupons', () => {
    expect(bestCouponOfferForItem([
      promo({ min_order_amount: 5000, apply_to: 'specific_products', promo_code_products: [{ product_id: 'p2' }] }),
    ], product, 1000)).toBeNull()
    expect(bestCouponOfferForItem([
      promo({ min_order_amount: 5000, is_eligible: false } as Partial<Promo>),
    ], product, 1000)).toBeNull()
  })
})
