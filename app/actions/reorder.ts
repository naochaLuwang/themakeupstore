"use server"

import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { variantFlashPricing, type FlashSaleRow } from "@/lib/flash-sale-helper"
import { readCurrentSessionUserTier } from "@/lib/loyalty-tier-server"

export interface ReorderCartPayload {
    id: string
    productId: string
    variantId: string
    name: string
    variantTitle: string
    price: number
    regularPrice: number
    mrp: number
    originalPrice: number
    image: string
    quantity: number
    stock: number
    brand: string
    categoryId: string
    categoryIds: string[]
}

export async function getReorderCartItems(orderId: string): Promise<
    | { ok: true; items: ReorderCartPayload[]; skippedNames: string[] }
    | { ok: false; error: string }
> {
    if (!orderId) return { ok: false, error: "Invalid order" }
    const auth = await createClient()
    const {
        data: { user },
    } = await auth.auth.getUser()

    if (!user) return { ok: false, error: "Please sign in to reorder" }

    const db = await createAdminClient()
    const { data: order } = await db
        .from("orders")
        .select("id, user_id, order_items(product_id, product_variant_id, product_name, variant_title, quantity, is_gift)")
        .eq("id", orderId)
        .eq("user_id", user.id)
        .maybeSingle()

    if (!order) return { ok: false, error: "Order not found" }

    const rawItems = ((order.order_items || []) as Array<{
        product_id: string | null
        product_variant_id: string | null
        product_name: string | null
        variant_title: string | null
        quantity: number | null
        is_gift?: boolean | null
    }>).filter((i) => !i.is_gift && i.product_id)

    if (rawItems.length === 0) {
        return { ok: false, error: "No reorderable products in this order" }
    }

    const productIds = [...new Set(rawItems.map((i) => i.product_id!))]
    const now = new Date().toISOString()

    const [{ data: products }, { data: flashSales }, userTier] = await Promise.all([
        db
            .from("products")
            .select(
                "id, name, base_price, thumbnail_url, brand, category_id, status, discount_type, discount_value, product_categories(category_id), product_variants(id, title, price, stock, image_url, discount_type, discount_value)"
            )
            .in("id", productIds)
            .eq("status", "active"),
        db.from("flash_sales").select("*").eq("is_active", true).gt("ends_at", now),
        readCurrentSessionUserTier(),
    ])

    const productMap = new Map((products || []).map((p) => [p.id, p]))
    const sales = (flashSales || []) as FlashSaleRow[]
    const flashNow = Date.now()

    const ready: ReorderCartPayload[] = []
    const skippedNames: string[] = []

    for (const line of rawItems) {
        const prod = productMap.get(line.product_id!)
        if (!prod) {
            skippedNames.push(line.product_name || "Unavailable item")
            continue
        }

        const variants = Array.isArray(prod.product_variants) ? prod.product_variants : []
        const matchedVariant =
            (line.product_variant_id && variants.find((v) => v.id === line.product_variant_id)) ||
            variants.find((v) => Number(v.stock ?? 0) > 0)

        if (!matchedVariant || Number(matchedVariant.stock ?? 0) <= 0) {
            skippedNames.push(prod.name)
            continue
        }

        const vp = variantFlashPricing(matchedVariant, prod, sales, flashNow, userTier)
        const catIds = [
            ...(prod.category_id ? [prod.category_id] : []),
            ...((prod.product_categories || []) as Array<{ category_id: string }>)
                .map((pc) => pc.category_id)
                .filter(Boolean),
        ]

        const desiredQty = Math.max(1, Number(line.quantity || 1))
        const availableQty = Math.min(desiredQty, Number(matchedVariant.stock))

        ready.push({
            id: matchedVariant.id,
            productId: prod.id,
            variantId: matchedVariant.id,
            name: prod.name,
            variantTitle: matchedVariant.title || line.variant_title || "Standard",
            price: vp.salePrice,
            regularPrice: vp.regularPrice,
            mrp: vp.mrp,
            originalPrice: vp.mrp,
            image: matchedVariant.image_url || prod.thumbnail_url || "/placeholder.png",
            quantity: availableQty,
            stock: Number(matchedVariant.stock),
            brand: prod.brand || "",
            categoryId: prod.category_id || "",
            categoryIds: catIds,
        })
    }

    return { ok: true, items: ready, skippedNames }
}
