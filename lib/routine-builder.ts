import {
  BEAUTY_CONCERNS,
  SKIN_TYPES,
  matchBeautyProfileReasons,
  type BeautyConcernOption,
  type BeautyProfileData,
  type SkinTypeOption,
} from "./beauty-profile"
import { FREE_SHIPPING_THRESHOLD } from "./cart-constants"
import { productFlashPricing, type FlashSaleRow } from "./flash-sale-helper"
import type { LoyaltyTier } from "./loyalty-tiers"
import { catalogInStock, type CatalogCategory, type CatalogProduct } from "./storefront-catalog"

export type RoutineStepKey = "cleanse" | "treat" | "protect"
export type RoutineBudgetKey = "under-1500" | "under-2500" | "free-shipping"

export const ROUTINE_BUDGETS: ReadonlyArray<{
  id: RoutineBudgetKey
  label: string
  sublabel: string
  targetMax: number | null
  perStepIdeal: number
}> = [
  {
    id: "under-1500",
    label: "Under ₹1,500",
    sublabel: "Everyday value set",
    targetMax: 1500,
    perStepIdeal: 450,
  },
  {
    id: "under-2500",
    label: "Under ₹2,500",
    sublabel: "Balanced actives",
    targetMax: 2500,
    perStepIdeal: 800,
  },
  {
    id: "free-shipping",
    label: `₹${FREE_SHIPPING_THRESHOLD.toLocaleString("en-IN")}+ Bundle`,
    sublabel: "Unlocks Free Delivery",
    targetMax: null,
    perStepIdeal: 1150,
  },
]

export interface RoutineStepOption {
  productId: string
  variantId: string
  slug: string
  name: string
  brand: string
  variantTitle: string
  image: string
  salePrice: number
  mrp: number
  stock: number
  categoryId: string
  categoryIds: string[]
  reasons: string[]
  score: number
}

export interface RoutineStepPlan {
  step: RoutineStepKey
  stepNumber: 1 | 2 | 3
  title: string
  subtitle: string
  options: RoutineStepOption[]
}

export interface RoutineBuildInput {
  skinType: SkinTypeOption
  concern: BeautyConcernOption
  budget: RoutineBudgetKey
}

const STEP_META: Array<{
  step: RoutineStepKey
  stepNumber: 1 | 2 | 3
  title: string
  subtitle: string
  keywords: string[]
}> = [
  {
    step: "cleanse",
    stepNumber: 1,
    title: "Cleanse & Prep",
    subtitle: "Removes oil, SPF & makeup without stripping your barrier",
    keywords: [
      "cleanser",
      "cleansing",
      "face wash",
      "wash",
      "micellar",
      "toner",
      "foam",
      "gel wash",
      "makeup remover",
      "exfoliat",
    ],
  },
  {
    step: "treat",
    stepNumber: 2,
    title: "Treat & Target",
    subtitle: "Concentrated actives picked for your skin concern",
    keywords: [
      "serum",
      "essence",
      "ampoule",
      "niacinamide",
      "vitamin c",
      "hyaluronic",
      "salicylic",
      "retinol",
      "peptide",
      "alpha arbutin",
      "sheet mask",
      "mask",
      "treatment",
    ],
  },
  {
    step: "protect",
    stepNumber: 3,
    title: "Moisturize & Protect",
    subtitle: "Seals hydration and protects against daily UV & dullness",
    keywords: [
      "moistur",
      "sunscreen",
      "spf",
      "cream",
      "lotion",
      "emulsion",
      "ceramide",
      "barrier",
      "sunblock",
      "gel cream",
    ],
  },
]

export { SKIN_TYPES, BEAUTY_CONCERNS }

function extractCategoryIds(product: CatalogProduct): string[] {
  const ids = new Set<string>()
  if (product.category_id) ids.add(product.category_id)
  for (const pc of product.product_categories || []) {
    if (pc?.category_id) ids.add(pc.category_id)
  }
  return Array.from(ids)
}

function buildSearchText(product: CatalogProduct, categoryById: Map<string, CatalogCategory>): string {
  const catNames = extractCategoryIds(product)
    .map((id) => {
      const cat = categoryById.get(id)
      return cat ? `${cat.name} ${cat.slug}` : ""
    })
    .filter(Boolean)
    .join(" ")

  return [product.name, product.brand || "", product.description || "", product.tag || "", catNames]
    .join(" ")
    .toLowerCase()
}

export function buildRoutinePlan(
  products: CatalogProduct[],
  categories: CatalogCategory[],
  sales: FlashSaleRow[],
  input: RoutineBuildInput,
  options: { now?: number; userTier?: LoyaltyTier | null; maxAlternatives?: number } = {}
): RoutineStepPlan[] {
  const now = options.now ?? Date.now()
  const maxAlternatives = options.maxAlternatives ?? 4
  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const budgetConfig = ROUTINE_BUDGETS.find((b) => b.id === input.budget) || ROUTINE_BUDGETS[1]

  const profile: BeautyProfileData = {
    skinType: input.skinType,
    skinTone: null,
    skinConcerns: [input.concern],
  }

  const inStockProducts = products.filter((p) => catalogInStock(p))
  const usedPrimaryIds = new Set<string>()

  return STEP_META.map((stepMeta) => {
    const scored: RoutineStepOption[] = []

    for (const product of inStockProducts) {
      const text = buildSearchText(product, categoryById)
      const stepHits = stepMeta.keywords.reduce(
        (acc, kw) => (text.includes(kw) ? acc + 1 : acc),
        0
      )
      if (stepHits === 0) continue

      const priced = productFlashPricing(product, sales, now, options.userTier)
      const variant = priced.variant
      const matchedVariant = product.product_variants.find((v) => v.id === variant.id)
      const stock = Number(variant.stock ?? 0)
      if (stock <= 0) continue

      const reasons = matchBeautyProfileReasons(text, profile)
      let score = stepHits * 25 + reasons.length * 40

      // Gentle boost when product fits the chosen budget tier
      if (budgetConfig.targetMax !== null) {
        const diff = Math.abs(priced.salePrice - budgetConfig.perStepIdeal)
        score += Math.max(0, 20 - Math.round(diff / 50))
        if (priced.salePrice > budgetConfig.perStepIdeal * 1.45) {
          score -= 25
        }
      } else {
        // For the Free Shipping 3,000+ tier, nudge mid/high efficacy items up cleanly
        if (priced.salePrice >= 900) score += 18
      }

      if (priced.hasDiscount) score += 6

      const categoryIds = extractCategoryIds(product)
      scored.push({
        productId: product.id,
        variantId: variant.id,
        slug: product.slug || product.id,
        name: product.name,
        brand: product.brand || "",
        variantTitle: variant.title || "Standard",
        image: matchedVariant?.image_url || product.thumbnail_url || "/placeholder.png",
        salePrice: priced.salePrice,
        mrp: priced.mrp,
        stock,
        categoryId: product.category_id || categoryIds[0] || "",
        categoryIds,
        reasons: reasons.length > 0 ? reasons : [`Ideal for ${stepMeta.title.toLowerCase()}`],
        score,
      })
    }

    scored.sort((a, b) => b.score - a.score || a.salePrice - b.salePrice || a.name.localeCompare(b.name))

    const deduped = scored.filter((item) => !usedPrimaryIds.has(item.productId))
    const picked = (deduped.length > 0 ? deduped : scored).slice(0, maxAlternatives)
    if (picked[0]) usedPrimaryIds.add(picked[0].productId)

    return {
      step: stepMeta.step,
      stepNumber: stepMeta.stepNumber,
      title: stepMeta.title,
      subtitle: stepMeta.subtitle,
      options: picked,
    }
  })
}
