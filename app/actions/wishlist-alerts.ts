"use server"

import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { productFlashPricing, type CatalogPricingProduct, type FlashSaleRow } from "@/lib/flash-sale-helper"
import { readCurrentSessionUserTier } from "@/lib/loyalty-tier-server"

/**
 * Checks a customer's wishlist items for active flash-sale or price discounts and
 * adds at most one inbox alert per discounted product per 24 hours.
 */
export async function syncWishlistPriceAlerts(): Promise<{ created: number }> {
    try {
        const auth = await createClient()
        const {
            data: { user },
        } = await auth.auth.getUser()
        if (!user?.id) return { created: 0 }

        const db = await createAdminClient()
        const nowIso = new Date().toISOString()
        const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

        const [wishlistRes, flashRes, recentRes, userTier] = await Promise.all([
            db
                .from("wishlist")
                .select("product:products(id, name, base_price, discount_type, discount_value, brand, category_id, status, product_categories(category_id), product_variants(id, price, stock, discount_type, discount_value))")
                .eq("user_id", user.id),
            db
                .from("flash_sales")
                .select("*")
                .eq("is_active", true)
                .gt("ends_at", nowIso),
            db
                .from("user_notifications")
                .select("link_url")
                .eq("user_id", user.id)
                .eq("type", "promo")
                .gte("created_at", sinceIso),
            readCurrentSessionUserTier(),
        ])

        type WishlistProductRow = CatalogPricingProduct & { status?: string }
        const rows = (wishlistRes.data || []) as unknown as Array<{
            product?: WishlistProductRow | WishlistProductRow[] | null
        }>
        const sales = (flashRes.data || []) as FlashSaleRow[]
        const alreadyAlertedLinks = new Set(
            ((recentRes.data || []) as Array<{ link_url?: string | null }>)
                .map((r) => r.link_url)
                .filter((u): u is string => Boolean(u))
        )

        const toInsert: Array<{
            user_id: string
            title: string
            body: string
            type: "promo"
            link_url: string
            image_url: null
        }> = []

        const nowMs = Date.now()

        for (const entry of rows) {
            const p = Array.isArray(entry.product) ? entry.product[0] : entry.product
            if (!p?.id || p.status !== "active") continue

            const linkUrl = `/products/${p.id}`
            if (alreadyAlertedLinks.has(linkUrl)) continue

            const pricing = productFlashPricing(p, sales, nowMs, userTier)
            if (!pricing.hasDiscount || pricing.discountPercentage < 10) continue

            const isFlash = Boolean(pricing.flashSale)
            toInsert.push({
                user_id: user.id,
                title: isFlash ? `Flash deal live on ${p.name}` : `${pricing.discountPercentage}% off on wishlist favorite`,
                body: `${p.name} is now ₹${Math.round(pricing.salePrice).toLocaleString("en-IN")} (${pricing.discountPercentage}% off).`,
                type: "promo",
                link_url: linkUrl,
                image_url: null,
            })
            alreadyAlertedLinks.add(linkUrl)

            if (toInsert.length >= 3) break
        }

        if (toInsert.length === 0) return { created: 0 }

        const { error } = await db.from("user_notifications").insert(toInsert)
        if (error) return { created: 0 }

        return { created: toInsert.length }
    } catch {
        return { created: 0 }
    }
}
