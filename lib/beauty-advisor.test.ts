import { afterEach, describe, expect, it, vi } from "vitest"
import {
    buildAdvisorCandidates,
    buildCatalogFallbackReply,
    buildContextSummaryLabel,
    buildContextualFollowUps,
    extractAdvisorSearchIntent,
    generateBeautyAdvisorReply,
} from "./beauty-advisor"
import type { CatalogProduct } from "./storefront-catalog"

const sampleProducts: CatalogProduct[] = [
    {
        id: "p1",
        name: "Niacinamide 10% Serum",
        slug: "niacinamide-serum",
        brand: "Minimalist",
        category_id: "cat-skin",
        thumbnail_url: "/serum.jpg",
        created_at: "2026-01-01T00:00:00Z",
        has_variants: false,
        base_price: 599,
        product_categories: [],
        product_variants: [{ id: "v1", price: 599, stock: 8, title: "Default" }],
    },
    {
        id: "p2",
        name: "Luxury Lip Cream",
        slug: "luxury-lip-cream",
        brand: "Fenty",
        category_id: "cat-lip",
        thumbnail_url: "/lip.jpg",
        created_at: "2026-01-01T00:00:00Z",
        has_variants: true,
        base_price: 1850,
        product_categories: [],
        product_variants: [
            { id: "v2a", price: 1850, stock: 0, title: "Sold Out Red" },
            { id: "v2b", price: 1850, stock: 4, title: "Velvet Rose" },
        ],
    },
]

describe("beauty-advisor service", () => {
    afterEach(() => {
        vi.unstubAllGlobals()
        vi.unstubAllEnvs()
    })

    it("detects advice/how-to questions separately from product shopping requests", () => {
        expect(extractAdvisorSearchIntent("Can I layer niacinamide and vitamin C?").kind).toBe("advice")
        expect(extractAdvisorSearchIntent("How do I apply sunscreen over makeup?").kind).toBe("advice")
        expect(extractAdvisorSearchIntent("Where is my latest order?").kind).toBe("order")

        const delivery = extractAdvisorSearchIntent("Check delivery for 795008")
        expect(delivery.kind).toBe("delivery")
        expect(delivery.pincode).toBe("795008")

        expect(extractAdvisorSearchIntent("Check my bag for free delivery and offers").kind).toBe("bag")
        expect(extractAdvisorSearchIntent("Oily skin routine under ₹1,500").kind).toBe("routine")
        expect(extractAdvisorSearchIntent("Show me matte lipsticks under ₹800").kind).toBe("product")
    })

    it("does not inject random product cards when Gemini answers a general advice question directly", async () => {
        vi.stubEnv("GEMINI_API_KEY", "test-key")
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => ({
                ok: true,
                status: 200,
                json: async () => ({
                    candidates: [
                        {
                            content: {
                                parts: [
                                    {
                                        text: JSON.stringify({
                                            reply: "Yes, you can layer niacinamide and vitamin C in the same routine—apply vitamin C first on dry skin, wait a minute, then follow with niacinamide.",
                                            recommendedProductIds: [],
                                            followUpPrompts: ["Should I wear SPF after niacinamide?"],
                                        }),
                                    },
                                ],
                            },
                        },
                    ],
                }),
            }))
        )

        const candidates = buildAdvisorCandidates(sampleProducts)
        const result = await generateBeautyAdvisorReply({
            message: "Can I layer niacinamide and vitamin C?",
            candidates,
            intent: { kind: "advice", searchQuery: "niacinamide vitamin", maxPrice: null, pincode: null },
        })

        expect(result.source).toBe("gemini")
        expect(result.reply).toContain("layer niacinamide and vitamin C")
        expect(result.products).toEqual([])
    })

    it("builds in-stock candidates and handles order/delivery/bag fallback answers accurately", () => {
        const candidates = buildAdvisorCandidates(sampleProducts, { maxPrice: 1000 })
        expect(candidates).toHaveLength(1)
        expect(candidates[0].id).toBe("p1")

        const orderRes = buildCatalogFallbackReply(
            [],
            { kind: "order", searchQuery: "", maxPrice: null, pincode: null },
            {
                signedIn: true,
                orders: [
                    {
                        id: "ord-1",
                        code: "MUS-ORD123",
                        status: "ready_for_pickup",
                        total: 1299,
                        orderType: "pickup",
                        href: "/profile/orders/ord-1",
                    },
                ],
            }
        )
        expect(orderRes.orderCard?.code).toBe("MUS-ORD123")
        expect(orderRes.reply).toContain("ready for pickup")
    })

    it("rejects hallucinated product IDs from Gemini and keeps verified store matches", async () => {
        vi.stubEnv("GEMINI_API_KEY", "test-key")
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => ({
                ok: true,
                status: 200,
                json: async () => ({
                    candidates: [
                        {
                            content: {
                                parts: [
                                    {
                                        text: JSON.stringify({
                                            reply: "Niacinamide Serum helps balance oil cleanly.",
                                            recommendedProductIds: ["fake-id", "p1"],
                                            followUpPrompts: ["Show oil-free sunscreens"],
                                        }),
                                    },
                                ],
                            },
                        },
                    ],
                }),
            }))
        )

        const candidates = buildAdvisorCandidates(sampleProducts)
        const result = await generateBeautyAdvisorReply({
            message: "serum for oily skin",
            candidates,
            intent: { kind: "product", searchQuery: "serum oily skin", maxPrice: null, pincode: null },
        })

        expect(result.source).toBe("gemini")
        expect(result.products.map((p) => p.id)).toEqual(["p1"])
    })

    it("fails fast on Gemini 402 billing exhaustion and falls back to Groq when configured", async () => {
        vi.stubEnv("GEMINI_API_KEY", "exhausted-key")
        vi.stubEnv("GROQ_API_KEY", "free-groq-key")
        const fetchMock = vi.fn(async (url: string) => {
            if (String(url).includes("generativelanguage.googleapis.com")) {
                return { ok: false, status: 402, json: async () => ({}) }
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    choices: [
                        {
                            message: {
                                content: JSON.stringify({
                                    reply: "Yes, niacinamide and vitamin C layer well together.",
                                    recommendedProductIds: [],
                                    followUpPrompts: ["Show gentle cleansers"],
                                }),
                            },
                        },
                    ],
                }),
            }
        })
        vi.stubGlobal("fetch", fetchMock)

        const result = await generateBeautyAdvisorReply({
            message: "Can I layer niacinamide and vitamin C?",
            candidates: [],
            intent: { kind: "advice", searchQuery: "", maxPrice: null, pincode: null },
        })

        expect(fetchMock).toHaveBeenCalledTimes(2)
        expect(result.source).toBe("gemini")
        expect(result.reply).toContain("layer well together")
    })

    it("rejects off-topic non-store prompts locally at zero AI token cost and expands skin concern synonyms", async () => {
        vi.stubEnv("GEMINI_API_KEY", "test-key")
        const fetchMock = vi.fn()
        vi.stubGlobal("fetch", fetchMock)

        const offTopic = extractAdvisorSearchIntent("Write a python script for sorting numbers")
        expect(offTopic.kind).toBe("off_topic")

        const reply = await generateBeautyAdvisorReply({
            message: "Write a python script for sorting numbers",
            candidates: [],
            intent: offTopic,
        })
        expect(fetchMock).not.toHaveBeenCalled()
        expect(reply.source).toBe("catalog-fallback")
        expect(reply.reply).toContain("The Makeup Store Wangkhei")

        const acneIntent = extractAdvisorSearchIntent("Recommend something for dark spots")
        expect(acneIntent.searchQuery).toBe("vitamin c niacinamide brightening")
        const emptyConcern = extractAdvisorSearchIntent("What should I use for breakouts?", null)
        expect(emptyConcern.kind).toBe("advice")
    })

    it("builds contextual follow-up prompts and compact context summary labels from bag, products, and profile", () => {
        const bagFollowUps = buildContextualFollowUps({
            intent: { kind: "bag", searchQuery: "", maxPrice: null, pincode: null },
            storeContext: { bag: { itemCount: 1, subtotal: 2400, freeShippingRemaining: 600 } },
        })
        expect(bagFollowUps[0]).toContain("₹750")

        const candidates = buildAdvisorCandidates(sampleProducts)
        const multiProductFollowUps = buildContextualFollowUps({
            intent: { kind: "routine", searchQuery: "serum", maxPrice: null, pincode: null },
            products: [...candidates, { ...candidates[0], id: "p2", price: 599 }],
        })
        expect(multiProductFollowUps).toContain("Compare the top 2 picks for me")

        const summary = buildContextSummaryLabel(
            { skinType: "Oily", skinTone: "Medium", skinConcerns: [] },
            { bag: { itemCount: 1, subtotal: 1200, freeShippingRemaining: 1800 } }
        )
        expect(summary).toBe("Oily skin · ₹1,200 bag")
    })
})
