import { Footer } from "@/components/layout/footer"
import Navbar from "@/components/layout/navbar"
import { BottomNavWrapper } from "@/components/layout/bottom-nav-wrapper"
import { PromotionBadgeProvider } from "@/components/store/promotion-badge-context"
import { FlashSalesProvider } from "@/components/store/flash-sales-provider"
import { QuickBagDrawer } from "@/components/store/quick-bag-drawer"
import { BeautyAdvisorWidget } from "@/components/store/beauty-advisor-widget"
import { PullToRefresh } from "@/components/store/pull-to-refresh"
import { WebMcpProvider } from "@/components/store/webmcp-provider"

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
                <Navbar />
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
