import { beforeEach, describe, expect, it, vi } from "vitest"
import { GET } from "./route"

const mocks = vi.hoisted(() => ({
    limitCheck: vi.fn(),
    maybeSingle: vi.fn(),
}))

vi.mock("@/lib/rate-limit", () => ({
    getTrustedClientIp: () => "127.0.0.1",
    rateLimitDistributed: () => ({ check: mocks.limitCheck }),
    tooManyRequestsResponse: (seconds: number) =>
        new Response(JSON.stringify({ error: "Too many requests", retryAfterSeconds: seconds }), {
            status: 429,
        }),
}))

vi.mock("@supabase/supabase-js", () => ({
    createClient: () => ({
        from: () => ({
            select: () => ({
                eq: () => ({
                    eq: () => ({
                        maybeSingle: mocks.maybeSingle,
                    }),
                }),
            }),
        }),
    }),
}))

describe("GET /api/products/barcode", () => {
    beforeEach(() => {
        vi.resetAllMocks()
        mocks.limitCheck.mockResolvedValue({ success: true, remaining: 59, retryAfterSeconds: 60 })
        process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co"
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key"
    })

    it("returns 400 when barcode parameter is missing or malformed", async () => {
        const missing = await GET(new Request("https://store.test/api/products/barcode"))
        expect(missing.status).toBe(400)

        const bad = await GET(new Request("https://store.test/api/products/barcode?code=12"))
        expect(bad.status).toBe(400)
    })

    it("enforces rate limits with 429 responses", async () => {
        mocks.limitCheck.mockResolvedValueOnce({ success: false, remaining: 0, retryAfterSeconds: 30 })
        const res = await GET(
            new Request("https://store.test/api/products/barcode?code=8901030891111")
        )
        expect(res.status).toBe(429)
    })

    it("returns product link with selected variant when barcode matches an active variant product", async () => {
        mocks.maybeSingle.mockResolvedValueOnce({
            data: {
                id: "var-1",
                product_id: "prod-1",
                title: "115 Ivory",
                price: 549,
                stock: 6,
                hex_code: "#f1cfb8",
                image_url: null,
                is_default: false,
                discount_type: "amount",
                discount_value: 50,
                products: {
                    id: "prod-1",
                    name: "Fit Me Matte Foundation",
                    brand: "Maybelline",
                    slug: "fit-me-matte-foundation",
                    thumbnail_url: "https://cdn.test/fitme.jpg",
                    status: "active",
                    has_variants: true,
                    category_id: "cat-1",
                    base_price: null,
                    discount_type: "none",
                    discount_value: 0,
                    product_categories: [{ category_id: "cat-1" }, { category_id: "cat-2" }],
                },
            },
            error: null,
        })

        const res = await GET(
            new Request("https://store.test/api/products/barcode?code=8901030891111")
        )
        expect(res.status).toBe(200)
        const json = await res.json()
        expect(json.found).toBe(true)
        expect(json.url).toBe("/products/prod-1?variant=var-1")
        expect(json.product.name).toBe("Fit Me Matte Foundation")
        expect(json.product.category_ids).toEqual(["cat-1", "cat-2"])
        expect(json.variant.discount_value).toBe(50)
    })

    it("returns found: false cleanly when barcode is not mapped", async () => {
        mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
        const res = await GET(
            new Request("https://store.test/api/products/barcode?code=8901030899999")
        )
        expect(res.status).toBe(200)
        const json = await res.json()
        expect(json).toEqual({ found: false, code: "8901030899999" })
    })
})
