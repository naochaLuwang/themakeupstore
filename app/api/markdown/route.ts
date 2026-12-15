import { createClient } from "@supabase/supabase-js"
import { getTrustedClientIp, rateLimitDistributed } from "@/lib/rate-limit"
import { getCachedHomeData } from "@/lib/home-catalog-cache"

const markdownLimiter = rateLimitDistributed("markdown", { windowMs: 60_000, max: 40 })
import {
  SITE_URL,
  STORE_IDENTITY,
  resolveEffectiveProductPrice,
} from "@/lib/site-agent-metadata"
import { readStoreCategories, searchStoreCatalog } from "@/lib/storefront-catalog-server"
import { productInStock } from "@/lib/product-stock"

function mdResponse(markdown: string, status = 200) {
  return new Response(markdown, {
    status,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Vary": "Accept",
      "Cache-Control": status === 200 ? "public, max-age=30, stale-while-revalidate=60" : "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Markdown-Tokens": String(Math.max(1, Math.ceil(markdown.length / 4))),
    },
  })
}

async function renderHomepageMarkdown() {
  const home = await getCachedHomeData()
  const productLines = home.inStockProducts
    .slice(0, 12)
    .map((p) => {
      const price = resolveEffectiveProductPrice(p)
      const priceText = price ? `₹${price.toLocaleString("en-IN")}` : "See product page"
      return `- [${p.name}](${SITE_URL}/products/${p.id})${p.brand ? ` (${p.brand})` : ""} — ${priceText}`
    })

  const brandLines = home.categories.slice(0, 14).map((c) => {
    const parentObj = Array.isArray(c.parent) ? c.parent[0] : c.parent
    const segment =
      parentObj?.slug === "exclusive" || parentObj?.slug === "essentials"
        ? parentObj.slug
        : "categories"
    return `- [${c.name}](${SITE_URL}/${segment}/${c.slug})`
  })

  return [
    `# ${STORE_IDENTITY.name}`,
    "",
    `> ${STORE_IDENTITY.description}`,
    "",
    `Free delivery on orders above ₹${STORE_IDENTITY.freeShippingThresholdInr.toLocaleString("en-IN")}. Free store pickup at ${STORE_IDENTITY.address.streetAddress}, ${STORE_IDENTITY.address.addressLocality}.`,
    "",
    "## Featured New Arrivals & Prices (INR)",
    "",
    ...(productLines.length > 0
      ? productLines
      : [`- Browse all products and prices at [${SITE_URL}/shop](${SITE_URL}/shop)`]),
    "",
    "## Featured Brands",
    "",
    ...(brandLines.length > 0 ? brandLines : [`- [View all brands](${SITE_URL}/brands)`]),
    "",
    "## Quick Navigation",
    "",
    `- [Shop All Products](${SITE_URL}/shop)`,
    `- [New Arrivals](${SITE_URL}/new-arrivals)`,
    `- [Brands Directory](${SITE_URL}/brands)`,
    `- [Categories Directory](${SITE_URL}/categories)`,
    `- [Offers & Flash Deals](${SITE_URL}/offers)`,
    `- [About Us](${SITE_URL}/about-us)`,
    `- [Contact Us](${SITE_URL}/contact)`,
    `- [Return Policy](${SITE_URL}/legal/return_policy)`,
    `- [Privacy Policy](${SITE_URL}/legal/privacy_policy)`,
    `- [Terms & Conditions](${SITE_URL}/legal/terms_and_conditions)`,
    `- [llms.txt](${SITE_URL}/llms.txt)`,
    `- [MCP Server Card](${SITE_URL}/.well-known/mcp/server-card.json)`,
    "",
    "## Store Contact",
    "",
    `- Address: ${STORE_IDENTITY.address.streetAddress}, ${STORE_IDENTITY.address.addressLocality}, ${STORE_IDENTITY.address.addressRegion} ${STORE_IDENTITY.address.postalCode}`,
    `- Hours: ${STORE_IDENTITY.openingHoursHuman}`,
    `- Phone: [${STORE_IDENTITY.telephone}](${STORE_IDENTITY.telephoneHref})`,
    `- Email: [${STORE_IDENTITY.email}](mailto:${STORE_IDENTITY.email})`,
    `- Instagram: ${STORE_IDENTITY.sameAs[0]}`,
    "",
  ].join("\n")
}

async function renderProductMarkdown(productId: string) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!supabaseUrl || !supabaseAnonKey) return null

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data } = await supabase
    .from("products")
    .select("id, name, description, brand, base_price, discount_type, discount_value, has_variants, product_variants(id, title, price, stock, discount_type, discount_value)")
    .eq("status", "active")
    .eq("id", productId)
    .maybeSingle()

  if (!data) return null
  const price = resolveEffectiveProductPrice(data)
  const variants = (data.product_variants || []) as Array<{
    title?: string | null
    price?: number | null
    stock?: number | null
  }>
  const cleanDesc = (data.description || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()

  return [
    `# ${data.name}`,
    "",
    data.brand ? `> Brand: ${data.brand}` : "> Authentic beauty product at The Makeup Store Wangkhei",
    "",
    `- Price: ${price ? `₹${price.toLocaleString("en-IN")} INR` : "See product page"}`,
    `- URL: ${SITE_URL}/products/${data.id}`,
    `- Availability: ${productInStock(data) ? "In Stock" : "Out of Stock"}`,
    ...(cleanDesc ? ["", "## Description", "", cleanDesc] : []),
    ...(variants.length > 0
      ? [
          "",
          "## Variants",
          "",
          ...variants.slice(0, 20).map(
            (v) =>
              `- ${v.title || "Standard"}: ₹${Number(v.price || 0).toLocaleString("en-IN")} (${Number(v.stock || 0) > 0 ? "In stock" : "Out of stock"})`
          ),
        ]
      : []),
    "",
  ].join("\n")
}

export async function GET(request: Request) {
  const limit = await markdownLimiter.check(getTrustedClientIp(request))
  if (!limit.success) {
    return new Response("# 429 Too Many Requests\n\nPlease slow down and try again shortly.\n", {
      status: 429,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Retry-After": String(Math.max(1, limit.retryAfterSeconds)),
        "Cache-Control": "no-store",
      },
    })
  }

  const url = new URL(request.url)
  const rawPath = url.searchParams.get("path") || "/"
  let pathname = "/"
  let searchParams = new URLSearchParams()
  try {
    const parsed = new URL(rawPath, SITE_URL)
    pathname = parsed.pathname.replace(/\/+$/, "") || "/"
    searchParams = parsed.searchParams
  } catch {
    pathname = "/"
  }

  if (pathname === "/") {
    return mdResponse(await renderHomepageMarkdown())
  }

  if (pathname === "/about-us") {
    return mdResponse(
      [
        `# About ${STORE_IDENTITY.name}`,
        "",
        `> ${STORE_IDENTITY.description}`,
        "",
        "## Why Shop With Us",
        "",
        "- **Authentic Products:** 100% genuine products sourced from authorized distributors and brands.",
        `- **Store in Imphal:** Visit us at ${STORE_IDENTITY.address.streetAddress}, ${STORE_IDENTITY.address.addressLocality}.`,
        `- **Fast Local Delivery & Pickup:** Free delivery above ₹${STORE_IDENTITY.freeShippingThresholdInr.toLocaleString("en-IN")} or free 2-hour store pickup.`,
        "",
        `- [Shop All Products](${SITE_URL}/shop)`,
        `- [Contact Us](${SITE_URL}/contact)`,
        "",
      ].join("\n")
    )
  }

  if (pathname === "/contact") {
    return mdResponse(
      [
        `# Contact ${STORE_IDENTITY.name}`,
        "",
        `- Address: ${STORE_IDENTITY.address.streetAddress}, ${STORE_IDENTITY.address.addressLocality}, ${STORE_IDENTITY.address.addressRegion} ${STORE_IDENTITY.address.postalCode}`,
        `- Phone: [${STORE_IDENTITY.telephone}](${STORE_IDENTITY.telephoneHref})`,
        `- Email: [${STORE_IDENTITY.email}](mailto:${STORE_IDENTITY.email})`,
        `- Hours: ${STORE_IDENTITY.openingHoursHuman}`,
        `- WhatsApp: ${STORE_IDENTITY.whatsappUrl}`,
        `- Google Maps: ${STORE_IDENTITY.sameAs[1]}`,
        "",
      ].join("\n")
    )
  }

  if (pathname === "/shop" || pathname === "/new-arrivals" || pathname === "/search") {
    const q = searchParams.get("q") || ""
    try {
      const result = await searchStoreCatalog(
        {
          q,
          categories: [],
          brands: [],
          ingredients: [],
          price: "",
          inStock: false,
          onSale: false,
          sort: pathname === "/new-arrivals" ? "newest" : q ? "relevance" : "newest",
        },
        pathname === "/new-arrivals" ? { category: "new-arrivals" } : {},
        20
      )
      const lines = (result.products || []).slice(0, 20).map((p) => {
        const price = resolveEffectiveProductPrice(p)
        return `- [${p.name}](${SITE_URL}/products/${p.id})${p.brand ? ` (${p.brand})` : ""} — ${price ? `₹${price.toLocaleString("en-IN")}` : "See details"}`
      })
      return mdResponse(
        [
          `# ${pathname === "/new-arrivals" ? "New Arrivals" : q ? `Search: ${q}` : "Shop All Products"}`,
          "",
          ...(lines.length > 0 ? lines : ["No matching products found."]),
          "",
        ].join("\n")
      )
    } catch {
      return mdResponse(`# Shop\n\nBrowse products at ${SITE_URL}/shop\n`)
    }
  }

  if (pathname === "/categories" || pathname === "/brands") {
    try {
      const cats = await readStoreCategories()
      const active = cats.filter((c) => c.is_active)
      const list = active
        .slice(0, 60)
        .map((c) => `- [${c.name}](${SITE_URL}/categories/${c.slug})`)
      return mdResponse(
        [`# ${pathname === "/brands" ? "Brands" : "Categories"}`, "", ...list, ""].join("\n")
      )
    } catch {
      return mdResponse(`# ${pathname === "/brands" ? "Brands" : "Categories"}\n\nVisit ${SITE_URL}${pathname}\n`)
    }
  }

  if (pathname.startsWith("/products/")) {
    const id = pathname.slice("/products/".length).split("/")[0]
    if (id) {
      const productMd = await renderProductMarkdown(id)
      if (productMd) return mdResponse(productMd)
    }
    return mdResponse("# 404 Not Found\n\nProduct not found.\n", 404)
  }

  return mdResponse("# 404 Not Found\n\nThe requested page does not exist.\n", 404)
}
