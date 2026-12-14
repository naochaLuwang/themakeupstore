import type { Metadata } from "next"
import { createClient } from "@/utils/supabase/server"
import { redirect } from "next/navigation"
import CheckoutClient from "./checkout-client"
import { getActivePromos } from "@/app/actions/promo"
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

    // Fetch profile, addresses, promos, available gift cards, and wallet balance in parallel
    const [profileRes, addressRes, promos, availableGiftCards, initialWalletBalance] = await Promise.all([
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
    ])

    const initialProfile = profileRes.data || { id: user.id }
    const initialAddresses = addressRes.data || []
    const allPromos = promos || []

    return (
        <CheckoutClient
            profile={initialProfile}
            initialAddresses={initialAddresses}
            allPromos={allPromos}
            availableGiftCards={availableGiftCards}
            initialWalletBalance={initialWalletBalance}
        />
    )
}
