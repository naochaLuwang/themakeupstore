import { Footer } from "@/components/layout/footer"
import Navbar from "@/components/layout/navbar"
import { BottomNavWrapper } from "@/components/layout/bottom-nav-wrapper"
import { PromotionBadgeProvider } from "@/components/store/promotion-badge-context"
import { FlashSalesProvider } from "@/components/store/flash-sales-provider"
import { QuickBagDrawer } from "@/components/store/quick-bag-drawer"
import { PullToRefresh } from "@/components/store/pull-to-refresh"

export default function StoreLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex flex-col min-h-screen">
            <PromotionBadgeProvider>
            <FlashSalesProvider>
                <PullToRefresh />
                <Navbar />
                <main className="flex-grow">
                    {children}
                </main>
                <BottomNavWrapper />
                <div className="hidden md:block"><Footer /></div>
                <QuickBagDrawer />
            </FlashSalesProvider>
            </PromotionBadgeProvider>
        </div>
    )
}
