import { describe, expect, it } from "vitest"
import {
  pickRoutinePairCandidate,
  resolveComplementaryCategoryPlan,
  type RoutinePairingCategory,
  type RoutinePairingProduct,
} from "./routine-pairing"

const categories: RoutinePairingCategory[] = [
  { id: "c-lips", name: "Lips", slug: "lips", parent_id: null, is_active: true },
  { id: "c-lipstick", name: "Lipstick", slug: "lipstick", parent_id: "c-lips", is_active: true },
  { id: "c-liquid-lip", name: "Liquid Lipstick", slug: "liquid-lipstick", parent_id: "c-lips", is_active: true },
  { id: "c-lip-liner", name: "Lip Liner", slug: "lip-liner", parent_id: "c-lips", is_active: true },
  { id: "c-lip-gloss", name: "Lip Gloss", slug: "lip-gloss", parent_id: "c-lips", is_active: true },
  { id: "c-face", name: "Face", slug: "face", parent_id: null, is_active: true },
  { id: "c-foundation", name: "Foundation", slug: "foundation", parent_id: "c-face", is_active: true },
  { id: "c-primer", name: "Face Primer", slug: "face-primer", parent_id: "c-face", is_active: true },
  { id: "c-spray", name: "Setting Spray", slug: "setting-spray", parent_id: "c-face", is_active: true },
  { id: "c-skin", name: "Skincare", slug: "skincare", parent_id: null, is_active: true },
  { id: "c-cleanser", name: "Cleansers & Toners", slug: "cleansers--toners", parent_id: "c-skin", is_active: true },
  { id: "c-serum", name: "Serum", slug: "serum", parent_id: "c-skin", is_active: true },
  { id: "c-moist", name: "Moisturisers", slug: "moisturisers", parent_id: "c-skin", is_active: true },
]

function makeProduct(overrides: Partial<RoutinePairingProduct> & { id: string; name: string }): RoutinePairingProduct {
  return {
    brand: "BrandA",
    category_id: "c-lipstick",
    thumbnail_url: "https://example.com/p.jpg",
    product_categories: [],
    product_variants: [{ id: `v-${overrides.id}`, title: "Default", price: 599, stock: 5, is_default: true }],
    ...overrides,
  }
}

describe("routine-pairing", () => {
  it("resolves complementary categories while excluding same-step siblings", () => {
    const plan = resolveComplementaryCategoryPlan(["c-lips", "c-lipstick"], categories, "Matte Lipstick")
    expect(plan.excludedCategoryIds.has("c-lipstick")).toBe(true)
    expect(plan.excludedCategoryIds.has("c-liquid-lip")).toBe(true)
    expect(plan.excludedCategoryIds.has("c-lips")).toBe(false)
    expect(plan.targetCategoryIds).toContain("c-lip-liner")
    expect(plan.targetCategoryIds).toContain("c-lip-gloss")
    expect(plan.targetSlugRank.get("lip-liner")).toBeLessThan(plan.targetSlugRank.get("lip-gloss")!)
  })

  it("pairs lipstick with a complementary lip liner instead of another lipstick", () => {
    const current = makeProduct({ id: "p1", name: "Velvet Matte Lipstick", brand: "Maybelline", category_id: "c-lipstick" })
    const candidates: RoutinePairingProduct[] = [
      makeProduct({ id: "p2", name: "Creamy Lipstick", brand: "Maybelline", category_id: "c-lipstick" }),
      makeProduct({ id: "p3", name: "Stay Liquid Matte", brand: "Maybelline", category_id: "c-liquid-lip" }),
      makeProduct({ id: "p4", name: "Soft Glow Blush", brand: "Maybelline", category_id: "c-primer" }),
      makeProduct({ id: "p5", name: "Color Sensational Lip Liner", brand: "Maybelline", category_id: "c-lip-liner" }),
      makeProduct({ id: "p6", name: "Other Brand Lip Liner", brand: "Kay", category_id: "c-lip-liner" }),
    ]

    const picked = pickRoutinePairCandidate({ currentProduct: current, candidates, categories, currentPrice: 599 })
    expect(picked?.product.id).toBe("p5")
    expect(picked?.reason).toBe("Lip Liner · Same Brand")
  })

  it("prefers cross-brand complementary match over unrelated same-brand item", () => {
    const current = makeProduct({ id: "p1", name: "Lumi Foundation", brand: "Rare", category_id: "c-foundation" })
    const candidates: RoutinePairingProduct[] = [
      makeProduct({ id: "p2", name: "Silk Lip Gloss", brand: "Rare", category_id: "c-lip-gloss" }),
      makeProduct({ id: "p3", name: "Grip Face Primer", brand: "ELF", category_id: "c-primer" }),
    ]

    const picked = pickRoutinePairCandidate({ currentProduct: current, candidates, categories, currentPrice: 1200 })
    expect(picked?.product.id).toBe("p3")
    expect(picked?.reason).toBe("Pairs well · Face Primer")
  })

  it("skips products already in cart and out-of-stock candidates", () => {
    const current = makeProduct({ id: "p1", name: "Velvet Lipstick", brand: "MAC", category_id: "c-lipstick" })
    const candidates: RoutinePairingProduct[] = [
      makeProduct({ id: "p2", name: "In-Cart Lip Liner", brand: "MAC", category_id: "c-lip-liner" }),
      makeProduct({
        id: "p3",
        name: "OOS Lip Gloss",
        brand: "MAC",
        category_id: "c-lip-gloss",
        product_variants: [{ id: "v3", price: 700, stock: 0, is_default: true }],
      }),
      makeProduct({
        id: "p4",
        name: "High Shine Lip Gloss",
        brand: "NYX",
        category_id: "c-lip-gloss",
        product_variants: [
          { id: "v4a", title: "Clear", price: 650, stock: 0, is_default: true },
          { id: "v4b", title: "Rose", price: 650, stock: 4, is_default: false },
        ],
      }),
    ]

    const picked = pickRoutinePairCandidate({
      currentProduct: current,
      candidates,
      categories,
      cartProductIds: ["p2"],
      currentPrice: 600,
    })
    expect(picked?.product.id).toBe("p4")
    expect(picked?.variant.id).toBe("v4b")
  })

  it("uses beauty profile match as tie-breaker for skincare pairing", () => {
    const current = makeProduct({ id: "p1", name: "Gentle Gel Cleanser", brand: "Cera", category_id: "c-cleanser" })
    const candidates: RoutinePairingProduct[] = [
      makeProduct({
        id: "p2",
        name: "Rich Heavy Serum",
        brand: "Cera",
        category_id: "c-serum",
        description: "Rich oil nourishing serum",
      }),
      makeProduct({
        id: "p3",
        name: "Niacinamide Pore Serum",
        brand: "Cera",
        category_id: "c-serum",
        description: "Lightweight niacinamide serum for oily skin and pores",
      }),
    ]

    const picked = pickRoutinePairCandidate({
      currentProduct: current,
      candidates,
      categories,
      beautyProfile: { skinType: "oily", skinTone: null, skinConcerns: ["Pores & Texture"] },
      currentPrice: 600,
    })
    expect(picked?.product.id).toBe("p3")
  })
})
