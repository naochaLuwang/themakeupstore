export interface OrderPromoMeta {
  code?: string | null
  description?: string | null
  welcome_source?: string | null
  discount_type?: string | null
  discount_value?: number | null
}

export interface OrderPromoDisplay {
  kind: "app_welcome" | "referral_welcome" | "promo"
  title: string
  badge: string | null
  code: string
  description: string | null
}

export function classifyOrderPromo(
  promoCode?: string | null,
  promoMeta?: OrderPromoMeta | null
): OrderPromoDisplay | null {
  const code = String(promoCode || promoMeta?.code || "").trim().toUpperCase()
  if (!code) return null

  const source = promoMeta?.welcome_source || null
  if (source === "app_signup") {
    return {
      kind: "app_welcome",
      title: "App Welcome Offer",
      badge: "App Only",
      code,
      description: promoMeta?.description?.trim() || null,
    }
  }

  if (source === "referral") {
    return {
      kind: "referral_welcome",
      title: "Referral Welcome Offer",
      badge: "Invite & Earn",
      code,
      description: promoMeta?.description?.trim() || null,
    }
  }

  return {
    kind: "promo",
    title: "Promo Coupon",
    badge: null,
    code,
    description: promoMeta?.description?.trim() || null,
  }
}

export function resolveOrderBxgyLabel(offerSnapshot: unknown): string {
  if (offerSnapshot && typeof offerSnapshot === "object") {
    const snap = offerSnapshot as {
      campaigns?: Array<{ kind?: string; name?: string }>
      discounts?: Array<{ rule_name?: string }>
    }
    const campaignName = snap.campaigns?.find((c) => c.kind === "bxgy" && c.name)?.name
    if (campaignName) return campaignName
    const ruleName = snap.discounts?.find((d) => d.rule_name)?.rule_name
    if (ruleName) return ruleName
  }
  return "Automatic Offer (BXGY)"
}
