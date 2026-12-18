import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { normalizeBarcode } from "@/lib/barcodes"
import {
    getTrustedClientIp,
    rateLimitDistributed,
    tooManyRequestsResponse,
} from "@/lib/rate-limit"

const barcodeLookupLimiter = rateLimitDistributed("products-barcode", {
    windowMs: 60_000,
    max: 60,
})

interface JoinedProductRow {
    id: string
    name: string
    brand: string | null
    slug: string | null
    thumbnail_url: string | null
    status: string
    has_variants: boolean | null
    category_id: string | null
    base_price: number | null
    discount_type: string | null
    discount_value: number | null
    product_categories?: {
        category_id: string
        categories?: { name?: string | null; slug?: string | null } | Array<{ name?: string | null; slug?: string | null }> | null
    }[] | null
}

export async function GET(request: Request) {
    const limit = await barcodeLookupLimiter.check(getTrustedClientIp(request))
    if (!limit.success) {
        return tooManyRequestsResponse(limit.retryAfterSeconds)
    }

    const rawCode = new URL(request.url).searchParams.get("code")
    let normalized: string | null = null
    try {
        normalized = normalizeBarcode(rawCode)
    } catch (err: unknown) {
        return NextResponse.json(
            { error: err instanceof Error ? err.message : "Invalid barcode format." },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        )
    }

    if (!normalized) {
        return NextResponse.json(
            { error: "Barcode is required." },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        )
    }

    try {
        const db = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
            {
                auth: { persistSession: false, autoRefreshToken: false },
                global: {
                    fetch: (url, init) =>
                        fetch(url, {
                            ...init,
                            signal: AbortSignal.timeout(10_000),
                            cache: "no-store",
                        }),
                },
            }
        )

        const { data, error } = await db
            .from("product_variants")
            .select(
                "id, product_id, title, price, stock, hex_code, image_url, is_default, discount_type, discount_value, products!inner(id, name, brand, slug, thumbnail_url, status, has_variants, category_id, base_price, discount_type, discount_value, product_categories(category_id, categories(name, slug)))"
            )
            .eq("barcode", normalized)
            .eq("products.status", "active")
            .maybeSingle()

        if (error) {
            return NextResponse.json(
                { error: "Unable to look up barcode right now. Please try again." },
                { status: 503, headers: { "Cache-Control": "no-store" } }
            )
        }

        if (!data) {
            return NextResponse.json(
                { found: false, code: normalized },
                { status: 200, headers: { "Cache-Control": "public, max-age=10" } }
            )
        }

        const rawProduct = data.products as unknown as JoinedProductRow | JoinedProductRow[]
        const product = Array.isArray(rawProduct) ? rawProduct[0] : rawProduct

        if (!product || product.status !== "active") {
            return NextResponse.json(
                { found: false, code: normalized },
                { status: 200, headers: { "Cache-Control": "public, max-age=10" } }
            )
        }

        const url = product.has_variants
            ? `/products/${product.id}?variant=${encodeURIComponent(data.id)}`
            : `/products/${product.id}`
        const categoryIds = Array.from(
            new Set(
                [
                    product.category_id,
                    ...(product.product_categories || []).map((c) => c.category_id),
                ].filter((id): id is string => Boolean(id))
            )
        )
        const categoryTokens = Array.from(
            new Set(
                (product.product_categories || []).flatMap((pc) => {
                    const cat = Array.isArray(pc.categories) ? pc.categories[0] : pc.categories
                    return [cat?.name, cat?.slug].filter((v): v is string => Boolean(v))
                })
            )
        )

        return NextResponse.json(
            {
                found: true,
                code: normalized,
                url,
                product: {
                    id: product.id,
                    name: product.name,
                    brand: product.brand,
                    slug: product.slug,
                    thumbnail_url: data.image_url || product.thumbnail_url,
                    has_variants: Boolean(product.has_variants),
                    category_id: product.category_id,
                    category_ids: categoryIds,
                    category_tokens: categoryTokens,
                    discount_type: product.discount_type,
                    discount_value: product.discount_value,
                },
                variant: {
                    id: data.id,
                    title: data.title,
                    price: data.price,
                    stock: data.stock,
                    hex_code: data.hex_code,
                    image_url: data.image_url,
                    discount_type: data.discount_type,
                    discount_value: data.discount_value,
                },
            },
            {
                status: 200,
                headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=60" },
            }
        )
    } catch {
        return NextResponse.json(
            { error: "Unable to look up barcode right now. Please try again." },
            { status: 503, headers: { "Cache-Control": "no-store" } }
        )
    }
}
