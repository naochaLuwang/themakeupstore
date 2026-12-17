import type { Metadata } from "next"
import CartClient from "./cart-client"
import { getActivePromos } from "@/app/actions/promo"
import { getCartTopUpCandidates } from "@/app/actions/cart-topups"
import { getLatestReorderSummary } from "@/app/actions/reorder"

export const metadata: Metadata = {
    title: "Shopping Cart",
    description: "Review your beauty bag, apply coupons, and proceed to checkout at THE MAKEUP STORE WANGKHEI.",
}

export const dynamic = "force-dynamic"

export default async function CartPage() {
    const [initialPromos, initialTopUpCandidates, initialLatestOrder] = await Promise.all([
        getActivePromos().catch(() => []),
        getCartTopUpCandidates().catch(() => []),
        getLatestReorderSummary().catch(() => null),
    ])

    return (
        <CartClient
            initialPromos={initialPromos}
            initialTopUpCandidates={initialTopUpCandidates}
            initialLatestOrder={initialLatestOrder}
        />
    )
}
