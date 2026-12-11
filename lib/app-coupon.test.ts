import { expect, it } from "vitest"
import { isPersonalWelcomePromo } from "./app-coupon"

it("keeps wheel coupons out of personal Welcome Gift banners", () => {
  expect(isPersonalWelcomePromo({ assigned_user_id: "customer", welcome_source: "wheel" })).toBe(false)
  expect(isPersonalWelcomePromo({ assigned_user_id: "customer", welcome_source: "app_signup" })).toBe(true)
  expect(isPersonalWelcomePromo({ assigned_user_id: "customer", welcome_source: "referral" })).toBe(true)
  expect(isPersonalWelcomePromo({ assigned_user_id: "customer" })).toBe(true)
  expect(isPersonalWelcomePromo({ assigned_user_id: null, welcome_source: "wheel" })).toBe(false)
  expect(isPersonalWelcomePromo(null)).toBe(false)
})
