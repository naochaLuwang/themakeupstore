import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  homeData: vi.fn(),
  categories: vi.fn(),
  searchCatalog: vi.fn(),
  push: vi.fn(),
  updateSession: vi.fn(),
}))

vi.mock("@/lib/home-catalog-cache", () => ({
  getCachedHomeData: mocks.homeData,
}))
vi.mock("@/lib/storefront-catalog-server", () => ({
  readStoreCategories: mocks.categories,
  searchStoreCatalog: mocks.searchCatalog,
}))
vi.mock("@/utils/supabase/middleware", () => ({
  updateSession: mocks.updateSession,
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}))
vi.mock("@/components/store/product-card", () => ({
  ProductCard: ({ product }: { product: { name: string } }) => (
    <div data-testid="product-card">{product.name}</div>
  ),
}))
vi.mock("@/components/store/fun-size-section", () => ({
  FunSizeSection: () => null,
}))
vi.mock("@/components/store/home-promo-sections", () => ({
  HomePromoGrids: () => null,
}))
vi.mock("@/hooks/use-recently-viewed", () => ({
  useRecentlyViewed: (selector: (s: { items: never[] }) => unknown) =>
    selector({ items: [] }),
}))
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => false },
}))
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
  }),
}))

import { GET as getRobots } from "@/app/robots.txt/route"
import sitemap from "@/app/sitemap"
import { GET as getLlms } from "@/app/llms.txt/route"
import { GET as getServerCard } from "@/app/.well-known/mcp/server-card.json/route"
import { POST as postMcp } from "@/app/api/mcp/route"
import { GET as getMarkdown } from "@/app/api/markdown/route"
import { proxy } from "@/proxy"
import GatewayPage from "@/app/(store)/page"
import { Footer } from "@/components/layout/footer"
import { WebMcpProvider } from "@/components/store/webmcp-provider"

const sampleHome = {
  banner: null,
  categories: [
    { id: "c1", name: "Rare Beauty", slug: "rare-beauty", image_url: null, parent: { slug: "exclusive" } },
  ],
  inStockProducts: [
    {
      id: "p1",
      name: "Soft Pinch Liquid Blush",
      slug: "soft-pinch-liquid-blush",
      base_price: 2900,
      thumbnail_url: "https://example.com/blush.jpg",
      brand: "Rare Beauty",
      discount_type: "none",
      discount_value: 0,
      has_variants: true,
      status: "active",
      category_id: "c1",
      product_categories: [],
      product_variants: [
        { id: "v1", price: 2900, stock: 5, hex_code: "#fc2779", discount_type: "none", discount_value: 0, title: "Joy", image_url: null },
      ],
    },
  ],
  kikoProducts: [],
  parentCategories: [],
  shelfProducts: {},
  showcaseItems: [],
  funSizeProducts: [],
  promoSections: [],
}

describe("agent readiness infrastructure", () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    mocks.homeData.mockResolvedValue(sampleHome)
    mocks.categories.mockResolvedValue([
      { id: "lips", name: "Lips", slug: "lips", parent_id: null, is_active: true },
    ])
    mocks.searchCatalog.mockResolvedValue({ total: 1, products: sampleHome.inStockProducts })
    mocks.updateSession.mockResolvedValue(new Response(null, { status: 200 }))
    host = document.createElement("div")
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("serves robots.txt with Content-Signal and Sitemap directives", async () => {
    const res = getRobots()
    const text = await res.text()
    expect(res.headers.get("content-type")).toContain("text/plain")
    expect(text).toContain("Content-Signal: search=yes, ai-input=yes, ai-train=no")
    expect(text).toContain("Sitemap: https://themakeupstorewangkhei.com/sitemap.xml")
  })

  it("generates sitemap URLs including store, about, contact, and policies", async () => {
    const entries = await sitemap()
    const urls = entries.map((e) => e.url)
    expect(urls).toContain("https://themakeupstorewangkhei.com/")
    expect(urls).toContain("https://themakeupstorewangkhei.com/about-us")
    expect(urls).toContain("https://themakeupstorewangkhei.com/contact")
    expect(urls).toContain("https://themakeupstorewangkhei.com/shop")
  })

  it("serves well-formed plain text llms.txt", async () => {
    const res = await getLlms()
    const text = await res.text()
    expect(res.headers.get("content-type")).toContain("text/plain")
    expect(text.startsWith("# THE MAKEUP STORE WANGKHEI")).toBe(true)
    expect(text).toContain("\n> ")
    expect(text).toContain("[Lips](https://themakeupstorewangkhei.com/category/lips)")
    expect(text).toContain("[About Us](https://themakeupstorewangkhei.com/about-us)")
  })

  it("negotiates Markdown on Accept: text/markdown and returns 404 for unknown routes", async () => {
    const req = new NextRequest("https://themakeupstorewangkhei.com/", {
      headers: { accept: "text/markdown, text/html;q=0.9" },
    })
    const proxyRes = await proxy(req)
    expect(proxyRes.headers.get("x-middleware-rewrite")).toContain("/api/markdown")

    const mdRes = await getMarkdown(new Request("https://themakeupstorewangkhei.com/api/markdown?path=/"))
    const mdText = await mdRes.text()
    expect(mdRes.status).toBe(200)
    expect(mdRes.headers.get("content-type")).toContain("text/markdown")
    expect(mdText).toContain("Soft Pinch Liquid Blush")
    expect(mdText).toContain("2,900")

    const missingRes = await getMarkdown(
      new Request("https://themakeupstorewangkhei.com/api/markdown?path=/does-not-exist-xyz")
    )
    expect(missingRes.status).toBe(404)
  })

  it("publishes SEP-1649 MCP Server Card and responds to JSON-RPC tool calls", async () => {
    const cardRes = getServerCard()
    const card = await cardRes.json()
    expect(cardRes.status).toBe(200)
    expect(card.name).toBe("themakeupstore-wangkhei")
    expect(card.version).toBe("1.0.0")
    expect(card.endpoint).toBe("https://themakeupstorewangkhei.com/api/mcp")
    expect(card.capabilities?.tools).toBeDefined()

    const rpcRes = await postMcp(
      new Request("https://themakeupstorewangkhei.com/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "get_store_info", arguments: {} },
        }),
      })
    )
    const rpcJson = await rpcRes.json()
    expect(rpcJson.result.structuredContent.email).toBe("themakeupstorewangkhei@gmail.com")
    expect(rpcJson.result.structuredContent.telephone).toBe("+91-6009098096")
  })

  it("renders single H1, complete JSON-LD graph, and About/Contact/Legal links on homepage + footer", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 })
    const pageEl = await GatewayPage()
    await act(async () =>
      root.render(
        <>
          {pageEl}
          <Footer />
        </>
      )
    )

    expect(host.querySelectorAll("h1")).toHaveLength(1)

    const ldScript = host.querySelector('script[type="application/ld+json"]')
    expect(ldScript).toBeTruthy()
    const jsonLd = JSON.parse(ldScript!.textContent || "{}")
    const org = jsonLd["@graph"].find((n: { "@type"?: string[] | string }) =>
      Array.isArray(n["@type"]) ? n["@type"].includes("Organization") : n["@type"] === "Organization"
    )
    expect(org.sameAs.length).toBeGreaterThanOrEqual(3)
    expect(org.telephone).toBe("+91-6009098096")
    expect(org.email).toBe("themakeupstorewangkhei@gmail.com")

    const itemList = jsonLd["@graph"].find((n: { "@type"?: string }) => n["@type"] === "ItemList")
    expect(itemList.itemListElement[0].item.offers.price).toBe("2900")
    expect(itemList.itemListElement[0].item.offers.priceCurrency).toBe("INR")

    expect(host.querySelector('a[href="/about-us"]')).toBeTruthy()
    expect(host.querySelector('a[href="/contact"]')).toBeTruthy()
    expect(host.querySelector('a[href="/legal/privacy_policy"]')).toBeTruthy()
    expect(host.querySelector('a[href="tel:+916009098096"]')).toBeTruthy()
    expect(host.querySelector('a[href="mailto:themakeupstorewangkhei@gmail.com"]')).toBeTruthy()
  })

  it("registers WebMCP tools via navigator.modelContext on load and includes inline bootstrap script", async () => {
    const registerTool = vi.fn((_tool: unknown, opts?: unknown) => {
      if (opts !== undefined) throw new Error("2-arg options unsupported")
    })
    const unregisterTool = vi.fn()
    Object.defineProperty(navigator, "modelContext", {
      configurable: true,
      value: { registerTool, unregisterTool },
    })

    await act(async () => root.render(<WebMcpProvider />))
    const registeredNames = registerTool.mock.calls
      .filter((c) => c[1] === undefined)
      .map((c) => (c[0] as { name: string }).name)
    expect(registeredNames).toEqual([
      "search_products",
      "get_store_info",
      "navigate_store",
    ])

    const bootstrap = host.querySelector("script#webmcp-bootstrap")
    expect(bootstrap?.textContent).toContain("navigator.modelContext")
    expect(bootstrap?.textContent).toContain("search_products")

    // Verify inline bootstrap runs cleanly before React hydration and avoids duplicate registrations
    window.__tmsWebMcpRegistered?.clear()
    registerTool.mockClear()
    new Function(bootstrap!.textContent!)()
    expect(registerTool).toHaveBeenCalledTimes(3)
    expect(registerTool.mock.calls.map((c) => (c[0] as { name: string }).name)).toEqual([
      "search_products",
      "get_store_info",
      "navigate_store",
    ])
  })

  it("supports provideContext fallback when registerTool is absent", async () => {
    const provideContext = vi.fn()
    Object.defineProperty(navigator, "modelContext", {
      configurable: true,
      value: { provideContext },
    })

    await act(async () => root.render(<WebMcpProvider />))
    expect(provideContext).toHaveBeenCalledTimes(1)
    expect(
      provideContext.mock.calls[0][0].tools.map((t: { name: string }) => t.name)
    ).toEqual(["search_products", "get_store_info", "navigate_store"])
  })
})
