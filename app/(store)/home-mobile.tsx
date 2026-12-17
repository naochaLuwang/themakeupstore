"use client"

import * as React from "react"
import { useState, useSyncExternalStore } from "react"
import Link from "next/link"
import Image from "next/image"

import {
  ArrowRight, X,
} from "lucide-react"
import { ProductCard } from "@/components/store/product-card"
import { outOfStockLast } from "@/lib/product-stock"
import { FunSizeSection } from "@/components/store/fun-size-section"
import { HomePromoGrids } from "@/components/store/home-promo-grids"
import type { HomePromoSectionWithTiles } from "@/lib/home-promo-grids"
import { useRecentlyViewed } from "@/hooks/use-recently-viewed"
import { Capacitor } from "@capacitor/core"

interface CategoryItem {
  id: string
  name: string
  slug: string
  image_url: string | null
  parent?: { slug: string } | { slug: string }[] | null
}

interface ProductVariant {
  id: string
  price: number
  stock: number
  hex_code: string | null
  discount_type: string
  discount_value: number
  title: string
  image_url: string | null
}

interface ProductItem {
  id: string
  name: string
  slug: string
  base_price: number | null
  thumbnail_url: string | null
  brand: string
  discount_type: string
  discount_value: number
  has_variants: boolean
  status: string
  outOfStock?: boolean
  product_variants: ProductVariant[]
}

interface BannerItem {
  id: string
  title: string | null
  subtitle: string | null
  description: string | null
  image_url: string | null
  route: string | null
}

interface ShowcaseItem {
  id: string
  title: string
  subtitle: string | null
  image_url: string
  link_url: string | null
}

interface Props {
  banner: BannerItem | null
  categories: CategoryItem[]
  products: ProductItem[]
  forever52Products: ProductItem[]
  parentCategories: CategoryItem[]
  shelfProducts: Record<string, string[]>
  showcaseItems: ShowcaseItem[]
  funSizeProducts: ProductItem[]
  promoSections?: HomePromoSectionWithTiles[]
}

const subscribeNoop = () => () => {}

export function HomeMobile({ banner, categories, products, forever52Products, parentCategories, shelfProducts, funSizeProducts, promoSections = [] }: Props) {
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false)
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const viewedItems = useRecentlyViewed(s => s.items)
  const recentlyViewed = outOfStockLast(viewedItems)

  let appBannerStore: "ios" | "android" | null = null
  let isBannerHidden = false
  if (mounted) {
    try {
      isBannerHidden = Boolean(window.localStorage.getItem("app-banner-hidden"))
    } catch {
      isBannerHidden = false
    }
  }
  if (mounted && !bannerDismissed && !Capacitor.isNativePlatform() && !isBannerHidden) {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    appBannerStore = isIOS ? "ios" : "android"
  }

  const dismissAppBanner = () => {
    try {
      window.localStorage.setItem("app-banner-hidden", "1")
    } catch { /* Storage may be disabled in private/headless browsers. */ }
    setBannerDismissed(true)
  }

  const isIOS = appBannerStore === "ios"
  const hero = banner
  const heroImage = hero?.image_url || "/hero-sub.webp"

  return (
    <div className="bg-white">
      {/* HERO — pulled up behind the sticky navbar */}
      <div className="-mt-40">
        <div className="relative w-full h-[540px] overflow-hidden bg-slate-900">
          <Image
            src={heroImage}
            alt={hero?.title || "THE MAKEUP STORE featured collection"}
            fill
            priority
            fetchPriority="high"
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/5 to-black/55" />
          <div className="absolute bottom-14 left-6 right-6">
            {hero && (
              <span className="inline-block bg-[#fc2779] text-white text-[10px] font-black uppercase tracking-[0.2em] px-3.5 py-1.5 rounded-full mb-3">
                NEW COLLECTION
              </span>
            )}
            {hero?.subtitle && (
              <p className="text-[11px] font-bold text-white/75 uppercase tracking-[0.4em] mb-1">
                {hero.subtitle}
              </p>
            )}
            <h2 className="text-4xl font-black text-white uppercase tracking-tight leading-tight mb-2">
              {hero?.title || "THE MAKEUP STORE"}
            </h2>
            {hero?.description && (
              <p className="text-sm text-white/80 leading-relaxed mb-5">
                {hero.description}
              </p>
            )}
            <Link
              href={hero?.route || "/exclusive"}
              className="inline-flex items-center gap-2 bg-white text-[#fc2779] text-[13px] font-black uppercase tracking-wider px-6 py-3 rounded-full"
            >
              Shop Now <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* SHIPPING BANNER */}
      <div className="bg-gradient-to-r from-[#fc2779]/5 via-[#fc2779]/10 to-[#fc2779]/5 py-3">
        <div className="flex items-center justify-center gap-2">
          {/* <Rocket className="w-4 h-4 text-[#fc2779]" /> */}
          <p className="text-[#fc2779] font-bold text-xs tracking-wide">
            FREE SHIPPING ABOVE ₹2999
          </p>
        </div>
      </div>

      {/* OUR BRANDS */}
      {categories.length > 0 && (
        <div className="pt-8">
          <Section label="FEATURED" title="Our Brands" href="/brands" linkLabel="View All">
            <div className="flex gap-4 overflow-x-auto pl-6 pr-4 no-scrollbar snap-x snap-mandatory scroll-pl-6">
              {categories.slice(0, 14).map((cat) => {
                const parentSlug = Array.isArray(cat.parent) ? cat.parent[0]?.slug : cat.parent?.slug
                const pathSegment = parentSlug === 'exclusive' || parentSlug === 'essentials' ? parentSlug : 'categories'
                return (
                  <Link key={cat.id} href={`/${pathSegment}/${cat.slug}`} className="flex flex-col items-center gap-2 w-[76px] shrink-0 snap-start group">
                    <div className="relative w-[76px] h-[76px] rounded-full overflow-hidden shadow-sm ring-1 ring-slate-100 group-hover:shadow-md group-hover:ring-slate-200 transition-all duration-300">
                      {cat.image_url ? (
                        <Image src={cat.image_url} alt={cat.name} fill sizes="76px" className="object-cover transition-transform duration-500 group-hover:scale-110" />
                      ) : (
                        <div className="w-full h-full bg-slate-50 flex items-center justify-center">
                          <span className="text-base font-bold text-slate-300">{cat.name[0]}</span>
                        </div>
                      )}
                    </div>
                    <span className="text-[8px] font-bold uppercase tracking-[0.15em] text-slate-400 group-hover:text-rose-500 transition-colors text-center leading-tight">{cat.name}</span>
                  </Link>
                )
              })}
            </div>
          </Section>
        </div>
      )}

      {/* SHOP BY CATEGORY — 3-column grid */}
      {parentCategories.filter((cat) => cat.slug !== "essentials" && cat.slug !== "exclusive").length > 0 && (
        <div className="px-4 mb-10">
          <p className="text-[26px] font-light text-slate-900 tracking-tight leading-none mb-4">Let&apos;s find whats right for you</p>
          <div className="grid grid-cols-3 gap-3">
            {parentCategories.filter((cat) => cat.slug !== "essentials" && cat.slug !== "exclusive").map((cat) => {
              const thumbs = shelfProducts[cat.id] || []
              const zigzag = `polygon(
                0% 0%, 100% 0%,
                100% 68%, 94% 69%, 88% 66%, 82% 70%,
                76% 65%, 70% 69%, 64% 64%, 58% 68%,
                52% 63%, 46% 67%, 40% 62%, 34% 66%,
                28% 61%, 22% 65%, 16% 60%, 10% 64%,
                4% 59%, 0% 62%
              )`
              return (
                <Link
                  key={cat.id}
                  href={cat.slug === "fun-size" ? "/fun-size" : `/category/${cat.slug}`}
                  className="relative rounded-2xl overflow-hidden bg-rose-500 aspect-[4/5] group active:scale-[0.97] transition-all duration-200 shadow-sm"
                >
                  {/* Torn image section */}
                  <div className="absolute inset-0" style={{ clipPath: zigzag }}>
                    {thumbs[0] || cat.image_url ? (
                      <Image src={thumbs[0] || cat.image_url || ""} alt={cat.name || "Category"} fill sizes="33vw" className="object-cover transition-all duration-500 group-hover:scale-105" />
                    ) : (
                      <div className="w-full h-full bg-slate-100 flex items-center justify-center">
                        <span className="text-2xl font-bold text-slate-400">{cat.name[0]}</span>
                      </div>
                    )}
                  </div>

                  {/* Torn edge shadow */}
                  <div className="absolute inset-0" style={{ clipPath: zigzag }}>
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-t from-black/20 to-transparent" />
                  </div>

                  {/* Color block content */}
                  <div className="absolute bottom-0 left-0 right-0 px-3 pb-2.5 pt-6">
                    <p className="text-white text-[11px] font-black tracking-tight leading-tight">{cat.name}</p>
                    <p className="text-[7px] text-white/50 font-semibold uppercase tracking-[0.15em] mt-0.5">Explore</p>
                  </div>
                </Link>
              )
            })}
          </div>
        </div>
      )}

      {/* NEW ARRIVALS */}
      {products.length > 0 && (
        <Section label="NEW THIS WEEK" title="Just Landed">
          <div className="grid grid-cols-2">
            {products.map((product, idx) => (
              <div
                key={product.id}
                className="animate-fade-in-up"
                style={{ animationDelay: `${idx * 0.03}s`, animationFillMode: "backwards" }}
              >
                <ProductCard product={product} />
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* DYNAMIC SALE / OFFER GRIDS */}
      <HomePromoGrids sections={promoSections} variant="mobile" />

      {/* FUN SIZE MINIS */}
      {funSizeProducts.length > 0 && (
        <div className="mb-5">
          <FunSizeSection products={funSizeProducts.slice(0, 10)} />
        </div>
      )}

      {/* FOREVER52 PRODUCTS */}
      {forever52Products.length > 0 && (
        <Section label="FEATURED BRAND" title="KIKO MILANO">
          <div className="flex gap-3 overflow-x-auto px-4 no-scrollbar snap-x snap-mandatory scroll-pl-4">
            {forever52Products.map((item) => (
              <div key={item.id} className="w-40 shrink-0 snap-start">
                <ProductCard product={item} />
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* RECENTLY VIEWED (placed below primary discovery sections to prevent post-hydration thumb shift) */}
      {mounted && recentlyViewed.length > 0 && (
        <Section label="CONTINUE SHOPPING" title="Recently Viewed">
          <div className="flex gap-3 overflow-x-auto px-4 no-scrollbar snap-x snap-mandatory scroll-pl-4">
            {recentlyViewed.slice(0, 10).map((item) => (
              <div key={item.id} className="w-40 shrink-0 snap-start">
                <ProductCard product={item} />
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* FOOTER */}
      <div className="pt-6 pb-20 px-4 flex flex-col items-center">
        <Link
          href="/shop"
          className="flex items-center justify-center gap-2 bg-[#fc2779] text-white text-[13px] font-black uppercase tracking-wider px-24 py-3.5 rounded-md mb-6"
        >
          SHOP ALL <ArrowRight className="w-4 h-4" />
        </Link>
        <div className="w-10 h-px bg-[#fc2779] mb-4" />
        <div className="flex justify-evenly w-full">
          {[
            { icon: "truck", label: "Free Shipping", sub: "Above ₹2,999" },
            { icon: "shield", label: "100% Authentic", sub: "Guaranteed" },
            { icon: "return", label: "Easy Returns", sub: "Within 3 days" },
            { icon: "support", label: "24/7 Support", sub: "We're here" },
          ].map((v) => (
            <div key={v.label} className="flex flex-col items-center gap-0">
              <div className="w-[72px] h-[72px] rounded-full bg-[#fc2779]/10 flex items-center justify-center mb-2">
                {v.icon === "truck" && (
                  <svg className="w-9 h-9 text-[#fc2779]" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="18" width="26" height="18" rx="2" />
                    <path d="M28 24h8l6 8v4h-14v-12z" />
                    <circle cx="12" cy="38" r="3" fill="currentColor" stroke="none" />
                    <circle cx="36" cy="38" r="3" fill="currentColor" stroke="none" />
                    <path d="M2 28h26" />
                  </svg>
                )}
                {v.icon === "shield" && (
                  <svg className="w-9 h-9 text-[#fc2779]" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M24 4L6 12v12c0 10.5 7.7 20.4 18 22.5C34.3 44.4 42 34.5 42 24V12L24 4z" />
                    <path d="M17 24l5 5 9-10" />
                  </svg>
                )}
                {v.icon === "return" && (
                  <svg className="w-9 h-9 text-[#fc2779]" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 24a18 18 0 0 1 32-11.3" />
                    <path d="M38 24A18 18 0 0 1 6 35.3" />
                    <path d="M34 4l4 9.3-9.3 1" />
                    <path d="M14 44l-4-9.3 9.3-1" />
                  </svg>
                )}
                {v.icon === "support" && (
                  <svg className="w-9 h-9 text-[#fc2779]" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M8 36v-4a16 16 0 0 1 32 0v4" />
                    <rect x="4" y="32" width="8" height="8" rx="2" />
                    <rect x="36" y="32" width="8" height="8" rx="2" />
                    <circle cx="24" cy="20" r="4" />
                    <path d="M24 24v4" />
                  </svg>
                )}
              </div>
              <span className="text-[10px] font-bold text-slate-800">{v.label.split(" ")[0]}</span>
              <span className="text-[10px] font-medium text-slate-800">{v.label.split(" ").slice(1).join(" ")}</span>
              <span className="text-[9px] text-slate-400">{v.sub}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Download App Banner */}
      {appBannerStore && (
        <div className="fixed bottom-14 left-0 right-0 z-50 bg-white border-t border-gray-200 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] px-4 py-3 flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-gray-900 shrink-0 flex items-center justify-center shadow-sm">
            <svg className="w-6 h-6 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="5" y="2" width="14" height="20" rx="2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M12 18h.01" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-black tracking-tight text-gray-900 truncate">THE MAKEUP STORE</p>
            <p className="text-[10px] font-medium text-gray-500">Shop anytime, anywhere</p>
          </div>
          <a
            href={isIOS ? "https://apps.apple.com/in/app/the-makeup-store/id6807716530" : "https://play.google.com/store/apps/details?id=com.themakeupstorewangkhei.twa"}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={isIOS ? "Download THE MAKEUP STORE on the App Store" : "Get THE MAKEUP STORE on Google Play"}
            className="shrink-0 h-9 px-4 bg-gray-900 text-white rounded-lg text-[11px] font-black flex items-center gap-1.5 tracking-wider hover:bg-gray-800 transition-colors"
          >
            {isIOS ? (
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.47-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.53 4.08ZM12.03 7.25C11.88 5.02 13.69 3.18 15.77 3c.29 2.58-2.34 4.5-3.74 4.25Z" />
              </svg>
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M3 20.5v-17c0-.59.34-1.11.84-1.35L13.69 12l-9.85 9.85c-.5-.24-.84-.76-.84-1.35zm13.81-5.67l2.96 2.96c.5.5.5 1.3 0 1.8l-2.96 2.96-3.54-3.54 3.54-3.54zM5.12 3.62l9.54 9.54-3.54 3.54L3 8.58l2.12-2.12c.48-.48 1.26-.48 1.74 0l.26.26z" />
              </svg>
            )}
            GET
          </a>
          <button onClick={dismissAppBanner} aria-label="Dismiss app download banner" className="shrink-0 w-8 h-8 flex items-center justify-center">
            <X className="w-4 h-4 text-gray-400" />
          </button>
        </div>
      )}
    </div>
  )
}

function Section({ label, title, href, linkLabel, children }: {
  label: string; title: string; href?: string; linkLabel?: string; children: React.ReactNode
}) {
  return (
    <div className="mb-10">
      <div className="flex items-end justify-between px-4 mb-5">
        <div>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.3em]">{label}</p>
          <h3 className="text-[26px] font-light text-slate-900 tracking-tight leading-none mt-0.5">{title}</h3>
        </div>
        {href && linkLabel && (
          <Link href={href} className="text-[13px] font-bold text-[#fc2779] shrink-0">{linkLabel}</Link>
        )}
      </div>
      {children}
    </div>
  )
}
