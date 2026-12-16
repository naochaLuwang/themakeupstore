"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { Heart, ShoppingBag, Plus, X, Check, Palette, Star, StarHalf, ThumbsUp, Clock, Sparkles, Lock, Zap, Crown } from "lucide-react"
import { rememberBrowseOrigin } from "@/lib/storefront-navigation"
import { rememberViewedProduct } from "@/lib/storefront-history"
import { createClient } from "@/utils/supabase/client"
import { useCart } from "@/components/store/use-cart"
import { motion, AnimatePresence } from "framer-motion"
import { useState, useEffect, useMemo, useRef } from "react"
import { toast } from "sonner"
import { useProductPromo } from "@/components/store/promotion-badge-context"
import { productFlashPricing, variantFlashPricing, variantFlashTeaserPricing, flashSaleIsEarlyAccess, pickFlashSaleTeaser, type FlashSaleRow } from "@/lib/flash-sale-helper"
import { loyaltyTierLabel, type LoyaltyTier } from "@/lib/loyalty-tiers"
import type { ActiveFlashSale } from "@/lib/active-flash-sales"
import { useFlashSales } from "@/components/store/flash-sales-provider"
import { productInStock } from "@/lib/product-stock"
import { hapticLight } from "@/lib/haptics"
import {
    getProductRatingBatched,
    invalidateWishlistBatchCache,
    isProductWishlistedBatched,
} from "@/lib/product-card-batch"

function FlashSaleCountdown({ endsAt }: { endsAt: string }) {
    const [timeLeft, setTimeLeft] = useState(() => {
        const end = new Date(endsAt).getTime()
        const now = Date.now()
        return Math.max(0, end - now)
    })

    useEffect(() => {
        const end = new Date(endsAt).getTime()
        const update = () => {
            const now = Date.now()
            setTimeLeft(Math.max(0, end - now))
        }
        update()
        const interval = setInterval(update, 1000)
        return () => clearInterval(interval)
    }, [endsAt])

    if (timeLeft <= 0) return <span>ENDED</span>

    const hours = Math.floor(timeLeft / (1000 * 60 * 60))
    const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60))
    const seconds = Math.floor((timeLeft % (1000 * 60)) / 1000)

    return (
        <span className="flex items-center gap-1">
            <Clock className="w-2.5 h-2.5" />
            {hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m ${seconds}s`}
        </span>
    )
}

function FlashSaleStartCountdown({ startsAt }: { startsAt: string }) {
    const [timeLeft, setTimeLeft] = useState(() => Math.max(0, new Date(startsAt).getTime() - Date.now()))

    useEffect(() => {
        const update = () => setTimeLeft(Math.max(0, new Date(startsAt).getTime() - Date.now()))
        update()
        const interval = setInterval(update, 1000)
        return () => clearInterval(interval)
    }, [startsAt])

    if (timeLeft <= 0) return null

    const days = Math.floor(timeLeft / (1000 * 60 * 60 * 24))
    const hours = Math.floor(timeLeft / (1000 * 60 * 60))
    const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60))
    const seconds = Math.floor((timeLeft % (1000 * 60)) / 1000)

    if (days > 0) return <span>{`${days}d ${hours % 24}h`}</span>
    if (hours > 0) return <span>{`${hours}h ${minutes}m`}</span>
    return <span>{`${minutes}m ${seconds}s`}</span>
}

function RatingStars({ rating, size = 10 }: { rating: number; size?: number }) {
    const full = Math.floor(rating)
    const half = rating % 1 >= 0.5
    const empty = 5 - full - (half ? 1 : 0)
    return (
        <div className="flex items-center gap-[1px]">
            {Array.from({ length: full }).map((_, i) => (
                <Star key={`f-${i}`} className="fill-amber-400 text-amber-400" style={{ width: size, height: size }} />
            ))}
            {half && <StarHalf className="fill-amber-400 text-amber-400" style={{ width: size, height: size }} />}
            {Array.from({ length: empty }).map((_, i) => (
                <Star key={`e-${i}`} className="text-slate-200" style={{ width: size, height: size }} />
            ))}
        </div>
    )
}



export function ProductCard({ product, priority, activeFlashSale, upcomingFlashSale, catalogSales, userTier, productHref }: { product: any; priority?: boolean; activeFlashSale?: ActiveFlashSale | null; upcomingFlashSale?: ActiveFlashSale | null; catalogSales?: FlashSaleRow[]; userTier?: LoyaltyTier | null; productHref?: string }) {
    const [isWishlisted, setIsWishlisted] = useState(false)
    const [isPending, setIsPending] = useState(false)
    const [showVariantSelector, setShowVariantSelector] = useState(false)
    const [inlineVariantId, setInlineVariantId] = useState<string | null>(null)
    const [justAdded, setJustAdded] = useState(false)
    const [averageRating, setAverageRating] = useState(0)
    const [mounted, setMounted] = useState(false)

    const productCategoryIds = useMemo(() => product.product_categories
        ? [...(product.category_id ? [product.category_id] : []), ...product.product_categories.map((pc: any) => pc.category_id).filter(Boolean)]
        : (product.category_id ? [product.category_id] : []), [product.category_id, product.product_categories])
    const { activePromo } = useProductPromo(product.id, product.category_id, product.brand, productCategoryIds)

    const { sales: contextSales, now, loaded, userTier: contextUserTier } = useFlashSales()
    const resolvedTier = loaded ? contextUserTier : (userTier ?? contextUserTier)
    const sales = useMemo(() => catalogSales ?? (loaded ? contextSales : [activeFlashSale, upcomingFlashSale].filter((s): s is ActiveFlashSale => !!s)), [catalogSales, loaded, contextSales, activeFlashSale, upcomingFlashSale])
    const pricing = productFlashPricing(product, sales, now, resolvedTier)
    const flashSaleLive = pricing.flashSale
    const isEarlyAccessLive = !!flashSaleLive && flashSaleIsEarlyAccess(flashSaleLive, now, resolvedTier)
    const flashTeaser = useMemo(() => {
        if (flashSaleLive) return null
        const variantIds = (product.product_variants || []).map((v: { id: string }) => v.id)
        return pickFlashSaleTeaser(sales, product.id, productCategoryIds, product.brand || null, variantIds, now, resolvedTier)
    }, [flashSaleLive, sales, product.id, productCategoryIds, product.brand, product.product_variants, now, resolvedTier])
    const teaserPricing = useMemo(
        () => variantFlashTeaserPricing(pricing.variant, product, flashTeaser),
        [pricing.variant, product, flashTeaser]
    )

    const supabase = useMemo(() => createClient(), [])
    const router = useRouter()
    const prefetchedRef = useRef(false)
    const addItem = useCart((s) => s.addItem)
    const cartItems = useCart((s) => s.items)

    useEffect(() => {
        setMounted(true)
        let cancelled = false
        void getProductRatingBatched(supabase, product.id).then((avg) => {
            if (!cancelled && avg > 0) setAverageRating(avg)
        })
        return () => {
            cancelled = true
        }
    }, [product.id, supabase])

    const variants = product.product_variants || []
    const hasVariants = product.has_variants && variants.length > 0
    const orderedVariants = useMemo(
        () => [...variants].sort((a: any, b: any) => Number(Number(b?.stock ?? 0) > 0) - Number(Number(a?.stock ?? 0) > 0)),
        [variants]
    )
    const selectedInlineVariant = useMemo(
        () => (hasVariants && inlineVariantId ? variants.find((v: any) => v.id === inlineVariantId) || null : null),
        [hasVariants, inlineVariantId, variants]
    )
    const inlinePricing = useMemo(
        () => (selectedInlineVariant ? variantFlashPricing(selectedInlineVariant, product, sales, now, resolvedTier) : null),
        [selectedInlineVariant, product, sales, now, resolvedTier]
    )
    const salePrice = inlinePricing ? inlinePricing.salePrice : pricing.salePrice
    const mrp = inlinePricing ? inlinePricing.mrp : pricing.mrp
    const discountAmount = Math.max(0, mrp - salePrice)
    const hasDiscount = mrp > salePrice && discountAmount > 0
    const discountPercentage = hasDiscount ? Math.round((discountAmount / mrp) * 100) : pricing.discountPercentage
    const cardImage = selectedInlineVariant?.image_url || product.thumbnail_url

    const productIsOutOfStock = !productInStock(product)
    const activeCardVariant = selectedInlineVariant || pricing.variant
    const activeCardStock = activeCardVariant?.stock != null ? Number(activeCardVariant.stock) : null
    const lowStockLeft = !productIsOutOfStock && activeCardStock != null && activeCardStock > 0 && activeCardStock <= 3 ? activeCardStock : null

    useEffect(() => {
        if (!showVariantSelector) return
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setShowVariantSelector(false)
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [showVariantSelector])

    const inBag = useMemo(() => cartItems.some((i) => i.productId === product.id), [cartItems, product.id])

    useEffect(() => {
        let cancelled = false
        const load = () => {
            void isProductWishlistedBatched(supabase, product.id).then((saved) => {
                if (!cancelled) setIsWishlisted(saved)
            })
        }
        load()
        const onUpdate = () => {
            invalidateWishlistBatchCache()
            load()
        }
        window.addEventListener("wishlist-updated", onUpdate)
        return () => {
            cancelled = true
            window.removeEventListener("wishlist-updated", onUpdate)
        }
    }, [product.id, supabase])

    const handleAddToBag = async (e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (productIsOutOfStock) return
        hapticLight()
        if (hasVariants && (!selectedInlineVariant || Number(selectedInlineVariant.stock || 0) <= 0)) {
            setShowVariantSelector(true)
        } else {
            const chosenVariant = selectedInlineVariant || pricing.variant
            const chosenPricing = inlinePricing || pricing
            const result = addItem({
                id: chosenVariant.id || product.id,
                productId: product.id,
                variantId: chosenVariant.id || product.id,
                name: product.name,
                price: chosenPricing.salePrice,
                regularPrice: chosenPricing.regularPrice,
                mrp: mrp,
                originalPrice: mrp,
                image: chosenVariant.image_url || product.thumbnail_url,
                quantity: 1,
                variantTitle: chosenVariant.title || "Standard",
                categoryId: product.category_id,
                categoryIds: productCategoryIds,
                brand: product.brand || '',
                stock: Number(chosenVariant.stock || 0),
            })
            if (result?.capped) {
                toast.info(`Only ${result.maxQty} in stock — quantity capped`)
            }
            setJustAdded(true)
            setTimeout(() => setJustAdded(false), 1500)
        }
    }

    const handleWishlistToggle = async (e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (isPending) return
        hapticLight()
        setIsPending(true)
        const prev = isWishlisted
        setIsWishlisted(!prev)
        try {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) {
                const { toggleGuestWishlist } = await import("@/lib/guest-wishlist")
                const added = toggleGuestWishlist(product.id)
                setIsWishlisted(added)
                invalidateWishlistBatchCache()
                window.dispatchEvent(new CustomEvent("wishlist-updated"))
                toast.success(added ? "Saved to wishlist" : "Removed from wishlist")
                return
            }
            if (prev) {
                await supabase.from("wishlist").delete().eq("user_id", user.id).eq("product_id", product.id)
            } else {
                await supabase.from("wishlist").insert({ user_id: user.id, product_id: product.id })
            }
            invalidateWishlistBatchCache()
            window.dispatchEvent(new CustomEvent("wishlist-updated"))
        } catch {
            setIsWishlisted(prev)
        } finally {
            setIsPending(false)
        }
    }

    const rememberVisit = () => {
        rememberBrowseOrigin(location.pathname === '/' ? 'home' : location.pathname === '/search' ? 'search results' : document.querySelector('h1')?.textContent || 'shop')
        rememberViewedProduct({ id: product.id, name: product.name, thumbnail_url: product.thumbnail_url || null })
    }
    const cardHref = productHref || (inlineVariantId ? `/products/${product.id}?variant=${encodeURIComponent(inlineVariantId)}` : `/products/${product.id}`)
    const prefetchProduct = () => {
        if (prefetchedRef.current) return
        prefetchedRef.current = true
        router?.prefetch?.(cardHref)
    }
    return (
        <div
            onPointerEnter={prefetchProduct}
            onTouchStart={prefetchProduct}
            className="group relative flex flex-col bg-white border border-black/[0.06] h-full transition-all duration-300 hover:z-10 hover:shadow-[0_0_20px_rgba(0,0,0,0.04)]"
        >

            {/* IMAGE SECTION */}
            <Link href={cardHref} onClick={rememberVisit} className="block relative aspect-square overflow-hidden bg-[#F8F8F8]">
                {cardImage ? (
                    <Image
                        src={cardImage}
                        alt={product.name}
                        fill
                        sizes="(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
                        priority={priority}
                        className="object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                ) : (
                    <div className="w-full h-full flex items-center justify-center bg-slate-50">
                        <ShoppingBag className="w-8 h-8 text-slate-300" />
                    </div>
                )}
                <div className="absolute inset-0 bg-black/[0.03]" />

                {/* BADGES — clean top-left tag only; sale/early-access ribbon sits along bottom edge */}
                {product.is_new && (
                    <div className="absolute top-2 left-2 z-10 bg-[#d81b60] text-white px-2.5 py-0.5 rounded-full">
                        <span className="text-[10px] font-bold uppercase tracking-wider">NEW</span>
                    </div>
                )}
                {product.tag && (() => {
                    const tagTop = product.is_new ? 32 : 8
                    const tagText = String(product.tag).toUpperCase()
                    const isBestseller = tagText === "BESTSELLER"
                    const isJustLanded = tagText === "JUST LANDED" || tagText === "JUSTLANDED"
                    if (isJustLanded) return (
                        <div
                            className="absolute left-2 z-10 flex items-center gap-1 bg-white/85 backdrop-blur-md border border-white/90 shadow-[0_2px_10px_rgba(0,0,0,0.10)] px-2.5 py-1 rounded-full"
                            style={{ top: tagTop }}
                        >
                            <Sparkles className="w-2.5 h-2.5 text-[#c2185b]" />
                            <span className="text-[10px] font-bold uppercase tracking-[0.12em] leading-none text-slate-900">{product.tag}</span>
                        </div>
                    )
                    return (
                        <div
                            className={`absolute left-2 z-10 px-2 py-[3px] rounded-sm flex items-center gap-1 ${isBestseller ? "bg-gradient-to-r from-[#fce4ec] to-[#f8bbd0]" : "bg-slate-900"}`}
                            style={{ top: tagTop }}
                        >
                            {isBestseller && <ThumbsUp className="w-2.5 h-2.5 text-[#9d174d] fill-[#9d174d]" />}
                            <span className={`text-[10px] font-black uppercase tracking-wider leading-none ${isBestseller ? "text-[#9d174d]" : "text-white"}`}>{product.tag}</span>
                        </div>
                    )
                })()}

                {/* Bottom-edge Early Access / Flash Sale ribbon */}
                {flashSaleLive && (
                    <div
                        data-flash-ribbon={isEarlyAccessLive ? "early-access" : "flash"}
                        className={`absolute inset-x-0 bottom-0 z-10 flex items-center justify-between gap-1.5 px-2.5 py-1.5 text-white ${
                            isEarlyAccessLive
                                ? "bg-gradient-to-r from-[#fc2779] to-[#e11d74]"
                                : "bg-slate-900/90 backdrop-blur-xs"
                        }`}
                    >
                        <span className="inline-flex items-center gap-1 text-[8px] font-black uppercase tracking-wider truncate">
                            {isEarlyAccessLive ? (
                                <Crown className="w-2.5 h-2.5 shrink-0" />
                            ) : (
                                <Zap className="w-2.5 h-2.5 shrink-0 text-amber-400" />
                            )}
                            <span className="truncate">
                                {isEarlyAccessLive ? `${loyaltyTierLabel(resolvedTier)} Early Access` : (flashSaleLive.label || "FLASH SALE")}
                            </span>
                        </span>
                        <span className="text-[8px] font-mono font-semibold shrink-0 opacity-95">
                            <FlashSaleCountdown endsAt={flashSaleLive.ends_at} />
                        </span>
                    </div>
                )}

                {flashTeaser && !flashSaleLive && (
                    <div
                        data-flash-ribbon="teaser"
                        className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-slate-900/88 backdrop-blur-xs text-white"
                    >
                        <span className="inline-flex items-center gap-1 text-[8px] font-bold uppercase tracking-wider truncate">
                            <Lock className="w-2.5 h-2.5 shrink-0 text-pink-300" />
                            <span className="truncate">
                                {flashTeaser.activeTiers.length > 0
                                    ? `${flashTeaser.activeTiers.map((t) => loyaltyTierLabel(t)).join(" & ")} Early`
                                    : (flashTeaser.sale.label || "Upcoming Deal")}
                            </span>
                        </span>
                        <span className="text-[8px] font-mono shrink-0 text-pink-200 flex items-center gap-1">
                            <span>{flashTeaser.activeTiers.length > 0 ? (resolvedTier === "silver" ? "M Pro in" : "In") : "In"}</span>
                            <FlashSaleStartCountdown startsAt={new Date(flashTeaser.viewerStartsAt).toISOString()} />
                        </span>
                    </div>
                )}

                {productIsOutOfStock && (
                    <div className="absolute inset-0 z-20 bg-white/55 flex items-center justify-center">
                        <div className="bg-black/70 px-3.5 py-1.5 rounded-full">
                            <span className="text-[9px] font-bold text-white uppercase tracking-wider">Out of Stock</span>
                        </div>
                    </div>
                )}
            </Link>

            {/* CONTENT */}
            <div className="flex flex-col flex-1 p-3 pt-2 gap-0.5">
                {product.brand && (
                    <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-[0.08em] truncate">
                        {product.brand}
                    </span>
                )}

                <h3 className="text-[13px] font-medium text-slate-800 leading-[18px] h-[38px] overflow-hidden">
                    <Link href={cardHref} onClick={rememberVisit} className="hover:underline focus-visible:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779] rounded-sm">{product.name}</Link>
                </h3>

                {/* VARIANT SWATCHES (inline preview for top 3 available shades with 36px thumb touch targets, +N opens sheet) */}
                {hasVariants && (
                    <div className="mt-1 mb-0.5 space-y-0.5">
                        <div className="flex items-center -ml-1.5">
                            {orderedVariants.slice(0, 3).map((v: any, idx: number) => {
                                const active = inlineVariantId === v.id
                                const isSwatchOOS = v.stock != null && Number(v.stock) <= 0
                                return (
                                    <button
                                        key={`${v.id}-${idx}`}
                                        type="button"
                                        aria-label={`Preview shade ${v.title || idx + 1}${isSwatchOOS ? " (Out of stock)" : ""}`}
                                        aria-pressed={active}
                                        onClick={(e) => {
                                            e.preventDefault()
                                            e.stopPropagation()
                                            hapticLight()
                                            setInlineVariantId((prev) => (prev === v.id ? null : v.id))
                                        }}
                                        className="min-w-9 min-h-9 flex items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779] group/swatch"
                                    >
                                        <span
                                            className={`relative w-5 h-5 rounded-full border transition-transform group-hover/swatch:scale-110 overflow-hidden ${
                                                active
                                                    ? "border-white ring-2 ring-[#fc2779] scale-110 shadow-sm"
                                                    : "border-slate-300"
                                            } ${isSwatchOOS ? "opacity-45" : ""}`}
                                            style={{ backgroundColor: v.hex_code || "#e2e8f0" }}
                                        >
                                            {isSwatchOOS && (
                                                <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
                                                    <span className="h-[1.5px] w-6 -rotate-45 bg-slate-700/80" />
                                                </span>
                                            )}
                                        </span>
                                    </button>
                                )
                            })}
                            {orderedVariants.length > 3 && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault()
                                        e.stopPropagation()
                                        hapticLight()
                                        setShowVariantSelector(true)
                                    }}
                                    aria-label={`Choose from ${orderedVariants.length} shades`}
                                    className="min-w-9 min-h-9 px-2 flex items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                                >
                                    <span className="px-2 py-1 bg-slate-100 rounded-md text-[10px] font-semibold text-slate-700 hover:bg-pink-50 hover:text-[#be185d] transition-colors">
                                        +{orderedVariants.length - 3}
                                    </span>
                                </button>
                            )}
                        </div>
                        {selectedInlineVariant?.title && selectedInlineVariant.title !== "Default" && (
                            <p className="text-[11px] font-medium text-slate-600 truncate">
                                Shade: <span className="text-slate-900">{selectedInlineVariant.title}</span>
                            </p>
                        )}
                    </div>
                )}

                {/* RATING */}
                {averageRating > 0 && (
                    <div className="flex items-center gap-1.5 mt-1 mb-0.5">
                        <RatingStars rating={averageRating} size={10} />
                        <span className="text-[10px] font-medium text-slate-500">{averageRating.toFixed(1)}</span>
                    </div>
                )}

                {/* PRICE SECTION */}
                <div className="mt-auto pt-2.5 border-t border-slate-50">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[15px] font-bold text-slate-900 tracking-tight">
                            ₹{Math.round(salePrice).toLocaleString("en-IN")}
                        </span>
                        {hasDiscount && (
                            <>
                                <span className="text-[11px] text-slate-500 line-through font-medium">
                                    ₹{Math.round(mrp).toLocaleString("en-IN")}
                                </span>
                                <span className="text-[10px] font-bold text-[#be185d]">{discountPercentage}% OFF</span>
                            </>
                        )}
                    </div>

                    {isEarlyAccessLive ? (
                        <div data-deal-callout="early-access" className="mt-1.5 rounded-md bg-pink-50 border border-pink-100 px-2 py-1">
                            <p className="text-[10px] font-bold text-[#fc2779] leading-tight">
                                {loyaltyTierLabel(resolvedTier)} Price · Get it for ₹{Math.round(salePrice).toLocaleString("en-IN")}
                            </p>
                            {discountAmount > 0 && (
                                <p className="text-[9px] font-semibold text-emerald-700 mt-0.5">
                                    Save ₹{Math.round(discountAmount).toLocaleString("en-IN")} with Early Access
                                </p>
                            )}
                        </div>
                    ) : flashSaleLive && discountAmount > 0 ? (
                        <div data-deal-callout="flash" className="mt-1.5 rounded-md bg-amber-50/90 border border-amber-200/80 px-2 py-1">
                            <p className="text-[10px] font-bold text-amber-900 leading-tight">
                                Flash Deal · Get it for ₹{Math.round(salePrice).toLocaleString("en-IN")}
                            </p>
                            <p className="text-[9px] font-semibold text-emerald-700 mt-0.5">
                                Save ₹{Math.round(discountAmount).toLocaleString("en-IN")}
                            </p>
                        </div>
                    ) : flashTeaser && teaserPricing?.isBetterThanRegular ? (
                        <div data-deal-callout="teaser" className="mt-1.5 rounded-md bg-gradient-to-r from-pink-50/90 to-rose-50/60 border border-pink-200/70 px-2 py-1">
                            <p className="text-[10px] font-bold text-[#fc2779] leading-tight">
                                {flashTeaser.activeTiers.length === 1
                                    ? `${loyaltyTierLabel(flashTeaser.activeTiers[0])} Price:`
                                    : flashTeaser.activeTiers.length > 1
                                    ? "Early Access Price:"
                                    : "Flash Price:"}{" "}
                                Get it for ₹{Math.round(teaserPricing.teaserPrice).toLocaleString("en-IN")}
                            </p>
                            {teaserPricing.discountPct > 0 && (
                                <p className="text-[9px] font-medium text-slate-600 mt-0.5">
                                    {flashTeaser.activeTiers.length > 0
                                        ? `${teaserPricing.discountPct}% off · Unlock with ${loyaltyTierLabel(flashTeaser.activeTiers[0])}`
                                        : `${teaserPricing.discountPct}% off when sale opens`}
                                </p>
                            )}
                        </div>
                    ) : hasDiscount ? (
                        <div className="mt-0.5">
                            <span className="text-[9px] font-bold text-emerald-600 tracking-tight">
                                You save ₹{Math.round(discountAmount).toLocaleString("en-IN")}
                            </span>
                        </div>
                    ) : null}

                    {lowStockLeft !== null && (
                        <p className="mt-1 text-[10px] font-bold text-amber-700">
                            Only {lowStockLeft} left in stock
                        </p>
                    )}

                    {activePromo?.type === 'gift' && !hasDiscount && (
                        <div className="mt-1">
                            <span className="text-[9px] font-bold text-purple-600 tracking-tight">
                                🎁 Free Gift available
                            </span>
                        </div>
                    )}
                    {activePromo?.type === 'bogo' && !hasDiscount && (
                        <div className="mt-1">
                            <span className="block text-[9px] font-bold text-[#fc2779] tracking-tight truncate">
                                🏷️ {activePromo.ruleName || "Buy X Get Y"}
                            </span>
                        </div>
                    )}
                    {activePromo?.type === 'gift' && hasDiscount && (
                        <div className="mt-0.5">
                            <span className="text-[9px] font-medium text-purple-500">
                                + Free Gift
                            </span>
                        </div>
                    )}
                    {activePromo?.type === 'bogo' && hasDiscount && (
                        <div className="mt-0.5">
                            <span className="block text-[9px] font-medium text-[#fc2779] truncate">
                                + {activePromo.ruleName || "BOGO"}
                            </span>
                        </div>
                    )}
                </div>
            </div>

            {/* ACTIONS ROW */}
            <div className="flex items-center gap-2 px-3 pb-3 pt-1">
                <button
                    type="button"
                    onClick={handleWishlistToggle}
                    disabled={isPending}
                    aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
                    aria-pressed={isWishlisted}
                    className="w-[38px] h-[38px] rounded-lg border border-slate-200 flex items-center justify-center shrink-0 hover:bg-slate-50 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                >
                    <Heart
                        className={`w-[17px] h-[17px] transition-colors ${isWishlisted ? "fill-[#fc2779] text-[#fc2779]" : "text-slate-600"
                            }`}
                    />
                </button>

                {productIsOutOfStock ? (
                    <div className="flex-1 h-[38px] rounded-lg bg-slate-100 flex items-center justify-center">
                        <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">OUT OF STOCK</span>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={handleAddToBag}
                        disabled={justAdded}
                        className={`flex-1 h-[38px] rounded-lg flex items-center justify-center text-[11px] font-semibold tracking-wide transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${justAdded
                                ? "bg-emerald-600 text-white"
                                : "bg-[#e11d74] text-white shadow-sm shadow-pink-200 hover:bg-[#c81865]"
                            }`}
                    >
                        {justAdded ? (
                            "ADDED ✓"
                        ) : (
                            hasVariants && !selectedInlineVariant ? "SELECT" : "ADD TO BAG"
                        )}
                    </button>
                )}
            </div>

            {/* VARIANT BOTTOM SHEET */}
            {mounted && createPortal(
                <AnimatePresence>
                    {showVariantSelector && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                onClick={() => setShowVariantSelector(false)}
                                className="fixed inset-0 z-[9999] bg-black/40"
                            />
                            <motion.div
                                role="dialog"
                                aria-modal="true"
                                aria-labelledby={`shade-sheet-${product.id}`}
                                initial={{ y: "100%" }}
                                animate={{ y: 0 }}
                                exit={{ y: "100%" }}
                                transition={{ type: "spring", damping: 28, stiffness: 220 }}
                                className="fixed bottom-0 left-0 right-0 z-[9999] bg-white rounded-t-2xl shadow-2xl max-h-[70vh] flex flex-col"
                            >
                                <div className="flex justify-center pt-3 pb-1">
                                    <div className="w-10 h-1 rounded-full bg-slate-300" />
                                </div>
                                <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
                                    <h3 id={`shade-sheet-${product.id}`} className="text-base font-bold text-slate-900">Select Shade</h3>
                                    <button type="button" aria-label="Close shade selector" onClick={() => setShowVariantSelector(false)} className="p-1 rounded-lg hover:rotate-90 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]">
                                        <X className="w-5 h-5 text-slate-500" />
                                    </button>
                                </div>
                                <div className="overflow-y-auto flex-1 px-6 py-4 space-y-2">
                                    {variants.map((v: any) => {
                                        const vStock = Number(v.stock || 0)
                                        const isVOut = vStock <= 0
                                        const vBase = Number(v.price)
                                        const vMrp = Number(v.mrp || vBase)
                                        const variantPricing = variantFlashPricing(v, product, sales, now, resolvedTier)
                                        const vSale = variantPricing.salePrice

                                        return (
                                            <button
                                                key={v.id}
                                                disabled={isVOut}
                                                onClick={() => {
                                                    hapticLight()
                                                    addItem({
                                                        id: v.id,
                                                        productId: product.id,
                                                        variantId: v.id,
                                                        name: product.name,
                                                        price: vSale,
                                                        regularPrice: variantPricing.regularPrice,
                                                        mrp: vMrp,
                                                        originalPrice: vMrp,
                                                        image: v.image_url || product.thumbnail_url,
                                                        quantity: 1,
                                                        variantTitle: v.title,
                                                        categoryId: product.category_id,
                categoryIds: productCategoryIds,
                brand: product.brand || '',
                                                        stock: vStock,
                                                    })
                                                    setShowVariantSelector(false)
                                                    setJustAdded(true)
                                                    setTimeout(() => setJustAdded(false), 1500)
                                                }}
                                                className={`w-full flex items-center justify-between p-4 rounded-xl border transition-all ${isVOut
                                                        ? "opacity-40 cursor-not-allowed border-slate-100 bg-slate-50"
                                                        : "border-slate-100 hover:border-[#fc2779]/30 hover:bg-[#fc2779]/5"
                                                    }`}
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div
                                                        className="w-10 h-10 rounded-lg border border-slate-100"
                                                        style={{ backgroundColor: v.hex_code || "#f1f5f9" }}
                                                    >
                                                        {!v.hex_code && (
                                                            <div className="w-full h-full flex items-center justify-center">
                                                                <Palette className="w-5 h-5 text-slate-300" />
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="text-left">
                                                        <p className="text-sm font-medium text-slate-900">{v.title}</p>
                                                        <p className="text-xs font-semibold text-[#fc2779]">₹{Math.round(vSale).toLocaleString()}</p>
                                                    </div>
                                                </div>
                                                {!isVOut && (
                                                    <div className="w-7 h-7 rounded-full border border-slate-200 flex items-center justify-center">
                                                        <Plus className="w-3.5 h-3.5 text-slate-400" />
                                                    </div>
                                                )}
                                            </button>
                                        )
                                    })}
                                </div>
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>,
                document.body
            )}
        </div>
    )
}
