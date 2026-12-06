import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import {
    getProductRatingBatched,
    isProductWishlistedBatched,
    resetProductCardBatchCaches,
} from "./product-card-batch"

describe("product card query batching", () => {
    beforeEach(() => {
        resetProductCardBatchCaches()
    })

    it("coalesces concurrent auth + wishlist lookups across cards into one query", async () => {
        const getUser = vi.fn().mockResolvedValue({ data: { user: { id: "u1" } } })
        const wishlistEq = vi.fn().mockResolvedValue({
            data: [{ product_id: "p1" }, { product_id: "p3" }],
        })
        const supabase = {
            auth: { getUser },
            from: () => ({
                select: () => ({ eq: wishlistEq }),
            }),
        } as unknown as SupabaseClient

        const [r1, r2, r3] = await Promise.all([
            isProductWishlistedBatched(supabase, "p1"),
            isProductWishlistedBatched(supabase, "p2"),
            isProductWishlistedBatched(supabase, "p3"),
        ])

        expect([r1, r2, r3]).toEqual([true, false, true])
        expect(getUser).toHaveBeenCalledTimes(1)
        expect(wishlistEq).toHaveBeenCalledTimes(1)
    })

    it("batches concurrent product rating lookups into a single .in() query", async () => {
        const inFn = vi.fn().mockResolvedValue({
            data: [
                { product_id: "p1", rating: 5 },
                { product_id: "p1", rating: 4 },
                { product_id: "p2", rating: 3 },
            ],
        })
        const supabase = {
            from: () => ({
                select: () => ({
                    eq: () => ({
                        in: inFn,
                    }),
                }),
            }),
        } as unknown as SupabaseClient

        const [avg1, avg2, avg3] = await Promise.all([
            getProductRatingBatched(supabase, "p1"),
            getProductRatingBatched(supabase, "p2"),
            getProductRatingBatched(supabase, "p3"),
        ])

        expect([avg1, avg2, avg3]).toEqual([4.5, 3, 0])
        expect(inFn).toHaveBeenCalledTimes(1)
        expect(inFn).toHaveBeenCalledWith("product_id", ["p1", "p2", "p3"])
    })
})
