import { describe, expect, it } from "vitest"
import { buildRoutinePlan } from "./routine-builder"
import type { CatalogCategory, CatalogProduct } from "./storefront-catalog"

const categories: CatalogCategory[] = [
  { id: "c1", name: "Cleansers & Toners", slug: "cleansers--toners", parent_id: null, is_active: true },
  { id: "c2", name: "Serum", slug: "serum", parent_id: null, is_active: true },
  { id: "c3", name: "Sunscreen", slug: "sunscreen", parent_id: null, is_active: true },
]

function prod(partial: Partial<CatalogProduct> & { id: string; name: string }): CatalogProduct {
  return {
    slug: partial.id,
    created_at: "2026-12-01T00:00:00Z",
    has_variants: false,
    brand: "Minimalist",
    base_price: 500,
    thumbnail_url: "/p.jpg",
    category_id: "c1",
    product_categories: [{ category_id: partial.category_id || "c1" }],
    product_variants: [
      { id: `${partial.id}-v1`, title: "50ml", price: partial.base_price ?? 500, stock: 5 },
    ],
    ...partial,
  }
}

describe("buildRoutinePlan", () => {
  it("selects distinct in-stock Cleanse, Treat, and Protect products matched to skin profile", () => {
    const products: CatalogProduct[] = [
      prod({
        id: "p-cleanse",
        name: "Salicylic Gentle Cleanser",
        description: "Oil-free acne cleanser for oily skin",
        category_id: "c1",
        base_price: 399,
      }),
      prod({
        id: "p-cleanse-oos",
        name: "Sold Out Cleanser",
        category_id: "c1",
        base_price: 299,
        product_variants: [{ id: "v-oos", title: "50ml", price: 299, stock: 0 }],
      }),
      prod({
        id: "p-serum",
        name: "Niacinamide 10% Blemish Serum",
        description: "Targets acne & pores",
        category_id: "c2",
        base_price: 599,
      }),
      prod({
        id: "p-sunscreen",
        name: "Matte Fluid Sunscreen SPF 50",
        description: "Lightweight UV protection cream",
        category_id: "c3",
        base_price: 499,
      }),
    ]

    const plan = buildRoutinePlan(products, categories, [], {
      skinType: "Oily",
      concern: "Acne & Blemishes",
      budget: "under-2500",
    })

    expect(plan).toHaveLength(3)
    expect(plan[0].options.map((o) => o.productId)).toEqual(["p-cleanse"])
    expect(plan[1].options.map((o) => o.productId)).toEqual(["p-serum"])
    expect(plan[2].options.map((o) => o.productId)).toEqual(["p-sunscreen"])
    expect(plan[0].options[0].reasons[0]).toContain("Oily")
  })

  it("nudges higher-tier items for the free-shipping bundle option", () => {
    const products: CatalogProduct[] = [
      prod({ id: "p-cheap", name: "Basic Cleanser", category_id: "c1", base_price: 250 }),
      prod({
        id: "p-lux",
        name: "Centella Soothing Foam Cleanser",
        description: "Calming gentle cleanser",
        category_id: "c1",
        base_price: 1150,
      }),
      prod({ id: "p-s", name: "Peptide Repair Serum", category_id: "c2", base_price: 1200 }),
      prod({ id: "p-m", name: "Ceramide Barrier Moisturizer", category_id: "c3", base_price: 1100 }),
    ]

    const plan = buildRoutinePlan(products, categories, [], {
      skinType: "Sensitive",
      concern: "Dryness",
      budget: "free-shipping",
    })

    expect(plan[0].options[0].productId).toBe("p-lux")
  })
})
