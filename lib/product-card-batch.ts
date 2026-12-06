import type { SupabaseClient } from "@supabase/supabase-js"
import { isInGuestWishlist } from "@/lib/guest-wishlist"

type WishlistCacheEntry = {
    userId: string | null
    productIds: Set<string>
    expiresAt: number
}

const WISHLIST_TTL_MS = 10_000
const RATING_TTL_MS = 60_000
const RATING_CHUNK_SIZE = 100

let wishlistCache: WishlistCacheEntry | null = null
let wishlistInFlight: Promise<WishlistCacheEntry> | null = null

const ratingCache = new Map<string, { value: number; expiresAt: number }>()
let pendingRatingIds = new Map<string, Array<(rating: number) => void>>()
let pendingRatingClient: SupabaseClient | null = null
let flushScheduled = false

export function invalidateWishlistBatchCache(): void {
    wishlistCache = null
    wishlistInFlight = null
}

export function resetProductCardBatchCaches(): void {
    wishlistCache = null
    wishlistInFlight = null
    ratingCache.clear()
    pendingRatingIds.clear()
    pendingRatingClient = null
    flushScheduled = false
}

export async function isProductWishlistedBatched(
    supabase: SupabaseClient,
    productId: string,
): Promise<boolean> {
    const now = Date.now()
    if (wishlistCache && wishlistCache.expiresAt > now) {
        return wishlistCache.userId ? wishlistCache.productIds.has(productId) : isInGuestWishlist(productId)
    }

    if (!wishlistInFlight) {
        wishlistInFlight = (async (): Promise<WishlistCacheEntry> => {
            try {
                const { data: { user } } = await supabase.auth.getUser()
                if (!user?.id) {
                    const entry: WishlistCacheEntry = {
                        userId: null,
                        productIds: new Set<string>(),
                        expiresAt: Date.now() + WISHLIST_TTL_MS,
                    }
                    wishlistCache = entry
                    return entry
                }

                const { data } = await supabase
                    .from("wishlist")
                    .select("product_id")
                    .eq("user_id", user.id)

                const entry: WishlistCacheEntry = {
                    userId: user.id,
                    productIds: new Set(
                        ((data || []) as Array<{ product_id?: string | null }>)
                            .map((row) => row.product_id)
                            .filter((id): id is string => Boolean(id))
                    ),
                    expiresAt: Date.now() + WISHLIST_TTL_MS,
                }
                wishlistCache = entry
                return entry
            } catch {
                return { userId: null, productIds: new Set<string>(), expiresAt: 0 }
            } finally {
                wishlistInFlight = null
            }
        })()
    }

    const resolved = await wishlistInFlight
    if (!resolved.userId) return isInGuestWishlist(productId)
    return resolved.productIds.has(productId)
}

async function flushRatingQueue() {
    flushScheduled = false
    const entries = pendingRatingIds
    const client = pendingRatingClient
    pendingRatingIds = new Map()
    pendingRatingClient = null

    if (!client || entries.size === 0) return

    const ids = [...entries.keys()]
    for (let i = 0; i < ids.length; i += RATING_CHUNK_SIZE) {
        const chunk = ids.slice(i, i + RATING_CHUNK_SIZE)
        const averages = new Map<string, number>()

        try {
            const { data } = await client
                .from("product_reviews")
                .select("product_id, rating")
                .eq("is_approved", true)
                .in("product_id", chunk)

            const totals = new Map<string, { sum: number; count: number }>()
            for (const row of (data || []) as Array<{ product_id?: string | null; rating?: number | null }>) {
                const pid = row.product_id
                const rating = Number(row.rating)
                if (!pid || !Number.isFinite(rating)) continue
                const prev = totals.get(pid) || { sum: 0, count: 0 }
                prev.sum += rating
                prev.count += 1
                totals.set(pid, prev)
            }
            for (const [pid, { sum, count }] of totals) {
                averages.set(pid, Math.round((sum / count) * 10) / 10)
            }
        } catch {
            // Leave averages empty on transient errors / isolated test mocks
        }

        const expiresAt = Date.now() + RATING_TTL_MS
        for (const pid of chunk) {
            const avg = averages.get(pid) ?? 0
            ratingCache.set(pid, { value: avg, expiresAt })
            for (const resolve of entries.get(pid) || []) {
                resolve(avg)
            }
        }
    }
}

export function getProductRatingBatched(
    supabase: SupabaseClient,
    productId: string,
): Promise<number> {
    const cached = ratingCache.get(productId)
    if (cached && cached.expiresAt > Date.now()) {
        return Promise.resolve(cached.value)
    }

    return new Promise((resolve) => {
        const list = pendingRatingIds.get(productId) || []
        list.push(resolve)
        pendingRatingIds.set(productId, list)
        pendingRatingClient = supabase

        if (!flushScheduled) {
            flushScheduled = true
            queueMicrotask(() => {
                void flushRatingQueue()
            })
        }
    })
}
