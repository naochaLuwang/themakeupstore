"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"

export interface WatchedStockAlert {
    id: string
    productId: string
    variantId: string
    productName: string
    productSlug: string
    brand: string
    categoryId: string | null
    categoryIds: string[]
    variantTitle: string
    hexCode: string | null
    price: number
    stock: number
    imageUrl: string | null
    isNotified: boolean
    createdAt: string
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getMyStockAlerts(): Promise<WatchedStockAlert[]> {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user?.email) return []

    const admin = await createAdminClient()
    const { data, error } = await admin
        .from("back_in_stock_notifications")
        .select(
            `
            id,
            is_notified,
            created_at,
            product_id,
            product_variant_id,
            products!inner(id, name, slug, brand, category_id, thumbnail_url, status, product_categories(category_id)),
            product_variants!inner(id, title, hex_code, price, stock, image_url)
        `
        )
        .ilike("email", user.email)
        .order("created_at", { ascending: false })
        .limit(40)

    if (error || !data) return []

    const seenVariants = new Set<string>()
    const alerts: WatchedStockAlert[] = []

    for (const row of data as Array<{
        id: string
        is_notified: boolean | null
        created_at: string
        product_id: string
        product_variant_id: string
        products:
            | {
                  id: string
                  name: string
                  slug: string | null
                  brand: string | null
                  category_id: string | null
                  thumbnail_url: string | null
                  status: string
                  product_categories?: { category_id: string }[]
              }
            | {
                  id: string
                  name: string
                  slug: string | null
                  brand: string | null
                  category_id: string | null
                  thumbnail_url: string | null
                  status: string
                  product_categories?: { category_id: string }[]
              }[]
        product_variants:
            | {
                  id: string
                  title: string | null
                  hex_code: string | null
                  price: number | null
                  stock: number | null
                  image_url: string | null
              }
            | {
                  id: string
                  title: string | null
                  hex_code: string | null
                  price: number | null
                  stock: number | null
                  image_url: string | null
              }[]
    }>) {
        const product = Array.isArray(row.products) ? row.products[0] : row.products
        const variant = Array.isArray(row.product_variants) ? row.product_variants[0] : row.product_variants
        if (!product || !variant || product.status !== "active") continue
        if (seenVariants.has(variant.id)) continue
        seenVariants.add(variant.id)

        alerts.push({
            id: row.id,
            productId: product.id,
            variantId: variant.id,
            productName: product.name,
            productSlug: product.slug || product.id,
            brand: product.brand || "",
            categoryId: product.category_id ?? null,
            categoryIds: [...new Set([product.category_id, ...(product.product_categories || []).map((pc) => pc.category_id)].filter(Boolean))] as string[],
            variantTitle: variant.title || "Default",
            hexCode: variant.hex_code ?? null,
            price: Number(variant.price ?? 0),
            stock: Number(variant.stock ?? 0),
            imageUrl: variant.image_url || product.thumbnail_url || null,
            isNotified: Boolean(row.is_notified),
            createdAt: row.created_at,
        })
    }

    return alerts
}

export async function removeMyStockAlert(alertId: string): Promise<{ ok: boolean; error?: string }> {
    if (!UUID_REGEX.test(alertId)) {
        return { ok: false, error: "Invalid alert identifier" }
    }

    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user?.email) {
        return { ok: false, error: "Please sign in again" }
    }

    const admin = await createAdminClient()
    const { error } = await admin
        .from("back_in_stock_notifications")
        .delete()
        .eq("id", alertId)
        .ilike("email", user.email)

    if (error) {
        return { ok: false, error: "Unable to remove restock alert" }
    }

    revalidatePath("/profile/notifications")
    return { ok: true }
}
