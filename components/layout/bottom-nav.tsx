"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
    Home,
    User,
    Store,
    LayoutGrid,
} from "lucide-react"
import { hapticLight } from "@/lib/haptics"

const TAB_ROUTES = ["/", "/brands", "/categories", "/profile"] as const

export function BottomNav() {
    const pathname = usePathname()
    const router = useRouter()
    const isCheckoutPage = pathname.startsWith('/checkout')

    // Warm primary app tab routes once idle so tab switching feels instant
    React.useEffect(() => {
        if (isCheckoutPage) return
        const timer = window.setTimeout(() => {
            for (const route of TAB_ROUTES) {
                if (route !== pathname) {
                    try {
                        router.prefetch?.(route)
                    } catch { /* ignore in tests/offline */ }
                }
            }
        }, 350)
        return () => window.clearTimeout(timer)
    }, [isCheckoutPage, pathname, router])

    const navItems = [
        { name: 'Home', href: '/', icon: Home },
        { name: 'Brands', href: '/brands', icon: Store },
        { name: 'Categories', href: '/categories', icon: LayoutGrid },
        { name: 'Account', href: '/profile', icon: User },
    ]

    if (isCheckoutPage) return null

    return (
        <div className="fixed bottom-0 left-0 right-0 z-[400] lg:hidden select-none pointer-events-none px-4 pb-safe">
            <nav
                aria-label="Primary navigation"
                className="pointer-events-auto mx-auto mb-2.5 flex max-w-md items-center gap-1 rounded-full border border-[#E7E1DA]/90 bg-white/92 p-1.5 backdrop-blur-xl shadow-[0_12px_32px_-8px_rgba(15,23,42,0.14),0_2px_8px_-2px_rgba(15,23,42,0.06)]"
            >
                {navItems.map((item) => {
                    const isActive = item.href === '/' ? pathname === '/'
                        : item.href === '/brands' ? /^\/(brands|exclusive|essentials)(\/|$)/.test(pathname)
                        : item.href === '/categories' ? /^\/(categories|category|concern)(\/|$)/.test(pathname)
                        : pathname.startsWith(item.href)

                    return (
                        <Link
                            key={item.name}
                            aria-current={isActive ? "page" : undefined}
                            href={item.href}
                            onClick={(e) => {
                                hapticLight()
                                if (pathname === item.href) {
                                    e.preventDefault()
                                    window.scrollTo({ top: 0, behavior: "smooth" })
                                }
                            }}
                            className={`flex min-h-[46px] flex-1 flex-col items-center justify-center gap-1 rounded-full px-2 py-1.5 transition-all duration-150 active:scale-95 ${
                                isActive
                                    ? "bg-[#fc2779]/[0.09] text-[#fc2779]"
                                    : "text-slate-500 hover:text-slate-800"
                            }`}
                        >
                            <item.icon
                                className={`h-[18px] w-[18px] transition-transform duration-150 ${
                                    isActive ? "stroke-[2.25] scale-105" : "stroke-[1.75]"
                                }`}
                            />
                            <span
                                className={`text-[10.5px] leading-none tracking-[0.01em] ${
                                    isActive ? "font-bold text-[#fc2779]" : "font-medium text-slate-500"
                                }`}
                            >
                                {item.name}
                            </span>
                        </Link>
                    )
                })}
            </nav>
        </div>
    )
}
