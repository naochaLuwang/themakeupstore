"use client"

import { useCart } from "@/components/store/use-cart"
import { ShoppingCart } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useSyncExternalStore } from "react"

const emptySubscribe = () => () => {}

export function CartButton() {
    const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false)
    const pathname = usePathname() || ""
    const total = useCart((state) => state.totalItems())
    const openDrawer = useCart((state) => state.openDrawer)

    if (!mounted) return <ShoppingCart className="w-5 h-5 text-slate-400" />

    const label = total > 0 ? `Shopping bag, ${total} items` : "Shopping bag"
    const isProductPage = pathname.startsWith("/products/")
    const isBagOrCheckout = pathname === "/cart" || pathname.startsWith("/checkout")

    const iconContent = (
        <div className="relative">
            <ShoppingCart className="w-5 h-5" />
            {total > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-primary text-white text-[9px] font-bold w-4 h-4 flex items-center justify-center rounded-full animate-in zoom-in">
                    {total}
                </span>
            )}
        </div>
    )

    if (!isProductPage || isBagOrCheckout) {
        return (
            <Link
                href="/cart"
                aria-label={label}
                className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 md:border-0 transition-colors"
            >
                {iconContent}
            </Link>
        )
    }

    return (
        <button
            type="button"
            onClick={openDrawer}
            aria-label={label}
            className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 md:border-0 transition-colors cursor-pointer hover:text-primary"
        >
            {iconContent}
        </button>
    )
}
