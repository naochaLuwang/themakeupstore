import type { Metadata } from "next"
import { createClient } from "@/utils/supabase/server"
import { notFound } from "next/navigation"
import ProductClient from "./product-client"
import { readCurrentSessionUserTier } from "@/lib/loyalty-tier-server"
import { getProductQuestions } from "@/app/actions/product-qa"
import { cachedPromotionDefinitions } from "@/lib/promotion-cache"
import { cachedFlashSales } from "@/lib/flash-sale-cache"
import { readStoreCategories } from "@/lib/storefront-catalog-server"
import type { BeautyProfileData } from "@/lib/beauty-profile"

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

interface ProductDetailRow {
    id: string
    name: string
    brand?: string | null
    category_id?: string | null
    thumbnail_url?: string | null
    image_urls?: string[] | null
    product_images?: ProductDetailImage[] | null
    product_categories?: ProductCategoryLink[] | null
    [key: string]: unknown
}

function isRuleWindowActive(rule: { starts_at?: string | null; expires_at?: string | null }, nowMs: number) {
    if (rule.starts_at && Date.parse(rule.starts_at) > nowMs) return false
    if (rule.expires_at && Date.parse(rule.expires_at) <= nowMs) return false
    return true
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const { id } = await params
    return { title: `Product ${id.slice(0, 8)}`, description: "View product details" }
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const supabase = await createClient()

    const [
        productRes,
        promoDefs,
        allFlashSales,
        allCategories,
        initialUserTier,
        initialQuestions,
        beautyProfile,
    ] = await Promise.all([
        supabase
            .from("products")
            .select(`
                *,
                product_categories(category_id, category:category_id(slug, name)),
                product_images(*),
                product_variants(*, variant_images(*)),
                product_reviews(id, rating, title, comment, created_at, user_name, is_approved, is_verified, variant_title, photo_urls, helpful_count)
            `)
            .eq("status", "active")
            .eq("id", id)
            .eq("product_reviews.is_approved", true)
            .order("created_at", { foreignTable: "product_reviews", ascending: false })
            .single()
            .then((r) => r, () => ({ data: null, error: true })),
        cachedPromotionDefinitions().catch(() => ({ bxgyRules: [], giftRules: [] })),
        cachedFlashSales().catch(() => []),
        readStoreCategories().catch(() => []),
        readCurrentSessionUserTier().catch(() => null),
        getProductQuestions(id).catch(() => []),
        (async (): Promise<BeautyProfileData | null> => {
            try {
                const { data: { user } } = await supabase.auth.getUser()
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

    return (
        <ProductClient
            key={id}
            initialProduct={initialProduct}
            activeBXGY={activeBXGY}
            activeGift={activeGift}
            initialFlashSales={allFlashSales || []}
            initialUserTier={initialUserTier}
            brandLink={brandLink}
            initialQuestions={initialQuestions}
            initialBeautyProfile={beautyProfile}
        />
    )
}
