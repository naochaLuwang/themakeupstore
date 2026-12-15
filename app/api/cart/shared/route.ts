import { NextResponse } from "next/server"
import { getTrustedClientIp, rateLimitDistributed, tooManyRequestsResponse } from "@/lib/rate-limit"
import { createAdminClient } from "@/utils/supabase/admin"

const sharedCartLimiter = rateLimitDistributed("cart-shared", { windowMs: 60_000, max: 30 })
import { parseSharedBagParam } from "@/lib/shared-bag"
import {
  buildLiveCartItemPayload,
  extractProductCategoryIds,
  type LiveCartItemPayload,
  type LiveCartSourceProduct,
  type LiveCartSourceVariant,
} from "@/lib/live-cart-item"
import { isVisibleCatalogCategory } from "@/lib/storefront-catalog"
import { readStoreCategories } from "@/lib/storefront-catalog-server"
import { readCurrentSessionUserTier } from "@/lib/loyalty-tier-server"
import type { FlashSaleRow } from "@/lib/flash-sale-helper"

export async function GET(request: Request) {
  const limit = await sharedCartLimiter.check(getTrustedClientIp(request))
  if (!limit.success) {
    return tooManyRequestsResponse(limit.retryAfterSeconds)
  }

  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" }
  const url = new URL(request.url)
  const entries = parseSharedBagParam(url.searchParams.get("bag"))

  if (entries.length === 0) {
    return NextResponse.json(
      { ok: true, items: [], skippedCount: 0 },
      { status: 200, headers }
    )
  }

  try {
    const db = await createAdminClient()
    const variantIds = entries.map((e) => e.variantId)
    const nowIso = new Date().toISOString()

    const [{ data: variants }, { data: flashSales }, categories, userTier] = await Promise.all([
      db
        .from("product_variants")
        .select(
          "id, title, price, stock, image_url, discount_type, discount_value, products!inner(id, name, base_price, thumbnail_url, brand, category_id, status, discount_type, discount_value, product_categories(category_id))"
        )
        .in("id", variantIds)
        .eq("products.status", "active"),
      db.from("flash_sales").select("*").eq("is_active", true).gt("ends_at", nowIso),
      readStoreCategories(),
      readCurrentSessionUserTier(),
    ])

    const categoryById = new Map(categories.map((c) => [c.id, c]))
    const variantMap = new Map(
      (variants || []).map((row) => [
        row.id,
        row as unknown as LiveCartSourceVariant & {
          products: LiveCartSourceProduct | LiveCartSourceProduct[]
        },
      ])
    )
    const sales = (flashSales || []) as FlashSaleRow[]
    const flashNow = Date.now()

    const items: LiveCartItemPayload[] = []
    let skippedCount = 0

    for (const entry of entries) {
      const row = variantMap.get(entry.variantId)
      if (!row) {
        skippedCount++
        continue
      }

      const product = Array.isArray(row.products) ? row.products[0] : row.products
      if (!product) {
        skippedCount++
        continue
      }

      const catIds = extractProductCategoryIds(product)
      const hasVisibleCategory =
        catIds.length === 0 || catIds.some((cid) => isVisibleCatalogCategory(categoryById, cid))
      if (!hasVisibleCategory) {
        skippedCount++
        continue
      }

      const payload = buildLiveCartItemPayload(
        product,
        row,
        entry.quantity,
        sales,
        flashNow,
        userTier
      )

      if (!payload) {
        skippedCount++
        continue
      }

      items.push(payload)
    }

    return NextResponse.json({ ok: true, items, skippedCount }, { status: 200, headers })
  } catch {
    return NextResponse.json(
      { ok: false, items: [], skippedCount: 0, error: "Could not load shared bag" },
      { status: 500, headers }
    )
  }
}
