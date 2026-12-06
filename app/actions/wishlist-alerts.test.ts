import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    authClient: vi.fn(),
    adminClient: vi.fn(),
    readTier: vi.fn(),
}))

vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.authClient }))
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: mocks.adminClient }))
vi.mock("@/lib/loyalty-tier-server", () => ({ readCurrentSessionUserTier: mocks.readTier }))

import { syncWishlistPriceAlerts } from "./wishlist-alerts"

describe("wishlist price-drop alerts", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.readTier.mockResolvedValue("silver")
    })

    it("records a promo notification once per 24h for discounted wishlist products", async () => {
        mocks.authClient.mockResolvedValue({
            auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
        })
        const insert = vi.fn().mockResolvedValue({ error: null })
        mocks.adminClient.mockResolvedValue({
            from: (table: string) => {
                if (table === "wishlist") {
                    return {
                        select: () => ({
                            eq: async () => ({
                                data: [
                                    {
                                        product: {
                                            id: "p1",
                                            name: "Velvet Lip Tint",
                                            status: "active",
                                            base_price: 1000,
                                            discount_type: "percentage",
                                            discount_value: 25,
                                            brand: "Milani",
                                            category_id: "cat1",
                                            product_categories: [],
                                            product_variants: [{ id: "v1", price: 1000, stock: 5, discount_type: "percentage", discount_value: 25 }],
                                        },
                                    },
                                ],
                            }),
                        }),
                    }
                }
                if (table === "flash_sales") {
                    return {
                        select: () => ({
                            eq: () => ({
                                gt: async () => ({ data: [] }),
                            }),
                        }),
                    }
                }
                return {
                    select: () => ({
                        eq: () => ({
                            eq: () => ({
                                gte: async () => ({ data: [] }),
                            }),
                        }),
                    }),
                    insert,
                }
            },
        })

        const res = await syncWishlistPriceAlerts()
        expect(res.created).toBe(1)
        expect(insert).toHaveBeenCalledWith([
            expect.objectContaining({
                user_id: "u1",
                type: "promo",
                link_url: "/products/p1",
            }),
        ])
    })
})
