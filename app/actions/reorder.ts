"use server"

import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import type { FlashSaleRow } from "@/lib/flash-sale-helper"
import { readCurrentSessionUserTier } from "@/lib/loyalty-tier-server"
import {
    buildLiveCartItemPayload,
    type LiveCartItemPayload,
    type LiveCartSourceProduct,
    type LiveCartSourceVariant,
} from "@/lib/live-cart-item"

export type ReorderCartPayload = LiveCartItemPayload

export interface LatestReorderSummary {
    orderId: string
    code: string
    itemCount: number
    previewName: string
    createdAt: string
}

export async function getLatestReorderSummary(): Promise<LatestReorderSummary | null> {
    const auth = await createClient()
    const {
        data: { user },
    } = await auth.auth.getUser()

    if (!user) return null

    const db = await createAdminClient()
    const { data: orders } = await db
        .from("orders")
        .select(
            "id, created_at, status, order_items(product_id, product_variant_id, product_name, quantity, is_gift)"
        )
        .eq("user_id", user.id)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false })
        .limit(5)

    if (!orders || orders.length === 0) return null

    const productIds = new Set<string>()
    for (const order of orders) {
        const lines = (order.order_items || []) as Array<{
            product_id: string | null
            is_gift?: boolean | null
        }>
        for (const line of lines) {
            if (!line.is_gift && line.product_id) productIds.add(line.product_id)
        }
    }

    if (productIds.size === 0) return null

    const { data: products } = await db
        .from("products")
        .select("id, name, status, product_variants(id, stock)")
        .in("id", Array.from(productIds))
        .eq("status", "active")

    const activeProducts = new Map((products || []).map((p) => [p.id, p]))

    for (const order of orders) {
        const lines = ((order.order_items || []) as Array<{
            product_id: string | null
            product_variant_id: string | null
            product_name: string | null
            is_gift?: boolean | null
        }>).filter((i) => !i.is_gift && i.product_id)

        const availableNames: string[] = []
        for (const line of lines) {
            const prod = activeProducts.get(line.product_id!)
            if (!prod) continue
            const variants = Array.isArray(prod.product_variants) ? prod.product_variants : []
            const hasStock =
                (line.product_variant_id &&
                    variants.some((v) => v.id === line.product_variant_id && Number(v.stock ?? 0) > 0)) ||
                variants.some((v) => Number(v.stock ?? 0) > 0)
            if (hasStock) {
                availableNames.push(prod.name || line.product_name || "Item")
            }
        }

        if (availableNames.length > 0) {
            return {
                orderId: order.id,
                code: `MUS-${String(order.id).toUpperCase()}`,
                itemCount: availableNames.length,
                previewName: availableNames[0],
                createdAt: order.created_at,
            }
        }
    }

    return null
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
        const prod = productMap.get(line.product_id!) as LiveCartSourceProduct & {
            product_variants?: LiveCartSourceVariant[] | null
        } | undefined
        if (!prod) {
            skippedNames.push(line.product_name || "Unavailable item")
            continue
        }

        const variants = Array.isArray(prod.product_variants) ? prod.product_variants : []
        const matchedVariant =
            (line.product_variant_id && variants.find((v) => v.id === line.product_variant_id)) ||
            variants.find((v) => Number(v.stock ?? 0) > 0)

        const payload = matchedVariant
            ? buildLiveCartItemPayload(
                  prod,
                  matchedVariant,
                  Number(line.quantity || 1),
                  sales,
                  flashNow,
                  userTier,
                  line.variant_title || "Standard"
              )
            : null

        if (!payload) {
            skippedNames.push(prod.name)
            continue
        }

        ready.push(payload)
    }

    return { ok: true, items: ready, skippedNames }
}
