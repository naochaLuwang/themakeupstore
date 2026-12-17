import { Suspense } from "react"
import Link from "next/link"
import Image from "next/image"
import { Footer } from "@/components/layout/footer"
import Navbar from "@/components/layout/navbar"
import { BottomNavWrapper } from "@/components/layout/bottom-nav-wrapper"
import { PromotionBadgeProvider } from "@/components/store/promotion-badge-context"
import { FlashSalesProvider } from "@/components/store/flash-sales-provider"
import { QuickBagDrawer } from "@/components/store/quick-bag-drawer"
import { BeautyAdvisorWidget } from "@/components/store/beauty-advisor-widget"
import { PullToRefresh } from "@/components/store/pull-to-refresh"
import { WebMcpProvider } from "@/components/store/webmcp-provider"

function NavbarStreamFallback() {
    return (
        <header className="sticky top-0 z-50 w-full bg-white/95 backdrop-blur-md border-b border-black/5">
            <div className="max-w-[1440px] mx-auto px-3 min-[375px]:px-4 md:px-8 xl:px-12">
                <div className="h-16 md:h-24 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 md:hidden">
                        <Link href="/" aria-label="THE MAKEUP STORE home" className="shrink-0">
                            <Image src="/app-icon.svg" alt="" width={48} height={48} priority className="h-12 w-12 object-contain" />
                        </Link>
                    </div>
                    <div className="hidden md:flex flex-1" />
                    <Link href="/" className="hidden md:flex flex-col items-center">
                        <span className="text-2xl font-daciana font-bold tracking-[0.2em] leading-none text-charcoal uppercase">THE MAKEUP STORE</span>
                        <span className="text-[7px] font-bold tracking-[0.5em] text-primary uppercase mt-2 opacity-80">WANGKHEI</span>
                    </Link>
                    <div className="flex flex-1 justify-end items-center gap-3">
                        <div className="h-9 w-24 rounded-full bg-slate-100/70 animate-pulse" aria-hidden="true" />
                    </div>
                </div>
            </div>
        </header>
    )
}

export default function StoreLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex flex-col min-h-screen">
            <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[200] focus:rounded-xl focus:bg-slate-900 focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
            >
                Skip to main content
            </a>
            <PromotionBadgeProvider>
            <FlashSalesProvider>
                <PullToRefresh />
                <Suspense fallback={<NavbarStreamFallback />}>
                    <Navbar />
                </Suspense>
                <main id="main-content" tabIndex={-1} className="flex-grow outline-none">
                    {children}
                </main>
                <BottomNavWrapper />
                <div className="hidden md:block"><Footer /></div>
                <QuickBagDrawer />
                <BeautyAdvisorWidget />
                <WebMcpProvider />
            </FlashSalesProvider>
            </PromotionBadgeProvider>
        </div>
    )
}
