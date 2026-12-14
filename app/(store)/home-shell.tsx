"use client"

import { useSyncExternalStore } from "react"
import { HomeMobile } from "./home-mobile"
import { HomeTablet } from "./home-tablet"
import { HomeDesktop } from "./home-desktop"
import type { HomeBanner, HomeCategory, HomeProduct } from "@/lib/home-catalog-cache"
import type { HomePromoSectionWithTiles } from "@/lib/home-promo-grids"

export interface HomeShellData {
  banner: HomeBanner | null
  categories: HomeCategory[]
  inStockProducts: HomeProduct[]
  kikoProducts: HomeProduct[]
  parentCategories: HomeCategory[]
  shelfProducts: Record<string, string[]>
  funSizeProducts: HomeProduct[]
  promoSections: HomePromoSectionWithTiles[]
}

type ViewportMode = "desktop" | "tablet" | "mobile"

function getViewportMode(): ViewportMode {
  if (typeof window === "undefined") return "desktop"
  const width = window.innerWidth
  if (width < 768) return "mobile"
  if (width < 1024) return "tablet"
  return "desktop"
}

function subscribeViewport(callback: () => void) {
  if (typeof window === "undefined") return () => {}
  window.addEventListener("resize", callback)
  return () => window.removeEventListener("resize", callback)
}

export function HomeShell({ data }: { data: HomeShellData }) {
  const viewport = useSyncExternalStore<ViewportMode>(
    subscribeViewport,
    getViewportMode,
    () => "desktop"
  )

  if (viewport === "mobile") {
    return (
      <div className="md:hidden">
        <HomeMobile
          banner={data.banner}
          categories={data.categories}
          products={data.inStockProducts}
          forever52Products={data.kikoProducts}
          parentCategories={data.parentCategories}
          shelfProducts={data.shelfProducts}
          showcaseItems={[]}
          funSizeProducts={data.funSizeProducts}
          promoSections={data.promoSections}
        />
      </div>
    )
  }

  if (viewport === "tablet") {
    return (
      <div className="hidden md:block lg:hidden">
        <HomeTablet
          banner={data.banner}
          categories={data.categories}
          products={data.inStockProducts}
          forever52Products={data.kikoProducts}
          parentCategories={data.parentCategories}
          shelfProducts={data.shelfProducts}
          funSizeProducts={data.funSizeProducts}
          promoSections={data.promoSections}
        />
      </div>
    )
  }

  return (
    <div className="hidden lg:block">
      <HomeDesktop
        banner={data.banner}
        categories={data.categories}
        products={data.inStockProducts}
        forever52Products={data.kikoProducts}
        parentCategories={data.parentCategories}
        shelfProducts={data.shelfProducts}
        funSizeProducts={data.funSizeProducts}
        promoSections={data.promoSections}
      />
    </div>
  )
}
