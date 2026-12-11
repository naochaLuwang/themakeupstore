export const APP_ONLY_COUPON_MESSAGE =
  "This welcome coupon can only be redeemed in The Makeup Store mobile app."

export function isAppOnlyWelcomePromo(
  promo?: { welcome_source?: string | null } | null
): boolean {
  return promo?.welcome_source === "app_signup"
}

export function isPersonalWelcomePromo(
  promo?: { assigned_user_id?: string | null; welcome_source?: string | null } | null
): boolean {
  return Boolean(promo?.assigned_user_id) && promo?.welcome_source !== "wheel"
}
