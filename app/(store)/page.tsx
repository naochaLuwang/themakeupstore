import type { Metadata } from "next"
import { HomeMobile } from "./home-mobile"
import { HomeDesktop } from "./home-desktop"
import { HomeTablet } from "./home-tablet"
import { getCachedHomeData } from "@/lib/home-catalog-cache"

export const metadata: Metadata = {
  title: "Home",
  description: "Shop authentic makeup and beauty products at THE MAKEUP STORE WANGKHEI in Imphal.",
}

export default async function GatewayPage() {
  const {
    banner,
    categories,
    inStockProducts,
    kikoProducts,
    parentCategories,
    shelfProducts,
    showcaseItems,
    funSizeProducts,
    promoSections,
  } = await getCachedHomeData()

  return (
    <>
      {/* MOBILE: native-style scrollable feed (< 768px) */}
      <div className="md:hidden">
        <HomeMobile
          banner={banner}
          categories={categories}
          products={inStockProducts}
          forever52Products={kikoProducts}
          parentCategories={parentCategories}
          shelfProducts={shelfProducts}
          showcaseItems={showcaseItems}
          funSizeProducts={funSizeProducts}
          promoSections={promoSections}
        />
      </div>

      {/* TABLET: optimized for iPad (768px - 1024px) */}
      <div className="hidden md:block lg:hidden">
        <HomeTablet
          banner={banner}
          categories={categories}
          products={inStockProducts}
          forever52Products={kikoProducts}
          parentCategories={parentCategories}
          shelfProducts={shelfProducts}
          funSizeProducts={funSizeProducts}
          promoSections={promoSections}
        />
      </div>

      {/* DESKTOP: wide scrollable feed (≥ 1024px) */}
      <div className="hidden lg:block">
        <HomeDesktop
          banner={banner}
          categories={categories}
          products={inStockProducts}
          forever52Products={kikoProducts}
          parentCategories={parentCategories}
          shelfProducts={shelfProducts}
          funSizeProducts={funSizeProducts}
          promoSections={promoSections}
        />
      </div>
    </>
  )
}
