import { beforeEach, describe, expect, it, vi } from "vitest"
import { GET } from "./route"

const ID_VISIBLE = "11111111-1111-4111-8111-111111111111"
const ID_HIDDEN = "22222222-2222-4222-8222-222222222222"
const ID_OOS = "33333333-3333-4333-8333-333333333333"

const mocks = vi.hoisted(() => ({
  variants: [] as unknown[],
  flashSales: [] as unknown[],
  categories: [
    { id: "c-vis", name: "Skincare", slug: "skincare", parent_id: null, is_active: true },
    { id: "c-hid", name: "Hidden", slug: "hidden", parent_id: null, is_active: false },
  ],
  userTier: null as "gold" | null,
}))

vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: async () => ({
    from: (table: string) => {
      if (table === "product_variants") {
        return {
          select: () => ({
            in: () => ({
              eq: async () => ({ data: mocks.variants, error: null }),
            }),
          }),
        }
      }
      return {
        select: () => ({
          eq: () => ({
            gt: async () => ({ data: mocks.flashSales, error: null }),
          }),
        }),
      }
    },
  }),
}))

vi.mock("@/lib/storefront-catalog-server", () => ({
  readStoreCategories: async () => mocks.categories,
}))

vi.mock("@/lib/loyalty-tier-server", () => ({
  readCurrentSessionUserTier: async () => mocks.userTier,
}))

describe("GET /api/cart/shared", () => {
  beforeEach(() => {
    mocks.userTier = null
    mocks.flashSales = []
    mocks.variants = [
      {
        id: ID_VISIBLE,
        title: "50ml",
        price: 900,
        stock: 2,
        image_url: "/serum.jpg",
        discount_type: "percentage",
        discount_value: 10,
        products: {
          id: "p1",
          name: "Hydra Serum",
          base_price: 900,
          thumbnail_url: "/serum.jpg",
          brand: "COSRX",
          category_id: "c-vis",
          status: "active",
          product_categories: [{ category_id: "c-vis" }],
        },
      },
      {
        id: ID_HIDDEN,
        title: "Default",
        price: 500,
        stock: 5,
        products: {
          id: "p2",
          name: "Archived Cream",
          base_price: 500,
          brand: "COSRX",
          category_id: "c-hid",
          status: "active",
          product_categories: [{ category_id: "c-hid" }],
        },
      },
      {
        id: ID_OOS,
        title: "Rose",
        price: 400,
        stock: 0,
        products: {
          id: "p3",
          name: "OOS Lipstick",
          base_price: 400,
          brand: "Milani",
          category_id: "c-vis",
          status: "active",
          product_categories: [{ category_id: "c-vis" }],
        },
      },
    ]
  })

  it("resolves live stock, live discounts, and filters hidden categories or OOS variants", async () => {
    const req = new Request(
      `http://localhost/api/cart/shared?bag=${ID_VISIBLE}:5,${ID_HIDDEN}:1,${ID_OOS}:1`
    )
    const res = await GET(req)
    expect(res.status).toBe(200)
    expect(res.headers.get("Cache-Control")).toBe("private, no-store")

    const data = await res.json()
    expect(data.ok).toBe(true)
    expect(data.skippedCount).toBe(2)
    expect(data.items).toHaveLength(1)
    expect(data.items[0]).toMatchObject({
      variantId: ID_VISIBLE,
      name: "Hydra Serum",
      price: 810,
      mrp: 900,
      quantity: 2,
      stock: 2,
    })
  })
})
