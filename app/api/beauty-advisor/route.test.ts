import { beforeEach, describe, expect, it, vi } from "vitest"
import type { NextRequest } from "next/server"
import { POST } from "./route"

const mocks = vi.hoisted(() => ({
    getUser: vi.fn(),
    profileMaybeSingle: vi.fn(),
    productMaybeSingle: vi.fn(),
    searchStoreCatalog: vi.fn(),
    generateReply: vi.fn(),
}))

vi.mock("@/utils/supabase/server", () => ({
    createClient: vi.fn(async () => ({
        auth: { getUser: mocks.getUser },
        from: (table: string) => ({
            select: () => ({
                eq: () => ({
                    maybeSingle: table === "products" ? mocks.productMaybeSingle : mocks.profileMaybeSingle,
                }),
            }),
        }),
    })),
}))

vi.mock("@/lib/storefront-catalog-server", () => ({
    searchStoreCatalog: mocks.searchStoreCatalog,
}))

vi.mock("@/lib/beauty-advisor", async () => {
    const actual = await vi.importActual<typeof import("@/lib/beauty-advisor")>("@/lib/beauty-advisor")
    return {
        ...actual,
        generateBeautyAdvisorReply: mocks.generateReply,
    }
})

function makeRequest(body: unknown, ip = "198.51.100.1"): NextRequest {
    return new Request("http://localhost/api/beauty-advisor", {
        method: "POST",
        headers: {
            "content-type": "application/json",
            "x-forwarded-for": ip,
        },
        body: JSON.stringify(body),
    }) as unknown as NextRequest
}

describe("POST /api/beauty-advisor", () => {
    beforeEach(() => {
        mocks.getUser.mockReset().mockResolvedValue({ data: { user: null } })
        mocks.profileMaybeSingle.mockReset().mockResolvedValue({ data: null })
        mocks.productMaybeSingle.mockReset().mockResolvedValue({ data: null })
        mocks.searchStoreCatalog.mockReset().mockResolvedValue({
            products: [
                {
                    id: "prod-1",
                    name: "Gentle Gel Cleanser",
                    slug: "gentle-gel-cleanser",
                    brand: "Simple",
                    thumbnail_url: "/cleanser.jpg",
                    created_at: "2026-01-01T00:00:00Z",
                    has_variants: false,
                    base_price: 385,
                    product_categories: [],
                    product_variants: [{ id: "var-1", price: 385, stock: 10, title: "Default" }],
                },
            ],
            total: 1,
            sales: [],
            facets: { brands: [], categories: [] },
            suggestions: [],
            validUntil: Date.now() + 60_000,
        })
        mocks.generateReply.mockReset().mockResolvedValue({
            reply: "Try the Gentle Gel Cleanser at ₹385 for balanced skin.",
            products: [
                {
                    id: "prod-1",
                    variantId: "var-1",
                    name: "Gentle Gel Cleanser",
                    brand: "Simple",
                    categoryId: null,
                    variantTitle: "Default",
                    price: 385,
                    mrp: 385,
                    stock: 10,
                    image: "/cleanser.jpg",
                    url: "/products/prod-1",
                },
            ],
            followUps: ["Add a light moisturizer"],
            source: "gemini",
        })
    })

    it("rejects empty prompts with 400", async () => {
        const res = await POST(makeRequest({ message: "   " }, "198.51.100.2"))
        expect(res.status).toBe(400)
    })

    it("searches live catalog and includes user beauty profile context", async () => {
        mocks.getUser.mockResolvedValue({ data: { user: { id: "user-123" } } })
        mocks.profileMaybeSingle.mockResolvedValue({
            data: { skin_type: "Oily", skin_tone: "Medium · Warm", skin_concerns: ["Acne"] },
        })

        const res = await POST(
            makeRequest({ message: "Cleanser under ₹500", cartSubtotal: 1200 }, "198.51.100.3")
        )
        const json = await res.json()

        expect(res.status).toBe(200)
        expect(json.ok).toBe(true)
        expect(json.products).toHaveLength(1)
        expect(mocks.generateReply).toHaveBeenCalledWith(
            expect.objectContaining({
                beautyProfile: expect.objectContaining({ skinType: "Oily" }),
                cartSubtotal: 1200,
            })
        )
    })

    it("avoids random browse fallback on advice queries and loads focusedProduct when productId is sent", async () => {
        mocks.searchStoreCatalog.mockResolvedValue({
            products: [],
            total: 0,
            sales: [],
            facets: { brands: [], categories: [] },
            suggestions: [],
            validUntil: Date.now() + 60_000,
        })
        mocks.productMaybeSingle.mockResolvedValue({
            data: {
                id: "prod-99",
                name: "Snail Mucin Essence",
                brand: "COSRX",
                description: "Hydrating repair essence for barrier support and bounce.",
                base_price: 1450,
                status: "active",
                product_variants: [{ price: 1450, stock: 7 }],
                product_reviews: [{ rating: 5, comment: "So hydrating!", is_approved: true }],
            },
        })
        mocks.generateReply.mockResolvedValue({
            reply: "Yes, Snail Mucin pairs safely with niacinamide.",
            products: [],
            followUps: ["Should I apply it before moisturizer?"],
            source: "gemini",
        })

        const res = await POST(
            makeRequest(
                {
                    message: "Can I layer niacinamide with this?",
                    productId: "prod-99",
                },
                "198.51.100.4"
            )
        )
        const json = await res.json()

        expect(res.status).toBe(200)
        expect(json.products).toHaveLength(0)
        expect(mocks.searchStoreCatalog).toHaveBeenCalledTimes(1)
        expect(mocks.generateReply).toHaveBeenCalledWith(
            expect.objectContaining({
                intent: expect.objectContaining({ kind: "advice" }),
                candidates: [],
                storeContext: expect.objectContaining({
                    focusedProduct: expect.objectContaining({
                        id: "prod-99",
                        name: "Snail Mucin Essence",
                        brand: "COSRX",
                        price: 1450,
                        stock: 7,
                    }),
                }),
            })
        )
    })

    it("short-circuits off-topic questions at zero catalog or AI cost", async () => {
        const res = await POST(
            makeRequest(
                { message: "Write a JavaScript sorting algorithm please" },
                "198.51.100.5"
            )
        )
        const json = await res.json()

        expect(res.status).toBe(200)
        expect(json.source).toBe("catalog-fallback")
        expect(mocks.searchStoreCatalog).not.toHaveBeenCalled()
        expect(mocks.generateReply).not.toHaveBeenCalled()
    })
})
