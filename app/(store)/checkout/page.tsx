import type { Metadata } from "next"
import { cookies } from "next/headers"
import { createClient } from "@/utils/supabase/server"
import { redirect } from "next/navigation"
import CheckoutClient from "./checkout-client"
import { getActivePromos } from "@/app/actions/promo"
import { claimGrowthWelcomeAndReferral } from "@/app/actions/growth-rewards"
import { PENDING_REFERRAL_COOKIE } from "@/lib/growth-rewards"
import { readAvailableCheckoutGiftCards, readUserWalletBalance } from "@/lib/gift-cards-server"

export const metadata: Metadata = {
    title: "Checkout",
    description: "Complete your order at THE MAKEUP STORE WANGKHEI.",
}

export default async function CheckoutPage() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
        redirect("/login?next=/checkout")
    }

    const verifiedEmail = user.email && user.email_confirmed_at ? user.email : null
    const cookieStore = await cookies()
    const pendingReferralCode =
        cookieStore.get(PENDING_REFERRAL_COOKIE)?.value ||
        (typeof user.user_metadata?.referral_code === "string" ? user.user_metadata.referral_code : null)

    // Ensure referral signups have their personal welcome coupon created before reading promos
    if (pendingReferralCode) {
        await claimGrowthWelcomeAndReferral({ referralCode: pendingReferralCode, isNativeApp: false }).catch(() => { })
    }

    // Fetch profile, addresses, promos, available gift cards, wallet balance, and M Coins in parallel
    const [profileRes, addressRes, promos, availableGiftCards, initialWalletBalance, coinsRes] = await Promise.all([
        supabase.from("profiles").select("id, email, full_name, phone").eq("id", user.id).single(),
        supabase.from("user_addresses")
            .select(`
                *,
                shipping_methods:shipping_method_id (*)
            `)
            .eq("user_id", user.id)
            .order("is_default", { ascending: false }),
        getActivePromos(),
        readAvailableCheckoutGiftCards(user.id, verifiedEmail),
        readUserWalletBalance(user.id),
        supabase.from("loyalty_points").select("balance").eq("user_id", user.id).maybeSingle(),
    ])

    const initialProfile = profileRes.data || { id: user.id }
    const initialAddresses = addressRes.data || []
    const allPromos = promos || []
    const initialCoinBalance = Math.max(0, Number(coinsRes.data?.balance || 0))

    return (
        <CheckoutClient
            profile={initialProfile}
            initialAddresses={initialAddresses}
            allPromos={allPromos}
            availableGiftCards={availableGiftCards}
            initialWalletBalance={initialWalletBalance}
            initialCoinBalance={initialCoinBalance}
        />
    )
}
