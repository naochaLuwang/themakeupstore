"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
    Home,
    User,
    Award,
    LayoutGrid,
    Coins,
} from "lucide-react"
import { motion } from "framer-motion"
import { hapticLight } from "@/lib/haptics"

const TAB_ROUTES = ["/", "/brands", "/categories", "/rewards", "/profile"] as const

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
        { name: 'Brands', href: '/brands', icon: Award },
        { name: 'Categories', href: '/categories', icon: LayoutGrid },
        { name: 'Rewards', href: '/rewards', icon: Coins },
        { name: 'Account', href: '/profile', icon: User },
    ]

    if (isCheckoutPage) return null

    return (
        <div className="fixed bottom-0 left-0 right-0 z-[400] lg:hidden select-none">
            {/* Soft Glassy Backdrop */}
            <div className="bg-white/95 backdrop-blur-2xl border-t border-pink-50 pt-2 pb-safe px-4 shadow-[0_-15px_40px_rgba(252,39,121,0.08)]">
                <nav className="flex items-center justify-between h-14 max-w-md mx-auto">

                    {/* PRIMARY NAV ITEMS */}
                    <div className="flex flex-1 items-center justify-around">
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
                                    className="relative flex flex-col items-center justify-center flex-1 min-h-12 group"
                                >
                                    {/* Nykaa Signature: Moving Background Capsule */}
                                    <div className="relative py-1 px-4 rounded-2xl transition-all">
                                        <item.icon
                                            className={`w-5 h-5 transition-all duration-300 ${isActive
                                                ? "text-[#fc2779] stroke-[2.5] scale-110"
                                                : "text-slate-400 stroke-[1.5] group-hover:text-pink-300"
                                                }`}
                                        />

                                        {isActive && (
                                            <motion.div
                                                layoutId="nykaaActivePill"
                                                className="absolute inset-0 bg-pink-50/60 rounded-xl -z-10"
                                                transition={{
                                                    type: "spring",
                                                    stiffness: 400,
                                                    damping: 30
                                                }}
                                            />
                                        )}
                                    </div>

                                    <span className={`text-[11px] mt-1 font-semibold transition-colors duration-300 ${isActive ? "text-[#fc2779]" : "text-slate-400"}`}>
                                        {item.name}
                                    </span>
                                </Link>
                            )
                        })}
                    </div>
                </nav>
            </div>
        </div>
    )
}
