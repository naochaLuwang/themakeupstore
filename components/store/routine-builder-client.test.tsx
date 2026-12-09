import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RoutineBuilderClient } from "./routine-builder-client"
import { useCart } from "./use-cart"
import type { CatalogCategory, CatalogProduct } from "@/lib/storefront-catalog"

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

const categories: CatalogCategory[] = [
  { id: "c1", name: "Cleansers", slug: "cleansers--toners", parent_id: null, is_active: true },
  { id: "c2", name: "Serum", slug: "serum", parent_id: null, is_active: true },
  { id: "c3", name: "Sunscreen", slug: "sunscreen", parent_id: null, is_active: true },
]

const products: CatalogProduct[] = [
  {
    id: "p1",
    name: "Gentle Gel Cleanser",
    slug: "gentle-gel-cleanser",
    brand: "Minimalist",
    category_id: "c1",
    base_price: 399,
    thumbnail_url: "/p1.jpg",
    created_at: "2026-12-01T00:00:00Z",
    has_variants: false,
    product_categories: [{ category_id: "c1" }],
    product_variants: [{ id: "11111111-1111-4111-8111-111111111111", title: "100ml", price: 399, stock: 5 }],
  },
  {
    id: "p2",
    name: "Foam Wash Cleanser",
    slug: "foam-wash-cleanser",
    brand: "COSRX",
    category_id: "c1",
    base_price: 650,
    thumbnail_url: "/p2.jpg",
    created_at: "2026-12-01T00:00:00Z",
    has_variants: false,
    product_categories: [{ category_id: "c1" }],
    product_variants: [{ id: "22222222-2222-4222-8222-222222222222", title: "150ml", price: 650, stock: 4 }],
  },
  {
    id: "p3",
    name: "Vitamin C Glow Serum",
    slug: "vitamin-c-glow-serum",
    brand: "Minimalist",
    category_id: "c2",
    base_price: 699,
    thumbnail_url: "/p3.jpg",
    created_at: "2026-12-01T00:00:00Z",
    has_variants: false,
    product_categories: [{ category_id: "c2" }],
    product_variants: [{ id: "33333333-3333-4333-8333-333333333333", title: "30ml", price: 699, stock: 6 }],
  },
  {
    id: "p4",
    name: "Barrier Sunscreen SPF 50",
    slug: "barrier-sunscreen-spf-50",
    brand: "Beauty of Joseon",
    category_id: "c3",
    base_price: 990,
    thumbnail_url: "/p4.jpg",
    created_at: "2026-12-01T00:00:00Z",
    has_variants: false,
    product_categories: [{ category_id: "c3" }],
    product_variants: [{ id: "44444444-4444-4444-8444-444444444444", title: "50ml", price: 990, stock: 3 }],
  },
]

let root: Root
let container: HTMLDivElement

describe("RoutineBuilderClient", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    useCart.getState().clearCart()
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it("renders 3 steps, swaps an option, and adds all 3 items to the bag", async () => {
    await act(async () => {
      root.render(
        <RoutineBuilderClient
          products={products}
          categories={categories}
          flashSales={[]}
          savedProfileActive
          initialSkinType="Combination"
          initialConcern="Dark Spots"
        />
      )
    })

    expect(container.textContent).toContain("Pre-filled from your saved Beauty Profile")
    const stepOne = container.querySelector('[data-routine-step="cleanse"]')!
    expect(stepOne.textContent).toContain("Foam Wash Cleanser")

    const swapButton = [...stepOne.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Swap")
    )!
    await act(async () => swapButton.click())
    expect(stepOne.textContent).toContain("Gentle Gel Cleanser")

    const addAllBtn = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Add All 3 to Bag")
    )!
    await act(async () => addAllBtn.click())

    expect(useCart.getState().items).toHaveLength(3)
    expect(useCart.getState().items.map((i) => i.name)).toContain("Gentle Gel Cleanser")
    expect(useCart.getState().drawerOpen).toBe(true)
  })
})
