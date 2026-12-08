import type { SupabaseClient } from "@supabase/supabase-js"
import type { OrderPromoMeta } from "./order-promo-label"

export async function fetchOrderPromoMeta(
  db: SupabaseClient,
  promoCode: string | null | undefined
): Promise<OrderPromoMeta | null> {
  const clean = String(promoCode || "").trim().toUpperCase()
  if (!clean) return null

  const [promoRes, voucherRes] = await Promise.all([
    db
      .from("promo_codes")
      .select("code, description, welcome_source, discount_type, discount_value")
      .eq("code", clean)
      .maybeSingle(),
    db
      .from("welcome_vouchers")
      .select("code, source")
      .eq("code", clean)
      .maybeSingle(),
  ])

  if (!promoRes.data && !voucherRes.data) return null

  return {
    code: promoRes.data?.code || voucherRes.data?.code || clean,
    description: promoRes.data?.description ?? null,
    welcome_source: promoRes.data?.welcome_source || voucherRes.data?.source || null,
    discount_type: promoRes.data?.discount_type ?? null,
    discount_value: promoRes.data?.discount_value ?? null,
  }
}
