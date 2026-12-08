import { matchBeautyProfileReasons, type BeautyProfileData } from "./beauty-profile"
import { variantFlashPricing, type FlashSaleRow } from "./flash-sale-helper"
import type { LoyaltyTier } from "./loyalty-tiers"

export interface RoutinePairingCategory {
  id: string
  name: string
  slug: string
  parent_id?: string | null
  is_active?: boolean | null
}

export interface RoutinePairingVariant {
  id: string
  title?: string | null
  price: number
  stock?: number | null
  is_default?: boolean | null
  discount_type?: string | null
  discount_value?: number | null
  image_url?: string | null
}

export interface RoutinePairingProduct {
  id: string
  name: string
  slug?: string | null
  brand?: string | null
  category_id?: string | null
  thumbnail_url?: string | null
  description?: string | null
  tag?: string | null
  discount_type?: string | null
  discount_value?: number | null
  product_categories?: { category_id?: string | null }[] | null
  product_variants?: RoutinePairingVariant[] | null
}

export interface RoutinePairResult {
  product: RoutinePairingProduct
  variant: RoutinePairingVariant
  price: number
  mrp: number
  regularPrice: number
  reason: string
}

const SLUG_ALIASES: Record<string, string> = {
  lipsticks: "lipstick",
  "liquid-lipsticks": "liquid-lipstick",
  "lip-liners": "lip-liner",
  "lip-glosses": "lip-gloss",
  "lip-balms": "lip-balm",
  "lip-tints": "lip-tint",
  "lip-and-cheek-tint": "lip-tint",
  foundations: "foundation",
  primer: "face-primer",
  primers: "face-primer",
  concealers: "concealer",
  blushes: "blush",
  blusher: "blush",
  contours: "contour",
  bronzer: "contour",
  highlighters: "highlighter",
  compacts: "compact",
  "setting-powder": "loose-powder",
  "translucent-powder": "loose-powder",
  "setting-sprays": "setting-spray",
  eyeshadow: "eye-shadow",
  "eyeshadow-palette": "eye-shadow",
  eyeliners: "eyeliner",
  mascaras: "mascara",
  eyebrow: "eye-brow-enhancers",
  "eyebrow-enhancer": "eye-brow-enhancers",
  "false-lashes": "false-eyelashes",
  cleanser: "cleansers--toners",
  cleansers: "cleansers--toners",
  toner: "cleansers--toners",
  toners: "cleansers--toners",
  serums: "serum",
  moisturiser: "moisturisers",
  moisturizer: "moisturisers",
  moisturizers: "moisturisers",
  sunscreens: "sunscreen",
  spf: "sunscreen",
  "sheet-masks": "sheet-mask",
  brush: "makeup-brushes",
  "makeup-brush": "makeup-brushes",
  "makeup-remover": "makeup-remover--wipes",
  "micellar-water": "makeup-remover--wipes",
}

export const COMPLEMENTARY_CATEGORY_SLUGS: Record<string, string[]> = {
  // Lips
  lipstick: ["lip-liner", "lip-gloss", "lip-balm", "makeup-remover--wipes", "setting-spray"],
  "liquid-lipstick": ["lip-liner", "lip-balm", "lip-gloss", "makeup-remover--wipes", "setting-spray"],
  "lip-tint": ["lip-liner", "lip-gloss", "lip-balm", "blush", "makeup-remover--wipes"],
  "lip-liner": ["lipstick", "liquid-lipstick", "lip-gloss", "lip-tint", "lip-balm"],
  "lip-gloss": ["lipstick", "lip-liner", "liquid-lipstick", "lip-tint"],
  "lip-balm": ["lipstick", "lip-liner", "liquid-lipstick", "cleansers--toners", "sunscreen"],
  lips: ["face-primer", "setting-spray", "makeup-remover--wipes", "mascara", "blush"],

  // Face
  foundation: ["face-primer", "concealer", "setting-spray", "loose-powder", "compact", "makeup-brushes"],
  "face-primer": ["foundation", "concealer", "setting-spray", "compact", "loose-powder"],
  concealer: ["foundation", "loose-powder", "compact", "setting-spray", "makeup-brushes"],
  blush: ["highlighter", "makeup-brushes", "setting-spray", "contour", "lip-gloss"],
  contour: ["highlighter", "blush", "makeup-brushes", "setting-spray", "concealer"],
  highlighter: ["blush", "setting-spray", "makeup-brushes", "contour", "lip-gloss"],
  compact: ["foundation", "concealer", "face-primer", "setting-spray", "makeup-brushes"],
  "loose-powder": ["foundation", "concealer", "face-primer", "setting-spray", "makeup-brushes"],
  "setting-spray": ["face-primer", "foundation", "loose-powder", "compact", "highlighter"],
  face: ["makeup-brushes", "setting-spray", "lipstick", "mascara", "makeup-remover--wipes"],

  // Eyes
  "eye-shadow": ["eyeliner", "mascara", "makeup-brushes", "kajal", "eye-brow-enhancers"],
  eyeliner: ["mascara", "eye-shadow", "kajal", "eye-brow-enhancers", "makeup-remover--wipes"],
  kajal: ["mascara", "eyeliner", "eye-shadow", "makeup-remover--wipes"],
  mascara: ["eyeliner", "kajal", "eye-brow-enhancers", "eye-shadow", "makeup-remover--wipes"],
  "eye-brow-enhancers": ["mascara", "eyeliner", "concealer", "eye-shadow"],
  "false-eyelashes": ["eyeliner", "mascara", "makeup-remover--wipes"],
  eyes: ["makeup-brushes", "makeup-remover--wipes", "lipstick", "lip-gloss"],

  // Skincare
  "cleansers--toners": ["serum", "moisturisers", "sunscreen", "sheet-mask"],
  serum: ["moisturisers", "sunscreen", "cleansers--toners", "sheet-mask"],
  moisturisers: ["sunscreen", "serum", "cleansers--toners", "lip-balm"],
  sunscreen: ["cleansers--toners", "moisturisers", "serum", "lip-balm"],
  "sheet-mask": ["serum", "moisturisers", "cleansers--toners", "sunscreen"],
  skincare: ["sunscreen", "cleansers--toners", "moisturisers", "serum"],

  // Brushes & Removers
  "makeup-brushes": ["foundation", "blush", "eye-shadow", "loose-powder", "makeup-remover--wipes"],
  brushes: ["foundation", "blush", "eye-shadow", "loose-powder"],
  "brushes--accessories": ["foundation", "blush", "eye-shadow", "makeup-remover--wipes"],
  "makeup-remover--wipes": ["cleansers--toners", "moisturisers", "liquid-lipstick", "mascara"],
}

const SAME_STEP_GROUPS: string[][] = [
  ["lipstick", "liquid-lipstick", "lip-tint"],
  ["compact", "loose-powder"],
  ["eyeliner", "kajal"],
  ["makeup-brushes", "brushes", "brushes--accessories"],
]

const NAME_FALLBACK_KEYWORDS: [string, string][] = [
  ["liquid lipstick", "liquid-lipstick"],
  ["lip liner", "lip-liner"],
  ["lip gloss", "lip-gloss"],
  ["lip balm", "lip-balm"],
  ["lip tint", "lip-tint"],
  ["lipstick", "lipstick"],
  ["foundation", "foundation"],
  ["primer", "face-primer"],
  ["concealer", "concealer"],
  ["blush", "blush"],
  ["contour", "contour"],
  ["highlighter", "highlighter"],
  ["loose powder", "loose-powder"],
  ["setting spray", "setting-spray"],
  ["compact", "compact"],
  ["eyeshadow", "eye-shadow"],
  ["eye shadow", "eye-shadow"],
  ["eyeliner", "eyeliner"],
  ["kajal", "kajal"],
  ["mascara", "mascara"],
  ["eyebrow", "eye-brow-enhancers"],
  ["cleanser", "cleansers--toners"],
  ["face wash", "cleansers--toners"],
  ["toner", "cleansers--toners"],
  ["serum", "serum"],
  ["moisturizer", "moisturisers"],
  ["moisturiser", "moisturisers"],
  ["sunscreen", "sunscreen"],
  ["sheet mask", "sheet-mask"],
]

export function normalizeCategorySlug(slug: string | null | undefined): string {
  const clean = String(slug || "").trim().toLowerCase()
  return SLUG_ALIASES[clean] || clean
}

export function getProductCategoryIds(product: {
  category_id?: string | null
  product_categories?: { category_id?: string | null }[] | null
}): string[] {
  const ids = new Set<string>()
  if (product.category_id) ids.add(product.category_id)
  for (const row of product.product_categories || []) {
    if (row?.category_id) ids.add(row.category_id)
  }
  return Array.from(ids)
}

export function resolveComplementaryCategoryPlan(
  productCategoryIds: string[],
  categories: RoutinePairingCategory[],
  productName?: string | null
): {
  targetCategoryIds: string[]
  targetSlugRank: Map<string, number>
  excludedCategoryIds: Set<string>
} {
  const activeCategories = categories.filter((c) => c.is_active !== false)
  const byId = new Map(activeCategories.map((c) => [c.id, c]))
  const parentIdsWithChildren = new Set(
    activeCategories.map((c) => c.parent_id).filter((id): id is string => Boolean(id))
  )

  const directCats = productCategoryIds
    .map((id) => byId.get(id))
    .filter((c): c is RoutinePairingCategory => Boolean(c))

  const leafCats = directCats.filter((c) => !parentIdsWithChildren.has(c.id))
  const sourceCats = leafCats.length > 0 ? leafCats : directCats

  const sourceNormalizedSlugs = new Set<string>()
  const excludedNormalizedSlugs = new Set<string>()
  const excludedCategoryIds = new Set<string>()

  for (const cat of sourceCats) {
    excludedCategoryIds.add(cat.id)
    const norm = normalizeCategorySlug(cat.slug)
    if (norm) {
      sourceNormalizedSlugs.add(norm)
      excludedNormalizedSlugs.add(norm)
    }
  }

  for (const group of SAME_STEP_GROUPS) {
    if (group.some((slug) => excludedNormalizedSlugs.has(slug))) {
      for (const slug of group) excludedNormalizedSlugs.add(slug)
    }
  }

  // Fallback from product name if category links are missing or generic
  if (sourceNormalizedSlugs.size === 0 || [...sourceNormalizedSlugs].every((s) => !COMPLEMENTARY_CATEGORY_SLUGS[s])) {
    const lowerName = String(productName || "").toLowerCase()
    for (const [keyword, slug] of NAME_FALLBACK_KEYWORDS) {
      if (lowerName.includes(keyword)) {
        sourceNormalizedSlugs.add(slug)
        excludedNormalizedSlugs.add(slug)
        break
      }
    }
  }

  for (const cat of activeCategories) {
    const norm = normalizeCategorySlug(cat.slug)
    if (excludedNormalizedSlugs.has(norm) && !parentIdsWithChildren.has(cat.id)) {
      excludedCategoryIds.add(cat.id)
    }
  }

  const orderedTargetSlugs: string[] = []
  const targetSlugRank = new Map<string, number>()

  for (const sourceSlug of sourceNormalizedSlugs) {
    const targets = COMPLEMENTARY_CATEGORY_SLUGS[sourceSlug] || []
    for (const target of targets) {
      const normTarget = normalizeCategorySlug(target)
      if (excludedNormalizedSlugs.has(normTarget)) continue
      if (!targetSlugRank.has(normTarget)) {
        targetSlugRank.set(normTarget, orderedTargetSlugs.length)
        orderedTargetSlugs.push(normTarget)
      }
    }
  }

  const targetCategoryIds: string[] = []
  for (const cat of activeCategories) {
    const norm = normalizeCategorySlug(cat.slug)
    if (targetSlugRank.has(norm) && !excludedCategoryIds.has(cat.id)) {
      targetCategoryIds.push(cat.id)
    }
  }

  return { targetCategoryIds, targetSlugRank, excludedCategoryIds }
}

function pickBestAvailableVariant(variants: RoutinePairingVariant[] | null | undefined): RoutinePairingVariant | null {
  if (!Array.isArray(variants) || variants.length === 0) return null
  const inStock = variants.filter((v) => Number(v.stock ?? 0) > 0)
  if (inStock.length === 0) return null
  return inStock.find((v) => Boolean(v.is_default)) || inStock[0]
}

export function pickRoutinePairCandidate(params: {
  currentProduct: RoutinePairingProduct
  candidates: RoutinePairingProduct[]
  categories: RoutinePairingCategory[]
  cartProductIds?: Iterable<string>
  flashSales?: FlashSaleRow[]
  flashNow?: number
  userTier?: LoyaltyTier | null
  beautyProfile?: BeautyProfileData | null
  currentPrice?: number
}): RoutinePairResult | null {
  const {
    currentProduct,
    candidates,
    categories,
    cartProductIds = [],
    flashSales = [],
    flashNow = Date.now(),
    userTier = null,
    beautyProfile = null,
    currentPrice = 0,
  } = params

  const excludedProducts = new Set(cartProductIds)
  excludedProducts.add(currentProduct.id)

  const currentCatIds = getProductCategoryIds(currentProduct)
  const { targetSlugRank, excludedCategoryIds } = resolveComplementaryCategoryPlan(
    currentCatIds,
    categories,
    currentProduct.name
  )

  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const currentBrand = String(currentProduct.brand || "").trim().toLowerCase()

  const seen = new Set<string>()
  let best: { score: number; result: RoutinePairResult } | null = null

  for (const candidate of candidates) {
    if (!candidate || !candidate.id || excludedProducts.has(candidate.id) || seen.has(candidate.id)) {
      continue
    }
    seen.add(candidate.id)

    const variant = pickBestAvailableVariant(candidate.product_variants)
    if (!variant) continue

    const candCatIds = getProductCategoryIds(candidate)
    if (candCatIds.length > 0 && candCatIds.some((cid) => excludedCategoryIds.has(cid))) {
      continue
    }

    let bestRank = Infinity
    let matchedCategoryName: string | null = null
    for (const cid of candCatIds) {
      const cat = categoryById.get(cid)
      if (!cat) continue
      const norm = normalizeCategorySlug(cat.slug)
      const rank = targetSlugRank.get(norm)
      if (rank !== undefined && rank < bestRank) {
        bestRank = rank
        matchedCategoryName = cat.name
      }
    }

    const candBrand = String(candidate.brand || "").trim().toLowerCase()
    const isSameBrand = Boolean(currentBrand && candBrand && currentBrand === candBrand)
    const hasTargetMatch = Number.isFinite(bestRank)

    if (!hasTargetMatch && !isSameBrand) {
      continue
    }

    let score = 0
    if (hasTargetMatch && isSameBrand) {
      score = 10_000 - bestRank * 200
    } else if (hasTargetMatch) {
      score = 6_000 - bestRank * 200
    } else {
      score = 2_500
    }

    const pricing = variantFlashPricing(
      {
        id: variant.id,
        price: Number(variant.price),
        discount_type: variant.discount_type ?? undefined,
        discount_value: variant.discount_value ?? undefined,
      },
      {
        id: candidate.id,
        brand: candidate.brand ?? undefined,
        category_id: candidate.category_id ?? undefined,
        categoryIds: candCatIds,
        discount_type: candidate.discount_type ?? undefined,
        discount_value: candidate.discount_value ?? undefined,
      },
      flashSales,
      flashNow,
      userTier
    )

    if (beautyProfile) {
      const reasons = matchBeautyProfileReasons(
        `${candidate.name || ""} ${candidate.description || ""}`,
        beautyProfile
      )
      if (reasons.length > 0) score += 120
    }

    if (pricing.isFlashSale || Number(candidate.discount_value || 0) > 0) {
      score += 60
    }

    const tagLower = String(candidate.tag || "").toLowerCase()
    if (tagLower.includes("bestseller") || tagLower.includes("trending")) {
      score += 40
    }

    if (currentPrice > 0 && pricing.salePrice > 0) {
      const ratio = pricing.salePrice / currentPrice
      if (ratio >= 0.25 && ratio <= 1.5) score += 50
    }

    if (candidate.thumbnail_url) {
      score += 20
    }

    const reason = hasTargetMatch
      ? isSameBrand
        ? `${matchedCategoryName} · Same Brand`
        : `Pairs well · ${matchedCategoryName}`
      : "Same Brand Match"

    if (!best || score > best.score) {
      best = {
        score,
        result: {
          product: candidate,
          variant,
          price: pricing.salePrice,
          mrp: pricing.mrp,
          regularPrice: pricing.regularPrice,
          reason,
        },
      }
    }
  }

  return best ? best.result : null
}
