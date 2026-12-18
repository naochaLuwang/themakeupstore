"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Search } from "lucide-react"
import { StorefrontBarcodeScan } from "@/components/store/storefront-barcode-scan"

export function MobileSearchLink() {
    const pathname = usePathname()
    if (pathname === "/") return null

    return (
        <Link
            href="/search"
            aria-label="Search products"
            data-mobile-search
            className="flex h-10 w-10 items-center justify-center md:hidden hover:text-primary transition-colors"
        >
            <Search className="w-5 h-5 text-black" strokeWidth={1.5} />
        </Link>
    )
}

export function MobileHomeSearch() {
    const pathname = usePathname()
    if (pathname !== "/") return null

    return (
        <div className="pb-3 md:hidden">
            <div className="flex h-12 items-center gap-2 rounded-full border border-slate-200 bg-white/95 pl-5 pr-2 text-sm text-slate-400 shadow-sm transition-colors hover:border-slate-300">
                <Link
                    href="/search"
                    aria-label="Search products and brands"
                    data-home-search
                    className="flex min-w-0 flex-1 items-center gap-3 h-full"
                >
                    <Search className="w-5 h-5 shrink-0 text-slate-500" strokeWidth={1.5} />
                    <span className="truncate">Search for products &amp; brands</span>
                </Link>
                <StorefrontBarcodeScan
                    source="home"
                    iconClassName="h-5 w-5 shrink-0"
                    buttonClassName="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 hover:bg-pink-50 hover:text-[#fc2779] transition-colors disabled:opacity-50"
                />
            </div>
        </div>
    )
}
