import { cache } from "react"
import type { Metadata } from "next"
import { createClient } from "@/utils/supabase/server"
import { notFound } from "next/navigation"
import ProductClient from "./product-client"
import { readCurrentSessionUserTier } from "@/lib/loyalty-tier-server"
import { getProductQuestions } from "@/app/actions/product-qa"
import { getPromosForProduct } from "@/app/actions/promo"
import { cachedPromotionDefinitions } from "@/lib/promotion-cache"
import { cachedFlashSales } from "@/lib/flash-sale-cache"
import { readStoreCategories } from "@/lib/storefront-catalog-server"
import { resolveComplementaryCategoryPlan, type RoutinePairingCategory, type RoutinePairingProduct } from "@/lib/routine-pairing"
import { outOfStockLast } from "@/lib/product-stock"
import type { CatalogProduct } from "@/lib/storefront-catalog"
import { rankByBeautyFit, type BeautyProfileData } from "@/lib/beauty-profile"

export interface ProductRecommendationsData {
    similarProducts: CatalogProduct[]
    brandProducts: CatalogProduct[]
}

interface ProductDetailImage {
    position?: number | null
    url?: string | null
    image_url?: string | null
    secure_url?: string | null
}

interface ProductCategoryLink {
    category_id?: string | null
    category?: { slug?: string | null; name?: string | null } | null
}

interface ProductDetailVariant {
    id: string
    price: number
    stock?: number | null
}

interface ProductDetailReview {
    rating: number
}

interface ProductDetailRow {
    id: string
    name: string
    description?: string | null
    base_price?: number | null
    brand?: string | null
    category_id?: string | null
    thumbnail_url?: string | null
    image_urls?: string[] | null
    product_images?: ProductDetailImage[] | null
    product_categories?: ProductCategoryLink[] | null
    product_variants?: ProductDetailVariant[] | null
    product_reviews?: ProductDetailReview[] | null
    [key: string]: unknown
}

function stripMetadataHtml(raw: string | null | undefined): string {
    if (!raw) return ""
    return raw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
}

const getCachedProductDetail = cache(async (id: string) => {
    const supabase = await createClient()
    return supabase
        .from("products")
        .select(`
            *,
            product_categories(category_id, category:category_id(slug, name)),
            product_images(*),
            product_variants(*, variant_images(*)),
            product_reviews(id, rating, title, comment, created_at, user_name, is_approved, is_verified, variant_title, reviewer_skin_type, reviewer_skin_tone, photo_urls, helpful_count)
        `)
        .eq("status", "active")
        .eq("id", id)
        .eq("product_reviews.is_approved", true)
        .order("created_at", { foreignTable: "product_reviews", ascending: false })
        .single()
        .then((r) => r, () => ({ data: null, error: true }))
})

function isRuleWindowActive(rule: { starts_at?: string | null; expires_at?: string | null }, nowMs: number) {
    if (rule.starts_at && Date.parse(rule.starts_at) > nowMs) return false
    if (rule.expires_at && Date.parse(rule.expires_at) <= nowMs) return false
    return true
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const { id } = await params
    const res = await getCachedProductDetail(id)
    const product = res?.data as ProductDetailRow | null
    if (!product) {
        return { title: "Product Not Found | The Makeup Store", description: "View product details" }
    }
    const title = product.brand ? `${product.name} — ${product.brand} | The Makeup Store` : `${product.name} | The Makeup Store`
    const plainDesc = stripMetadataHtml(product.description).slice(0, 160)
    const description = plainDesc || `Shop ${product.name}${product.brand ? ` by ${product.brand}` : ""} at The Makeup Store.`
    const primaryImage =
        product.thumbnail_url ||
        product.product_images?.find((img) => img.url || img.image_url || img.secure_url)?.url ||
        product.image_urls?.[0] ||
        null

    return {
        title,
        description,
        openGraph: {
            title,
            description,
            type: "website",
            ...(primaryImage ? { images: [{ url: primaryImage, alt: product.name }] } : {}),
        },
    }
}

async function loadProductRecommendations(
    supabase: Awaited<ReturnType<typeof createClient>>,
    id: string,
    productBrand: string | null | undefined,
    productCategoryIds: string[],
    allCategories: RoutinePairingCategory[],
    beautyProfile: BeautyProfileData | null
): Promise<ProductRecommendationsData> {
    const RECS_SELECT = "id, name, slug, created_at, base_price, thumbnail_url, brand, category_id, tag, discount_type, discount_value, has_variants, status, skin_types, fragrance_free, product_categories(category_id), product_variants(id, price, stock, discount_type, discount_value, hex_code, title, image_url)"
    const catSet = new Set(productCategoryIds)
    const matchedCats = allCategories.filter((c) => catSet.has(c.id))
    const subCats = matchedCats.filter((c) => c.parent_id)
    let targetCatIds: string[]
    if (subCats.length > 0) {
        targetCatIds = subCats.map((c) => c.id)
    } else {
        const parentIds = new Set(matchedCats.filter((c) => !c.parent_id).map((c) => c.id))
        targetCatIds = [
            ...parentIds,
            ...allCategories.filter((c) => c.parent_id && parentIds.has(c.parent_id)).map((c) => c.id),
        ]
    }
    targetCatIds = [...new Set(targetCatIds)]

    const [catProductRows, brandRows] = await Promise.all([
        targetCatIds.length > 0
            ? supabase
                  .from("product_categories")
                  .select("product_id")
                  .in("category_id", targetCatIds)
                  .neq("product_id", id)
                  .limit(120)
                  .then((r) => (r.data || []) as Array<{ product_id: string }>, () => [])
            : Promise.resolve([]),
        productBrand
            ? supabase
                  .from("products")
                  .select(RECS_SELECT)
                  .eq("status", "active")
                  .eq("brand", productBrand)
                  .neq("id", id)
                  .limit(40)
                  .then((r) => (r.data || []) as CatalogProduct[], () => [])
            : Promise.resolve([]),
    ])

    let similarRows: CatalogProduct[] = []
    const similarIds = [...new Set(catProductRows.map((row) => row.product_id).filter(Boolean))].slice(0, 60)
    if (similarIds.length > 0) {
        similarRows = await supabase
            .from("products")
            .select(RECS_SELECT)
            .eq("status", "active")
            .in("id", similarIds)
            .not("thumbnail_url", "is", null)
            .limit(40)
            .then((r) => (r.data || []) as CatalogProduct[], () => [])
    }

    return {
        similarProducts: outOfStockLast(rankByBeautyFit(similarRows.filter((p) => p.thumbnail_url), beautyProfile)).slice(0, 10),
        brandProducts: outOfStockLast(rankByBeautyFit(brandRows, beautyProfile)).slice(0, 10),
    }
}

async function loadRoutinePairCandidates(
    supabase: Awaited<ReturnType<typeof createClient>>,
    id: string,
    productName: string,
    productBrand: string | null | undefined,
    productCategoryIds: string[],
    allCategories: RoutinePairingCategory[]
): Promise<RoutinePairingProduct[]> {
    const PAIR_SELECT = "id, name, slug, brand, category_id, thumbnail_url, description, tag, discount_type, discount_value, product_categories(category_id), product_variants(id, title, price, stock, is_default, discount_type, discount_value, image_url)"
    const { targetCategoryIds, excludedCategoryIds } = resolveComplementaryCategoryPlan(productCategoryIds, allCategories, productName)

    const [directPairRes, junctionCatRes, brandPairRes] = await Promise.all([
        targetCategoryIds.length > 0
            ? supabase.from("products").select(PAIR_SELECT).eq("status", "active").neq("id", id).in("category_id", targetCategoryIds).limit(30).then((r) => r.data || [], () => [])
            : Promise.resolve([]),
        targetCategoryIds.length > 0
            ? supabase.from("product_categories").select("product_id").in("category_id", targetCategoryIds).neq("product_id", id).limit(60).then((r) => r.data || [], () => [])
            : Promise.resolve([]),
        productBrand
            ? supabase.from("products").select(PAIR_SELECT).eq("status", "active").eq("brand", productBrand).neq("id", id).limit(25).then((r) => r.data || [], () => [])
            : Promise.resolve([]),
    ])

    const seenPairIds = new Set<string>()
    const initialPairCandidates: RoutinePairingProduct[] = []
    for (const row of [...(brandPairRes as RoutinePairingProduct[]), ...(directPairRes as RoutinePairingProduct[])]) {
        if (!row?.id || seenPairIds.has(row.id)) continue
        seenPairIds.add(row.id)
        initialPairCandidates.push(row)
    }

    const extraJunctionIds = [...new Set((junctionCatRes as { product_id?: string }[]).map((r) => r.product_id).filter((pid): pid is string => Boolean(pid && !seenPairIds.has(pid))))].slice(0, 30)
    if (extraJunctionIds.length > 0) {
        const junctionProducts = await supabase.from("products").select(PAIR_SELECT).eq("status", "active").in("id", extraJunctionIds).limit(30).then((r) => r.data || [], () => [])
        for (const row of junctionProducts as RoutinePairingProduct[]) {
            if (!row?.id || seenPairIds.has(row.id)) continue
            seenPairIds.add(row.id)
            initialPairCandidates.push(row)
        }
    }

    return initialPairCandidates.filter((cand) => {
        const catIds = [cand.category_id, ...(cand.product_categories || []).map((pc) => pc?.category_id)].filter((cid): cid is string => Boolean(cid))
        return catIds.length === 0 || !catIds.some((cid) => excludedCategoryIds.has(cid))
    })
}

export default async function ProductPage({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>
    searchParams?: Promise<{ variant?: string }>
}) {
    const { id } = await params
    const resolvedSearchParams = searchParams ? await searchParams : {}
    const initialVariantId = typeof resolvedSearchParams?.variant === "string" ? resolvedSearchParams.variant : null
    const supabase = await createClient()
    const authUserPromise = supabase.auth.getUser().catch(() => ({ data: { user: null } }))
    // Below-the-fold Q&A streams in via <Suspense> so hero, pricing, swatches, and CTA flush immediately.
    const questionsPromise = getProductQuestions(id).catch(() => [])

    const [
        productRes,
        promoDefs,
        allFlashSales,
        allCategories,
        initialUserTier,
        beautyProfile,
        orderedVariantIds,
    ] = await Promise.all([
        getCachedProductDetail(id),
        cachedPromotionDefinitions().catch(() => ({ bxgyRules: [], giftRules: [] })),
        cachedFlashSales().catch(() => []),
        readStoreCategories().catch(() => []),
        readCurrentSessionUserTier().catch(() => null),
        (async (): Promise<BeautyProfileData | null> => {
            try {
                const { data: { user } } = await authUserPromise
                if (!user) return null
                const { data: prof } = await supabase
                    .from("profiles")
                    .select("skin_type, skin_tone, skin_concerns")
                    .eq("id", user.id)
                    .maybeSingle()
                if (!prof) return null
                return {
                    skinType: prof.skin_type ?? null,
                    skinTone: prof.skin_tone ?? null,
                    skinConcerns: Array.isArray(prof.skin_concerns) ? prof.skin_concerns : [],
                }
            } catch {
                return null
            }
        })(),
        (async (): Promise<string[]> => {
            try {
                const { data: { user } } = await authUserPromise
                if (!user) return []
                const { data: pastItems } = await supabase
                    .from("order_items")
                    .select("product_variant_id, orders!inner(user_id, status)")
                    .eq("product_id", id)
                    .eq("is_gift", false)
                    .eq("orders.user_id", user.id)
                    .neq("orders.status", "cancelled")
                    .not("product_variant_id", "is", null)
                    .limit(50)
                return [
                    ...new Set(
                        (pastItems || [])
                            .map((row: { product_variant_id: string | null }) => row.product_variant_id)
                            .filter((vid): vid is string => Boolean(vid))
                    ),
                ]
            } catch {
                return []
            }
        })(),
    ])

    const data = productRes?.data as ProductDetailRow | null
    if (productRes?.error || !data) notFound()

    let allImages: string[] = []
    const pi = data.product_images
    if (Array.isArray(pi) && pi.length > 0) {
        allImages = [...pi]
            .sort((a, b) => (a.position || 0) - (b.position || 0))
            .map((img) => img.url || img.image_url || img.secure_url)
            .filter((src): src is string => Boolean(src))
    }
    if (allImages.length === 0 && Array.isArray(data.image_urls)) {
        allImages = data.image_urls.filter(Boolean)
    }
    if (allImages.length === 0 && data.thumbnail_url) {
        allImages = [data.thumbnail_url]
    }

    const initialProduct = { ...data, image_urls: allImages }

    const nowMs = new Date().getTime()
    const productId = id
    const productCategoryIds = [
        ...(data.category_id ? [data.category_id] : []),
        ...(data.product_categories || [])
            .map((pc) => pc.category_id)
            .filter((cid): cid is string => Boolean(cid)),
    ]
    const productBrand = data.brand
    const productPromoCodes = await getPromosForProduct(productId, productCategoryIds).catch(() => [])

    const matchedBXGY = promoDefs.bxgyRules.find((rule) => {
        if (!isRuleWindowActive(rule, nowMs)) return false
        if (rule.products.includes(productId)) return true
        if (productCategoryIds.some((cid) => rule.categories.includes(cid))) return true
        if (productBrand && rule.brands.includes(productBrand)) return true
        return false
    }) || null

    const matchedGift = promoDefs.giftRules.find((rule) => {
        if (!isRuleWindowActive(rule, nowMs)) return false
        if (rule.trigger_type === "cart_total") return true
        if (rule.products.includes(productId)) return true
        if (productCategoryIds.some((cid) => rule.categories.includes(cid))) return true
        if (productBrand && rule.brands.includes(productBrand)) return true
        return false
    }) || null

    const activeBXGY = matchedBXGY
        ? {
              ...matchedBXGY,
              buy_products: matchedBXGY.products.map((product_id) => ({ product_id })),
              buy_categories: matchedBXGY.categories.map((category_id) => ({ category_id })),
              buy_brands: matchedBXGY.brands.map((brand) => ({ brand })),
          }
        : null

    let activeGift: Record<string, unknown> | null = null
    if (matchedGift) {
        const [giftProdRes, giftRefRes] = await Promise.all([
            matchedGift.gift_product_id && !matchedGift.gift_product_ref_id
                ? supabase.from("products").select("name, thumbnail_url").eq("id", matchedGift.gift_product_id).maybeSingle()
                : Promise.resolve({ data: null }),
            matchedGift.gift_product_ref_id
                ? supabase.from("gift_products").select("name, images, price, stock").eq("id", matchedGift.gift_product_ref_id).maybeSingle()
                : Promise.resolve({ data: null }),
        ])
        activeGift = {
            ...matchedGift,
            gift_product: giftProdRes.data,
            gift_product_ref: giftRefRes.data,
            qualifying_products: matchedGift.products.map((product_id) => ({ product_id })),
            qualifying_categories: matchedGift.categories.map((category_id) => ({ category_id })),
            qualifying_brands: matchedGift.brands.map((brand) => ({ brand })),
        }
    }

    let brandLink: string | null = null
    if (data.brand && allCategories.length > 0) {
        const lowerBrand = String(data.brand).toLowerCase()
        const catMatch = allCategories.find((c) => c.name.toLowerCase() === lowerBrand)
        if (catMatch) {
            const parentCat = catMatch.parent_id
                ? allCategories.find((c) => c.id === catMatch.parent_id)
                : null
            const parentSlug = parentCat?.slug
            const pathSegment = parentSlug === "exclusive" || parentSlug === "essentials" ? parentSlug : "categories"
            brandLink = `/${pathSegment}/${catMatch.slug}`
        }
    }

    // Stream routine pairing and product recommendations asynchronously instead of blocking hero paint.
    const pairCandidatesPromise = loadRoutinePairCandidates(
        supabase,
        id,
        data.name,
        data.brand,
        productCategoryIds,
        allCategories
    ).catch(() => [])
    const recommendationsPromise = loadProductRecommendations(
        supabase,
        id,
        data.brand,
        productCategoryIds,
        allCategories,
        beautyProfile
    ).catch((): ProductRecommendationsData => ({ similarProducts: [], brandProducts: [] }))

    const variantPrices = (data.product_variants || []).map((v) => Number(v.price)).filter((p) => p > 0)
    const schemaPrice = variantPrices.length > 0 ? Math.min(...variantPrices) : Number(data.base_price || 0)
    const schemaInStock = (data.product_variants || []).some((v) => Number(v.stock ?? 0) > 0)
    const approvedReviews = (data.product_reviews || []).filter((r) => Number(r.rating) > 0)
    const avgRating = approvedReviews.length > 0
        ? Math.round((approvedReviews.reduce((s, r) => s + Number(r.rating), 0) / approvedReviews.length) * 10) / 10
        : 0

    const productJsonLd = {
        "@context": "https://schema.org",
        "@type": "Product",
        name: data.name,
        ...(allImages.length > 0 ? { image: allImages } : {}),
        ...(stripMetadataHtml(data.description) ? { description: stripMetadataHtml(data.description).slice(0, 300) } : {}),
        ...(data.brand ? { brand: { "@type": "Brand", name: data.brand } } : {}),
        sku: data.id,
        ...(schemaPrice > 0
            ? {
                  offers: {
                      "@type": "Offer",
                      priceCurrency: "INR",
                      price: schemaPrice,
                      availability: schemaInStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
                  },
              }
            : {}),
        ...(approvedReviews.length > 0
            ? {
                  aggregateRating: {
                      "@type": "AggregateRating",
                      ratingValue: avgRating,
                      reviewCount: approvedReviews.length,
                  },
              }
            : {}),
    }

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd).replace(/</g, "\\u003c") }}
            />
            <ProductClient
                key={id}
                initialProduct={initialProduct}
                activeBXGY={activeBXGY}
                activeGift={activeGift}
                initialFlashSales={allFlashSales || []}
                initialUserTier={initialUserTier}
                brandLink={brandLink}
                questionsPromise={questionsPromise}
                initialBeautyProfile={beautyProfile}
                pairCandidatesPromise={pairCandidatesPromise}
                recommendationsPromise={recommendationsPromise}
                allCategories={allCategories}
                initialVariantId={initialVariantId}
                orderedVariantIds={orderedVariantIds}
                promoCodes={productPromoCodes}
            />
        </>
    )
}
