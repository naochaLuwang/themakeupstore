import "server-only"
import { createClient } from "@supabase/supabase-js"
import { unstable_cache } from "next/cache"
import { productInStock } from "@/lib/product-stock"
import { groupHomePromoSections, type HomePromoSection, type HomePromoTile } from "@/lib/home-promo-grids"

const BRAND_BLACKLIST = [
  "Foundation", "Concealer", "Face Primer", "Lipstick", "Lip Gloss", "Lip Liner",
  "Liquid Lipstick", "Blush", "Bronzer & Contour", "Highlighter & Illuminator", "Loose Powder", "Compact",
  "Eye Brow Enhancers", "Eyeliner", "Mascara", "Eye shadow", "Setting Spray",
  "Makeup Remover", "Skincare", "Fragrance", "Tools & Brushes", "Kajal", "Lip Balm",
  "Lip Tint", "Cleansers & Toners", "Moisturisers", "Serum", "Sunscreen",
  "False Eyelashes", "Makeup Brushes", "Makeup remover & wipes", "Sheet Mask",
  "Sponges & Applicators",
]

export interface HomeBanner {
  id: string
  title: string | null
  subtitle: string | null
  description: string | null
  image_url: string | null
  route: string | null
}

export interface HomeVariant {
  id: string
  price: number
  stock: number
  hex_code: string | null
  discount_type: string
  discount_value: number
  title: string
  image_url: string | null
}

export interface HomeProduct {
  id: string
  name: string
  slug: string
  base_price: number | null
  thumbnail_url: string | null
  brand: string
  tag?: string | null
  discount_type: string
  discount_value: number
  has_variants: boolean
  status: string
  category_id: string | null
  outOfStock?: boolean
  product_categories?: { category_id: string }[]
  product_variants: HomeVariant[]
}

export interface HomeCategory {
  id: string
  name: string
  slug: string
  image_url: string | null
  parent_id?: string | null
  parent?: { slug: string } | { slug: string }[] | null
}

export interface HomeShowcaseItem {
  id: string
  title: string
  subtitle: string | null
  image_url: string
  link_url: string | null
}

interface ProductCategoryThumbRow {
  category_id: string
  products?: { thumbnail_url?: string | null } | { thumbnail_url?: string | null }[] | null
}

function createAnonReader() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (url, init) =>
          fetch(url, {
            ...init,
            signal: AbortSignal.timeout(20_000),
            cache: "no-store",
          }),
      },
    }
  )
}

function normalizeProducts(rows: unknown): HomeProduct[] {
  return ((rows || []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id || ""),
    name: String(row.name || ""),
    slug: String(row.slug || ""),
    base_price: row.base_price == null ? null : Number(row.base_price),
    thumbnail_url: (row.thumbnail_url as string | null) ?? null,
    brand: String(row.brand || ""),
    tag: (row.tag as string | null | undefined) ?? null,
    discount_type: String(row.discount_type || "none"),
    discount_value: Number(row.discount_value || 0),
    has_variants: Boolean(row.has_variants),
    status: String(row.status || "active"),
    category_id: (row.category_id as string | null) ?? null,
    product_categories: (row.product_categories as { category_id: string }[] | undefined) || [],
    product_variants: ((row.product_variants as Array<Record<string, unknown>> | undefined) || []).map((v) => ({
      id: String(v.id || ""),
      price: Number(v.price || 0),
      stock: Number(v.stock || 0),
      hex_code: (v.hex_code as string | null) ?? null,
      discount_type: String(v.discount_type || "none"),
      discount_value: Number(v.discount_value || 0),
      title: String(v.title || ""),
      image_url: (v.image_url as string | null) ?? null,
    })),
  }))
}

async function fetchHomePageData() {
  const supabase = createAnonReader()

  try {
    const [
      bannersRes,
      catDataRes,
      prodDataRes,
      kikoProdDataRes,
      parentCatDataRes,
      showcaseItemsRes,
      childrenDataRes,
      funSizeCatRes,
      promoSectionsRes,
      promoTilesRes,
    ] = await Promise.all([
      supabase.from("hero_banners").select("id, image_url, subtitle, title, description, route").eq("is_active", true).order("position").limit(5),
      supabase.from("categories").select("id, name, slug, image_url, parent:parent_id(slug)").eq("is_active", true).not("parent_id", "is", null).order("name"),
      supabase.from("products").select("id, name, slug, base_price, thumbnail_url, brand, tag, discount_type, discount_value, has_variants, status, category_id, product_categories(category_id), product_variants(id, price, stock, hex_code, discount_type, discount_value, title, image_url)").eq("status", "active").order("created_at", { ascending: false }).limit(50),
      supabase.from("products").select("id, name, slug, base_price, thumbnail_url, brand, tag, discount_type, discount_value, has_variants, status, category_id, product_categories(category_id), product_variants(id, price, stock, hex_code, discount_type, discount_value, title, image_url)").eq("status", "active").ilike("brand", "%kiko%").limit(20),
      supabase.from("categories").select("id, name, slug, image_url").eq("is_active", true).is("parent_id", null).order("name"),
      supabase.from("showcase_items").select("id, title, subtitle, image_url, link_url").eq("is_active", true).order("position", { ascending: true }),
      supabase.from("categories").select("id, parent_id").eq("is_active", true).not("parent_id", "is", null),
      supabase.from("categories").select("id").eq("is_active", true).eq("slug", "fun-size").maybeSingle(),
      supabase.from("home_promo_sections").select("id, eyebrow, title, subtitle, position, is_active, starts_at, ends_at, design, created_at").eq("is_active", true).order("position", { ascending: true }),
      supabase.from("home_promo_tiles").select("id, section_id, image_url, offer_badge, title, subtitle, link_url, position, is_active, design, created_at").eq("is_active", true).order("position", { ascending: true }),
    ])

    const banners = (bannersRes.data || []) as HomeBanner[]
    const catData = (catDataRes.data || []) as unknown as HomeCategory[]
    const prodData = normalizeProducts(prodDataRes.data)
    const kikoProdData = normalizeProducts(kikoProdDataRes.data)
    const parentCatData = (parentCatDataRes.data || []) as unknown as HomeCategory[]
    const showcaseItems = (showcaseItemsRes.data || []) as HomeShowcaseItem[]
    const childrenData = (childrenDataRes.data || []) as Array<{ id: string; parent_id: string }>

    const inStockProducts = prodData.filter(productInStock).slice(0, 12)
    const categories = catData.filter(
      (b) => !BRAND_BLACKLIST.some((name) => b.name.toLowerCase() === name.toLowerCase())
    )

    const kikoProducts = kikoProdData
      .filter(productInStock)
      .map((p) => {
        const discountPct = Math.max(
          0,
          ...p.product_variants.map((v) => {
            const base = Number(v.price) || 0
            if (base <= 0) return 0
            const dt = v.discount_type || p.discount_type || "none"
            const dv = Number(v.discount_value || p.discount_value || 0)
            if (dt === "percentage" && dv > 0) return dv
            if ((dt === "fixed" || dt === "amount") && dv > 0) return Math.round((dv / base) * 100)
            return 0
          })
        )
        return { ...p, outOfStock: false, _discountPct: discountPct }
      })
      .sort((a, b) => b._discountPct - a._discountPct)

    const parents = parentCatData.filter((c) => c.slug !== "essentials" && c.slug !== "exclusive")
    const parentIds = parents.map((c) => c.id)

    const childMap: Record<string, string[]> = {}
    for (const c of childrenData) {
      if (parentIds.includes(c.parent_id)) {
        if (!childMap[c.parent_id]) childMap[c.parent_id] = []
        childMap[c.parent_id].push(c.id)
      }
    }

    const allCatIds = [...parentIds, ...Object.values(childMap).flat()]

    const [pcRes, funJunctionRes] = await Promise.all([
      allCatIds.length > 0
        ? supabase.from("product_categories").select("category_id, products(thumbnail_url)").in("category_id", allCatIds).limit(500)
        : Promise.resolve({ data: null }),
      funSizeCatRes?.data?.id
        ? supabase.from("product_categories").select("product_id").eq("category_id", funSizeCatRes.data.id).limit(40)
        : Promise.resolve({ data: null }),
    ])

    const shelfProducts: Record<string, string[]> = {}
    if (allCatIds.length > 0) {
      const byCat: Record<string, string[]> = {}
      const pcRows = (pcRes.data || []) as ProductCategoryThumbRow[]
      for (const r of pcRows) {
        const cid = r.category_id
        const products = Array.isArray(r.products) ? r.products : r.products ? [r.products] : []
        for (const p of products) {
          const thumb = p?.thumbnail_url
          if (thumb) {
            if (!byCat[cid]) byCat[cid] = []
            if (!byCat[cid].includes(thumb)) byCat[cid].push(thumb)
          }
        }
      }
      for (const pid of parentIds) {
        const thumbs = [...(byCat[pid] || [])]
        for (const cid of childMap[pid] || []) {
          if (thumbs.length >= 3) break
          for (const t of byCat[cid] || []) {
            if (!thumbs.includes(t)) thumbs.push(t)
          }
        }
        if (thumbs.length > 0) shelfProducts[pid] = thumbs.slice(0, 3)
      }

      const missing = parents.filter((c) => !shelfProducts[c.id])
      if (missing.length > 0) {
        const { data: fallback } = await supabase
          .from("product_categories")
          .select("category_id, products(thumbnail_url)")
          .in("category_id", missing.map((c) => c.id))
          .limit(100)
        const fb: Record<string, string[]> = {}
        const fbRows = (fallback || []) as ProductCategoryThumbRow[]
        for (const r of fbRows) {
          const products = Array.isArray(r.products) ? r.products : r.products ? [r.products] : []
          for (const p of products) {
            const thumb = p?.thumbnail_url
            if (thumb) {
              if (!fb[r.category_id]) fb[r.category_id] = []
              if (!fb[r.category_id].includes(thumb)) fb[r.category_id].push(thumb)
            }
          }
        }
        for (const c of missing) {
          if (fb[c.id]?.length) shelfProducts[c.id] = fb[c.id].slice(0, 3)
        }
      }
    }

    let funSizeProducts: HomeProduct[] = []
    const funIds = ((funJunctionRes.data || []) as Array<{ product_id: string }>).map((j) => j.product_id)
    if (funIds.length > 0) {
      const { data: funProds } = await supabase
        .from("products")
        .select("id, name, slug, base_price, thumbnail_url, brand, tag, discount_type, discount_value, has_variants, status, category_id, product_categories(category_id), product_variants(id, price, stock, hex_code, discount_type, discount_value, title, image_url)")
        .eq("status", "active")
        .in("id", funIds)
      funSizeProducts = normalizeProducts(funProds).filter(productInStock)
    }

    const promoSections = groupHomePromoSections(
      (promoSectionsRes?.data || []) as HomePromoSection[],
      (promoTilesRes?.data || []) as HomePromoTile[]
    )

    return {
      banner: banners[0] || null,
      categories,
      inStockProducts,
      kikoProducts,
      parentCategories: parentCatData,
      shelfProducts,
      showcaseItems,
      funSizeProducts,
      promoSections,
    }
  } catch {
    return {
      banner: null as HomeBanner | null,
      categories: [] as HomeCategory[],
      inStockProducts: [] as HomeProduct[],
      kikoProducts: [] as HomeProduct[],
      parentCategories: [] as HomeCategory[],
      shelfProducts: {} as Record<string, string[]>,
      showcaseItems: [] as HomeShowcaseItem[],
      funSizeProducts: [] as HomeProduct[],
      promoSections: [],
    }
  }
}

export const getCachedHomeData = unstable_cache(
  fetchHomePageData,
  ["store-home-data-v1", process.env.NEXT_PUBLIC_SUPABASE_URL || ""],
  {
    revalidate: 30,
    tags: ["storefront-discovery-catalog", "store-flash-sales"],
  }
)
