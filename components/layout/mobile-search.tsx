"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Search } from "lucide-react"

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
            <Link
                href="/search"
                aria-label="Search products and brands"
                data-home-search
                className="flex h-12 items-center gap-3 rounded-full border border-slate-200 bg-white/95 px-5 text-sm text-slate-400 shadow-sm transition-colors hover:border-slate-300"
            >
                <Search className="w-5 h-5 shrink-0 text-slate-500" strokeWidth={1.5} />
                <span>Search for products &amp; brands</span>
            </Link>
        </div>
    )
}
