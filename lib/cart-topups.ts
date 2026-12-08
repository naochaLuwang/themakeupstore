import { FREE_SHIPPING_THRESHOLD } from '@/lib/cart-constants'
import { productInStock } from '@/lib/product-stock'
import { productFlashPricing, type FlashSaleRow } from '@/lib/flash-sale-helper'
import type { LoyaltyTier } from '@/lib/loyalty-tiers'

export const TOP_UP_MAX_PRICE = 299

export interface TopUpVariant {
  id: string
  price?: number | null
  stock?: number | null
  discount_type?: string | null
  discount_value?: number | null
  hex_code?: string | null
  title?: string | null
  image_url?: string | null
}

export interface TopUpProduct {
  id: string
  name: string
  slug?: string | null
  base_price?: number | null
  thumbnail_url?: string | null
  brand?: string | null
  category_id?: string | null
  tag?: string | null
  discount_type?: string | null
  discount_value?: number | null
  has_variants?: boolean | null
  status?: string | null
  product_categories?: Array<{ category_id?: string | null }> | null
  product_variants?: TopUpVariant[] | null
}

export interface TopUpMiniItem {
  product: TopUpProduct
  variant: TopUpVariant
  salePrice: number
  mrp: number
}

export function pickTopUpMinis(
  products: ReadonlyArray<TopUpProduct>,
  cartProductIds: ReadonlySet<string>,
  sales: FlashSaleRow[] = [],
  now = Date.now(),
  userTier: LoyaltyTier | null = null,
  limit = 8,
): TopUpMiniItem[] {
  const candidates: TopUpMiniItem[] = []

  for (const product of products) {
    if (!product?.id || cartProductIds.has(product.id)) continue
    if (!productInStock(product as Parameters<typeof productInStock>[0])) continue

    const variants = Array.isArray(product.product_variants) ? product.product_variants : []
    const inStockVariant = variants.find((v) => Number(v.stock || 0) > 0)
    if (!inStockVariant) continue

    const pricing = productFlashPricing(
      product as Parameters<typeof productFlashPricing>[0],
      sales,
      now,
      userTier,
    )
    const chosenVariant =
      pricing.variant && Number((pricing.variant as TopUpVariant).stock || 0) > 0
        ? (pricing.variant as TopUpVariant)
        : inStockVariant
    const salePrice = Math.round(Number(pricing.salePrice || chosenVariant.price || product.base_price || 0))
    if (salePrice <= 0 || salePrice > TOP_UP_MAX_PRICE) continue

    candidates.push({
      product,
      variant: chosenVariant,
      salePrice,
      mrp: Math.round(Number(pricing.mrp || chosenVariant.price || salePrice)),
    })
  }

  return candidates
    .sort((a, b) => {
      const aMini = /mini|travel|mask|pouch|sheet/i.test(String(a.product.name || '') + ' ' + String(a.product.tag || '')) ? 0 : 1
      const bMini = /mini|travel|mask|pouch|sheet/i.test(String(b.product.name || '') + ' ' + String(b.product.tag || '')) ? 0 : 1
      if (aMini !== bMini) return aMini - bMini
      return a.salePrice - b.salePrice
    })
    .slice(0, limit)
}

export function pickShippingGapCandidates(
  products: ReadonlyArray<TopUpProduct>,
  cartProductIds: ReadonlySet<string>,
  remainingGap: number,
  sales: FlashSaleRow[] = [],
  now = Date.now(),
  userTier: LoyaltyTier | null = null,
  limit = 6,
): TopUpMiniItem[] {
  if (remainingGap <= 0) return []
  const candidates: TopUpMiniItem[] = []

  for (const product of products) {
    if (!product?.id || cartProductIds.has(product.id)) continue
    if (!productInStock(product as Parameters<typeof productInStock>[0])) continue

    const variants = Array.isArray(product.product_variants) ? product.product_variants : []
    const inStockVariant = variants.find((v) => Number(v.stock || 0) > 0)
    if (!inStockVariant) continue

    const pricing = productFlashPricing(
      product as Parameters<typeof productFlashPricing>[0],
      sales,
      now,
      userTier,
    )
    const chosenVariant =
      pricing.variant && Number((pricing.variant as TopUpVariant).stock || 0) > 0
        ? (pricing.variant as TopUpVariant)
        : inStockVariant
    const salePrice = Math.round(Number(pricing.salePrice || chosenVariant.price || product.base_price || 0))
    if (salePrice <= 0) continue

    candidates.push({
      product,
      variant: chosenVariant,
      salePrice,
      mrp: Math.round(Number(pricing.mrp || chosenVariant.price || salePrice)),
    })
  }

  const nearGap = candidates.filter((c) => c.salePrice <= remainingGap + 400)
  const pool = nearGap.length > 0 ? nearGap : candidates
  return pool
    .sort((a, b) => Math.abs(a.salePrice - remainingGap) - Math.abs(b.salePrice - remainingGap))
    .slice(0, limit)
}

export function topUpShelfSubtitle(subtotal: number, welcomeMinOrder: number | null = null): string {
  if (welcomeMinOrder && subtotal < welcomeMinOrder) {
    const gap = Math.max(0, Math.round(welcomeMinOrder - subtotal))
    return `Add ₹${gap.toLocaleString('en-IN')} more to unlock ₹200 Welcome Off`
  }
  if (subtotal < FREE_SHIPPING_THRESHOLD) {
    const gap = Math.max(0, Math.round(FREE_SHIPPING_THRESHOLD - subtotal))
    return `Add ₹${gap.toLocaleString('en-IN')} more for FREE Delivery`
  }
  return 'Travel-size minis & everyday picks'
}
