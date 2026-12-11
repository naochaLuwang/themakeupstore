import type { SupabaseClient } from "@supabase/supabase-js"
import { findOfferOverlaps, type OfferWindowCampaign, type OfferOverlapWarning } from "./admin-offer-overlaps"
import { flashTargets, type FlashSaleRow } from "./flash-sale-helper"

export async function loadAdminOfferOverlaps(supabase: SupabaseClient): Promise<OfferOverlapWarning[]> {
    const nowIso = new Date().toISOString()

    const [promosRes, flashRes, bxgyRes] = await Promise.all([
        supabase
            .from("promo_codes")
            .select("id, code, apply_to, starts_at, expires_at")
            .eq("is_active", true)
            .is("assigned_user_id", null)
            .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
            .limit(100),
        supabase
            .from("flash_sales")
            .select("*")
            .eq("lifecycle", "published")
            .gt("ends_at", nowIso)
            .limit(100),
        supabase
            .from("buy_x_get_y")
            .select("id, name, buy_type, pricing_mode, starts_at, expires_at")
            .eq("is_active", true)
            .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
            .limit(100),
    ])

    const campaigns: OfferWindowCampaign[] = []

    for (const promo of promosRes.data || []) {
        campaigns.push({
            kind: "promo",
            id: promo.id,
            title: String(promo.code || "Promo"),
            scope: promo.apply_to === "all" ? "all" : "scoped",
            scopeLabel: promo.apply_to === "all" ? "Storewide" : "Targeted",
            startsAt: promo.starts_at ?? null,
            endsAt: promo.expires_at ?? null,
            href: `/admin/promos/edit/${promo.id}`,
        })
    }

    for (const sale of (flashRes.data || []) as (FlashSaleRow & { id: string })[]) {
        const targets = flashTargets(sale)
        const scopeKeys = [
            ...targets.brands.map((b) => `brand:${b.toLowerCase()}`),
            ...targets.category_ids.map((cid) => `category:${cid}`),
            ...targets.product_ids.map((pid) => `product:${pid}`),
            ...targets.variant_ids.map((v) => `product:${v.product_id}`),
        ]
        campaigns.push({
            kind: "flash",
            id: sale.id,
            title: sale.name || sale.label || "Flash sale",
            scope: sale.scope === "all" ? "all" : "scoped",
            scopeLabel: sale.scope === "all" ? "Whole store" : sale.scope || "Targeted",
            scopeKeys: scopeKeys.length ? scopeKeys : undefined,
            startsAt: sale.starts_at,
            endsAt: sale.ends_at,
            href: `/admin/flash-sales/edit/${sale.id}`,
        })
    }

    for (const rule of bxgyRes.data || []) {
        campaigns.push({
            kind: "bxgy",
            id: rule.id,
            title: String(rule.name || "BXGY Rule"),
            scope: rule.buy_type === "all" ? "all" : "scoped",
            scopeLabel: rule.buy_type === "all" ? "Storewide" : String(rule.buy_type || "Targeted").replace(/_/g, " "),
            startsAt: rule.starts_at ?? null,
            endsAt: rule.expires_at ?? null,
            href: `/admin/bxgy/edit/${rule.id}`,
            combinesWithDiscounts: rule.pricing_mode !== "replace_discounts",
        })
    }

    return findOfferOverlaps(campaigns)
}
