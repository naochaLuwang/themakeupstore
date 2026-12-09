import { variantFlashPricing, type FlashSaleRow } from "@/lib/flash-sale-helper"
import type { LoyaltyTier } from "@/lib/loyalty-tiers"

export interface LiveCartItemPayload {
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

export interface LiveCartSourceVariant {
  id: string
  title?: string | null
  price: number
  stock?: number | null
  image_url?: string | null
  discount_type?: string | null
  discount_value?: number | null
}

export interface LiveCartSourceProduct {
  id: string
  name: string
  base_price?: number | null
  thumbnail_url?: string | null
  brand?: string | null
  category_id?: string | null
  discount_type?: string | null
  discount_value?: number | null
  product_categories?: Array<{ category_id?: string | null }> | null
}

export function extractProductCategoryIds(product: LiveCartSourceProduct): string[] {
  const ids = new Set<string>()
  if (product.category_id) ids.add(product.category_id)
  for (const pc of product.product_categories || []) {
    if (pc?.category_id) ids.add(pc.category_id)
  }
  return Array.from(ids)
}

export function buildLiveCartItemPayload(
  product: LiveCartSourceProduct,
  variant: LiveCartSourceVariant,
  desiredQuantity: number,
  sales: FlashSaleRow[],
  flashNow: number,
  userTier?: LoyaltyTier | null,
  fallbackVariantTitle = "Standard"
): LiveCartItemPayload | null {
  const stock = Number(variant.stock ?? 0)
  if (stock <= 0) return null

  const categoryIds = extractProductCategoryIds(product)
  const vp = variantFlashPricing(
    variant,
    { ...product, categoryIds, product_categories: undefined },
    sales,
    flashNow,
    userTier
  )

  const qty = Math.min(Math.max(1, Math.floor(Number(desiredQuantity || 1))), stock)

  return {
    id: variant.id,
    productId: product.id,
    variantId: variant.id,
    name: product.name,
    variantTitle: variant.title || fallbackVariantTitle,
    price: vp.salePrice,
    regularPrice: vp.regularPrice,
    mrp: vp.mrp,
    originalPrice: vp.mrp,
    image: variant.image_url || product.thumbnail_url || "/placeholder.png",
    quantity: qty,
    stock,
    brand: product.brand || "",
    categoryId: product.category_id || categoryIds[0] || "",
    categoryIds,
  }
}
