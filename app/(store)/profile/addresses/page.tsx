import Link from "next/link"
import { ChevronLeft } from "lucide-react"
import { createClient } from "@/utils/supabase/server"
import { redirect } from "next/navigation"
import { AddressList } from "./address-list"

export default async function AddressesPage() {
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect("/login")

    const { data: addresses } = await supabase
        .from("user_addresses")
        .select("*")
        .eq("user_id", user.id)
        .order("is_default", { ascending: false })

    const saved = addresses || []

    return (
        <div className="min-h-screen bg-[#f7f5f2]">
            <div className="mx-auto max-w-5xl px-4 pb-20 pt-8 sm:px-6 md:pt-12">
                <Link
                    href="/profile"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#fc2779]"
                >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Back to profile
                </Link>

                <header className="relative mt-4 overflow-hidden rounded-[28px] border border-[#E7E1DA] bg-[#FCFBF9] p-6 shadow-sm md:p-8">
                    <div className="pointer-events-none absolute -right-8 -top-20 font-daciana text-[220px] leading-none text-[#fc2779]/[0.04]">M</div>
                    <div className="relative">
                        <div>
                            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#fc2779]">Delivery book</p>
                            <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 md:text-3xl">My Addresses</h1>
                            <p className="mt-2 max-w-md text-sm leading-6 text-slate-500">
                                Saved delivery details for faster checkout. Your default address is used first.
                            </p>
                        </div>
                    </div>
                </header>

                <main className="mt-6">
                    <AddressList initialAddresses={saved} userId={user.id} />
                </main>
            </div>
        </div>
    )
}
