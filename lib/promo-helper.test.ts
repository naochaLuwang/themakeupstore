import { describe, expect, it } from "vitest"
import { recommendBagPromos, type CartItem } from "./promo-helper"

const bag: CartItem[] = [
  { productId: "p1", categoryId: "c1", categoryIds: ["c1"], price: 600, quantity: 1 },
]

describe("recommendBagPromos", () => {
  it("picks the highest-saving eligible coupon while ignoring app-only promos on web", () => {
    const result = recommendBagPromos(
      [
        {
          code: "APP200",
          apply_to: "all",
          discount_type: "fixed",
          discount_value: 200,
          min_order_amount: 500,
          is_active: true,
          welcome_source: "app_signup",
        },
        {
          code: "SAVE100",
          apply_to: "all",
          discount_type: "fixed",
          discount_value: 100,
          min_order_amount: 500,
          is_active: true,
        },
        {
          code: "SAVE25",
          apply_to: "all",
          discount_type: "percentage",
          discount_value: 25,
          min_order_amount: 500,
          is_active: true,
        },
      ],
      bag,
      { isNativeApp: false }
    )

    expect(result.bestEligible?.promo.code).toBe("SAVE25")
    expect(result.bestEligible?.discount).toBe(150)
  })

  it("finds the closest locked coupon with shortfall when no coupon is eligible yet", () => {
    const result = recommendBagPromos(
      [
        {
          code: "GLOW999",
          apply_to: "all",
          discount_type: "fixed",
          discount_value: 200,
          min_order_amount: 999,
          is_active: true,
        },
        {
          code: "LUXE2000",
          apply_to: "all",
          discount_type: "fixed",
          discount_value: 400,
          min_order_amount: 2000,
          is_active: true,
        },
      ],
      bag,
      { isNativeApp: true }
    )

    expect(result.bestEligible).toBeNull()
    expect(result.closestLocked?.promo.code).toBe("GLOW999")
    expect(result.closestLocked?.amountNeeded).toBe(399)
    expect(result.closestLocked?.potentialDiscount).toBe(200)
  })
})
