"use client"

import { useEffect, useState, useCallback } from "react"
import { createClient } from "@/utils/supabase/client"
import { Heart } from "lucide-react"
import Link from "next/link"
import { getGuestWishlistIds } from "@/lib/guest-wishlist"

export function WishlistCounter({ initialCount, userId }: { initialCount: number, userId: string | undefined }) {
    const [count, setCount] = useState(initialCount)
    const supabase = createClient()

    const updateCount = useCallback(async () => {
        if (!userId) {
            setCount(getGuestWishlistIds().length)
            return
        }
        const { count: freshCount } = await supabase
            .from('wishlist')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', userId)

        setCount(freshCount || 0)
    }, [userId, supabase])

    useEffect(() => {
        if (!userId) {
            queueMicrotask(() => setCount(getGuestWishlistIds().length))
        }
        window.addEventListener("wishlist-updated", updateCount)
        return () => window.removeEventListener("wishlist-updated", updateCount)
    }, [updateCount, userId])

    return (
        <Link href="/profile/wishlist" aria-label={count ? `Wishlist, ${count} items` : 'Wishlist'} className="relative h-10 w-10 justify-center flex items-center rounded-full border border-slate-200">
            <Heart className="w-5 h-5 text-red-500 fill-red-500" />
            {count > 0 && (
                <span className="absolute top-0 right-0 bg-primary text-white text-[10px] rounded-full h-4 w-4 flex items-center justify-center font-bold">
                    {count}
                </span>
            )}
        </Link>
    )
}
