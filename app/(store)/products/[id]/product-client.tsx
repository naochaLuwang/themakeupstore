"use client"

import { ProductNavigation } from "@/components/store/product-navigation"
import { Suspense, use, useState, useEffect, useMemo, useRef, useCallback } from "react"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { createClient } from "@/utils/supabase/client"
import { useCart } from "@/components/store/use-cart"
import { useRecentlyViewed } from "@/hooks/use-recently-viewed"
import { ProductCard } from "@/components/store/product-card"
import {
    Heart, ShoppingBag, Star, Share2, Store, MapPin,
    ShieldCheck, RotateCcw, ChevronDown, ChevronUp, ChevronRight, Check, X, Plus, Minus, Bell,
    Search, ZoomIn, ZoomOut, ChevronLeft, Maximize2, Coins, Truck, Columns2, Lock, Ticket, ScanFace
} from "lucide-react"
import { FREE_SHIPPING_THRESHOLD } from "@/lib/cart-constants"
import { toast } from "sonner"
import { Capacitor } from "@capacitor/core"
import { Share } from "@capacitor/share"
import { submitStockNotification } from "@/app/actions/back-in-stock"
import { ReviewModal } from "@/components/store/review-modal"
import { ReviewCard } from "@/components/store/review-card"
import { useFlashSales } from "@/components/store/flash-sales-provider"
import { useFlashSaleClock } from "@/hooks/use-flash-sale-clock"
import { useProductPromo } from "@/components/store/promotion-badge-context"
import { outOfStockLast, productInStock } from "@/lib/product-stock"
import { computeRatingDistribution, doesReviewMatchProfile, filterReviews, type ReviewFilterMode, type ReviewPhotoItem } from "@/lib/review-utils"
import { isInGuestWishlist, toggleGuestWishlist } from "@/lib/guest-wishlist"
import { hapticLight } from "@/lib/haptics"
import { invalidateWishlistBatchCache } from "@/lib/product-card-batch"
import type { CatalogProduct } from "@/lib/storefront-catalog"
import type { ProductRecommendationsData } from "./page"

type SortOption = "newest" | "price_asc" | "price_desc" | "name"

function stripHtml(html: string): string {
    return html
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/p>/gi, "\n\n")
        .replace(/<li>/gi, "\n• ")
        .replace(/<\/li>/gi, "")
        .replace(/<strong>/gi, "")
        .replace(/<\/strong>/gi, "")
        .replace(/<b>/gi, "")
        .replace(/<\/b>/gi, "")
        .replace(/<em>/gi, "")
        .replace(/<\/em>/gi, "")
        .replace(/<[^>]*>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
}

import { flashSaleIsEarlyAccess, pickFlashSaleTeaser, variantFlashPricing, variantFlashTeaserPricing, type FlashSaleRow } from "@/lib/flash-sale-helper"
import type { LoyaltyTier } from "@/lib/loyalty-tiers"
import { ProductDealBox, ProductGalleryRibbon } from "@/components/store/product-deal-box"
import { ProductQASection } from "@/components/store/product-qa"
import { ShadeCompareModal } from "@/components/store/shade-compare-modal"
import { detectTryOnProfile, isValidTryOnHex } from "@/lib/virtual-try-on"

const DynamicVirtualTryOnModal = dynamic(
    () => import("@/components/store/virtual-try-on-modal").then((m) => ({ default: m.VirtualTryOnModal })),
    { ssr: false }
)
import { isAiChatEnabled, openBeautyAdvisor } from "@/components/store/beauty-advisor-widget"
import { PdpPincodeChecker } from "@/components/store/pdp-pincode-checker"
import { buildPincodeQuote } from "@/lib/pincode-delivery"
import { ProductDetailsTabs } from "@/components/store/product-details-tabs"
import { closestVariantForTone, evaluateBeautyFit, isFaceShadeProduct, type BeautyProfileData } from "@/lib/beauty-profile"
import { pickRoutinePairCandidate, type RoutinePairingCategory, type RoutinePairingProduct } from "@/lib/routine-pairing"
import type { ProductQuestionRow } from "@/app/actions/product-qa"

import { bestCouponForItem, bestCouponOfferForItem, checkPromoEligibility } from "@/lib/promo-helper"

interface ProductPromoRow {
    id: string
    code: string
    value: string
    label: string
    unlocked: boolean
    hint: string
    price?: number | null
}

function PromoCodeList({
    promos,
    showAll,
    copiedCode,
    onCopy,
    nonCombinable,
}: {
    promos: ProductPromoRow[]
    showAll: boolean
    copiedCode: string | null
    onCopy: (code: string) => void
    nonCombinable: boolean
}) {
    if (promos.length === 0) return null
    return (
        <div data-product-promos className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                    <Ticket className="h-3.5 w-3.5 text-[#fc2779]" />
                    Coupons for this product
                </span>
                <span className="text-[10px] font-bold text-slate-400">
                    {promos.length} available
                </span>
            </div>
            {nonCombinable && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">
                    Coupons can&apos;t be combined with Buy 2 Get 1 or a free-gift offer.
                </p>
            )}
            {promos.map((promo) => (
                <div
                    key={promo.id}
                    className={`flex items-start gap-3 rounded-2xl border p-3 shadow-sm ${promo.unlocked && !nonCombinable
                        ? "border-pink-200 bg-gradient-to-b from-pink-50/60 to-white"
                        : "border-slate-200 bg-white"
                        }`}
                >
                    <div
                        className={`flex w-14 shrink-0 flex-col items-center justify-center rounded-xl px-1 py-2 ${promo.unlocked && !nonCombinable ? "bg-pink-100 text-[#fc2779]" : "bg-slate-100 text-slate-400"
                            }`}
                    >
                        <span className="text-sm font-black leading-none">{promo.value}</span>
                        <span className="mt-1 text-[9px] font-black uppercase tracking-wider">OFF</span>
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                            <span
                                className={`truncate font-mono text-xs font-black uppercase tracking-wider ${promo.unlocked && !nonCombinable ? "text-slate-900" : "text-slate-500"
                                    }`}
                            >
                                {promo.code}
                            </span>
                            {(!promo.unlocked || nonCombinable) && <Lock className="h-3 w-3 shrink-0 text-slate-400" />}
                        </div>
                        <p className="mt-0.5 whitespace-pre-line break-words text-[11px] text-slate-500">{promo.label}</p>
                        {promo.price != null && !nonCombinable && (
                            <p className="mt-1 text-[11px] font-bold text-emerald-700">
                                Pay ₹{promo.price.toLocaleString("en-IN")} with this coupon
                            </p>
                        )}
                        <p
                            className={`mt-0.5 whitespace-pre-line break-words text-[10px] ${promo.unlocked && !nonCombinable ? "font-semibold text-emerald-700" : "text-slate-400"
                                }`}
                        >
                            {nonCombinable
                                ? "Not combinable with the current offer"
                                : promo.unlocked
                                    ? "Unlocked — use it in your bag"
                                    : promo.hint}
                        </p>
                    </div>
                    {promo.unlocked && !nonCombinable && (
                        <button
                            type="button"
                            onClick={() => onCopy(promo.code)}
                            aria-label={`Copy coupon code ${promo.code}`}
                            className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition-colors ${copiedCode === promo.code
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-[#fc2779] text-white hover:bg-[#e0226b]"
                                }`}
                        >
                            {copiedCode === promo.code ? <><Check className="h-3.5 w-3.5" /> Copied</> : "Copy"}
                        </button>
                    )}
                </div>
            ))}
            {showAll && (
                <Link
                    href="/offers"
                    className="flex items-center justify-center gap-1 text-[11px] font-bold text-[#fc2779] hover:underline"
                >
                    View all offers <ChevronRight className="w-3 h-3" />
                </Link>
            )}
        </div>
    )
}

function CouponPriceCallout({
    code,
    price,
    saving,
    minOrder,
    locked,
    onClick,
}: {
    code: string
    price: number
    saving?: number
    minOrder?: number
    locked: boolean
    onClick: () => void
}) {
    return (
        <button
            type="button"
            data-coupon-price
            data-coupon-locked={locked ? "true" : "false"}
            onClick={onClick}
            aria-label={`Get it for ${price} rupees with offers. Show coupon ${code}.`}
            className="group mt-1.5 flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg border-l-2 border-emerald-500 py-0.5 pl-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
        >
            <span className="text-[11px] font-semibold text-slate-600">Get it for</span>
            <span className="text-[15px] font-black tracking-tight text-emerald-700">
                ₹{price.toLocaleString("en-IN")}
            </span>
            <span className="text-[11px] font-semibold text-slate-600">with offers</span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-emerald-700">
                {locked
                    ? `Min ₹${Number(minOrder || 0).toLocaleString("en-IN")}`
                    : `Save ₹${Math.round(Number(saving || 0)).toLocaleString("en-IN")}`}
            </span>
            <ChevronRight className="h-3.5 w-3.5 text-emerald-600 transition-transform group-hover:translate-x-0.5" />
        </button>
    )
}

function calculateDiscountPercentage(finalPrice: number, originalPrice: number): number {
    if (originalPrice <= 0) return 0
    return Math.round(((originalPrice - finalPrice) / originalPrice) * 100)
}

function SuspendedProductQA({
    productId,
    initialQuestions,
    questionsPromise,
}: {
    productId: string
    initialQuestions: ProductQuestionRow[]
    questionsPromise?: Promise<ProductQuestionRow[]>
}) {
    const resolvedQuestions = questionsPromise ? use(questionsPromise) : initialQuestions
    return <ProductQASection productId={productId} initialQuestions={resolvedQuestions} />
}

type RoutinePairCandidate = NonNullable<ReturnType<typeof pickRoutinePairCandidate>>

const EMPTY_RECOMMENDATIONS: ProductRecommendationsData = { similarProducts: [], brandProducts: [] }

function SuspendedRoutinePairCard({
    variant,
    pairCandidatesPromise,
    initialPairCandidates,
    recommendationsPromise,
    product,
    allCategories,
    cartItems,
    flashSales,
    flashNow,
    userTier,
    beautyProfile,
    currentPrice,
    onAddRoutinePair,
}: {
    variant: "mobile" | "desktop"
    pairCandidatesPromise?: Promise<RoutinePairingProduct[]>
    initialPairCandidates: RoutinePairingProduct[]
    recommendationsPromise?: Promise<ProductRecommendationsData>
    product: Parameters<typeof pickRoutinePairCandidate>[0]["currentProduct"]
    allCategories: RoutinePairingCategory[]
    cartItems: Array<{ productId?: string }>
    flashSales: FlashSaleRow[]
    flashNow: number
    userTier: LoyaltyTier | null
    beautyProfile: BeautyProfileData | null
    currentPrice: number
    onAddRoutinePair: (candidate: RoutinePairCandidate) => void
}) {
    const streamedCandidates = pairCandidatesPromise ? use(pairCandidatesPromise) : initialPairCandidates
    const recs = recommendationsPromise ? use(recommendationsPromise) : EMPTY_RECOMMENDATIONS
    const candidate = useMemo(() => {
        const cartProductIds = cartItems.map((item) => item.productId).filter((id): id is string => Boolean(id))
        return pickRoutinePairCandidate({
            currentProduct: product,
            candidates: [...streamedCandidates, ...(recs.brandProducts as RoutinePairingProduct[]), ...(recs.similarProducts as RoutinePairingProduct[])],
            categories: allCategories,
            cartProductIds,
            flashSales,
            flashNow,
            userTier,
            beautyProfile,
            currentPrice,
        })
    }, [product, streamedCandidates, recs.brandProducts, recs.similarProducts, allCategories, cartItems, flashSales, flashNow, userTier, beautyProfile, currentPrice])

    if (!candidate) return null

    const isMobile = variant === "mobile"
    return (
        <div className={isMobile ? "mx-4 my-4 rounded-xl border border-stone-200 bg-[#FDFBF7] p-3.5 space-y-2.5" : "rounded-xl border border-stone-200 bg-[#FDFBF7] p-4 space-y-2.5"}>
            <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Complete Your Routine</p>
                <span className={`${isMobile ? "text-[10px]" : "text-[11px]"} font-medium text-[#fc2779] truncate`}>{candidate.reason}</span>
            </div>
            <div className="flex items-center gap-3">
                <Link href={`/products/${candidate.product.id}`} className="relative w-12 h-12 rounded-lg border border-stone-200 bg-white overflow-hidden shrink-0">
                    {candidate.product.thumbnail_url ? (
                        <Image src={candidate.product.thumbnail_url} alt={candidate.product.name} fill sizes="48px" className="object-cover" />
                    ) : null}
                </Link>
                <div className="min-w-0 flex-1">
                    <Link href={`/products/${candidate.product.id}`} className={`${isMobile ? "text-xs" : "text-sm"} font-semibold text-gray-900 line-clamp-1 hover:underline`}>
                        {candidate.product.name}
                    </Link>
                    <p className={`${isMobile ? "text-[11px]" : "text-xs"} text-gray-500`}>
                        + ₹{Math.round(candidate.price).toLocaleString("en-IN")}
                        {candidate.variant.title && candidate.variant.title !== "Default"
                            ? (isMobile ? ` (${candidate.variant.title})` : ` · Shade: ${candidate.variant.title}`)
                            : ""}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => onAddRoutinePair(candidate)}
                    className={isMobile
                        ? "h-8 px-3 rounded-lg bg-slate-900 text-white text-[11px] font-semibold shrink-0 hover:bg-black transition-colors"
                        : "h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold shrink-0 hover:bg-black transition-colors"}
                >
                    {isMobile ? "Add Pair" : "Add Both to Bag"}
                </button>
            </div>
        </div>
    )
}

function SuspendedProductRecommendations({
    variant,
    brand,
    recommendationsPromise,
}: {
    variant: "mobile" | "desktop"
    brand?: string | null
    recommendationsPromise?: Promise<ProductRecommendationsData>
}) {
    const { similarProducts, brandProducts } = recommendationsPromise ? use(recommendationsPromise) : EMPTY_RECOMMENDATIONS
    if (variant === "mobile") {
        return (
            <>
                {similarProducts.length > 0 && (
                    <div className="py-4">
                        <h3 className="text-sm font-semibold text-gray-900 px-4 mb-3">Similar Products</h3>
                        <div className="flex gap-3 overflow-x-auto px-4 no-scrollbar snap-x snap-mandatory scroll-pl-4">
                            {similarProducts.map((item) => (
                                <div key={item.id} className="w-40 shrink-0 snap-start">
                                    <ProductCard product={item} />
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                {brandProducts.length > 0 && brand && (
                    <div className="py-4">
                        <h3 className="text-sm font-semibold text-gray-900 px-4 mb-3">
                            More from <span className="text-[#fc2779]">{brand}</span>
                        </h3>
                        <div className="flex gap-3 overflow-x-auto px-4 no-scrollbar snap-x snap-mandatory scroll-pl-4">
                            {brandProducts.map((item) => (
                                <div key={item.id} className="w-40 shrink-0 snap-start">
                                    <ProductCard product={item} />
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </>
        )
    }

    return (
        <>
            {similarProducts.length > 0 && (
                <div className="max-w-7xl mx-auto px-8 py-8 border-t border-gray-100">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">Similar Products</h3>
                    <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                        {similarProducts.map((item) => (
                            <div key={item.id} className="w-48 shrink-0">
                                <ProductCard product={item} />
                            </div>
                        ))}
                    </div>
                </div>
            )}
            {brandProducts.length > 0 && brand && (
                <div className="max-w-7xl mx-auto px-8 py-8 border-t border-gray-100">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">
                        More from <span className="text-[#fc2779]">{brand}</span>
                    </h3>
                    <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                        {brandProducts.map((item) => (
                            <div key={item.id} className="w-48 shrink-0">
                                <ProductCard product={item} />
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </>
    )
}

export default function ProductClient({ initialProduct, activeBXGY, activeGift, initialFlashSales = [], initialUserTier = null, brandLink, initialQuestions = [], questionsPromise, initialBeautyProfile = null, initialPairCandidates = [], pairCandidatesPromise, recommendationsPromise, allCategories = [], initialVariantId = null, orderedVariantIds = [], promoCodes = [] }: { initialProduct: any; activeBXGY?: any; activeGift?: any; initialFlashSales?: FlashSaleRow[]; initialUserTier?: LoyaltyTier | null; brandLink?: string | null; initialQuestions?: ProductQuestionRow[]; questionsPromise?: Promise<ProductQuestionRow[]>; initialBeautyProfile?: BeautyProfileData | null; initialPairCandidates?: RoutinePairingProduct[]; pairCandidatesPromise?: Promise<RoutinePairingProduct[]>; recommendationsPromise?: Promise<ProductRecommendationsData>; allCategories?: RoutinePairingCategory[]; initialVariantId?: string | null; orderedVariantIds?: string[]; promoCodes?: any[] }) {
    const orderedVariantSet = useMemo(() => new Set(orderedVariantIds), [orderedVariantIds])
    const router = useRouter()
    const supabase = createClient()
    const { sales: liveFlashSales, loaded: flashLoaded, userTier: contextUserTier } = useFlashSales()
    const flashSales = flashLoaded ? liveFlashSales : initialFlashSales
    const userTier = flashLoaded ? contextUserTier : (initialUserTier ?? contextUserTier)
    const flashNow = useFlashSaleClock(flashSales, userTier)
    const getVariantPrice = (variant: any) => variantFlashPricing(variant, initialProduct, flashSales, flashNow, userTier)
    const addItem = useCart((s) => s.addItem)
    const openDrawer = useCart((s) => s.openDrawer)
    const addToRecentlyViewed = useRecentlyViewed((s) => s.addItem)

    // Use context as fallback when server-side query fails
    const productCategoryIds = useMemo(() => [
        ...(initialProduct.category_id ? [initialProduct.category_id] : []),
        ...(initialProduct.product_categories || []).map((pc: any) => pc.category_id).filter(Boolean)
    ], [initialProduct.category_id, initialProduct.product_categories])
    const { activePromo } = useProductPromo(initialProduct.id, initialProduct.category_id, initialProduct.brand, productCategoryIds)
    const resolvedBXGY = activeBXGY || (activePromo?.type === 'bogo' ? { name: activePromo.ruleName, buy_quantity: 2, pricing_mode: activePromo.pricingMode } : null)

    const tryOnCategoryTokens = useMemo(() => {
        const catMap = new Map(allCategories.map((c: any) => [c.id, [c.name, c.slug]]))
        return productCategoryIds.flatMap((cid: string) => catMap.get(cid) || [])
    }, [allCategories, productCategoryIds])

    const tryOnProfile = useMemo(
        () => detectTryOnProfile(initialProduct.name || "", tryOnCategoryTokens),
        [initialProduct.name, tryOnCategoryTokens]
    )

    const hasTryOnSwatches = useMemo(
        () => (initialProduct?.product_variants || []).some((v: any) => isValidTryOnHex(v.hex_code)),
        [initialProduct?.product_variants]
    )
    const resolvedGift = activeGift || (activePromo?.type === 'gift' ? {
        name: activePromo.ruleName,
        min_cart_amount: activePromo.minCartAmount,
        gift_product: activePromo.giftProduct,
        gift_product_ref: null,
        gift_quantity: activePromo.giftQuantity || 1,
    } : null)

    const cartItems = useCart((s) => s.items)
    const cartSubtotal = useMemo(() => cartItems.filter((i: any) => !i.is_gift && !i.is_bxgy_free).reduce((s: number, i: any) => s + i.price * i.quantity, 0), [cartItems])
    const giftQualified = useMemo(() => {
        if (!resolvedGift?.min_cart_amount) return true
        return cartSubtotal >= resolvedGift.min_cart_amount
    }, [resolvedGift?.min_cart_amount, cartSubtotal])
    const giftRemaining = useMemo(() => {
        if (!resolvedGift?.min_cart_amount) return 0
        return Math.max(0, resolvedGift.min_cart_amount - cartSubtotal)
    }, [resolvedGift?.min_cart_amount, cartSubtotal])

    const [copiedPromoCode, setCopiedPromoCode] = useState<string | null>(null)
    const copyPromoCode = useCallback((code: string) => {
        navigator.clipboard.writeText(code).then(() => {
            setCopiedPromoCode(code)
            setTimeout(() => setCopiedPromoCode(null), 2000)
        }).catch(() => { })
    }, [])

    // Promo codes for this product. They stay locked until the bag has enough eligible value.
    const productPromoRows = useMemo(() => {
        const bag = cartItems
            .filter((i: any) => !i.is_gift && !i.is_bxgy_free)
            .map((i: any) => ({
                productId: String(i.productId || i.id || ""),
                categoryId: String(i.categoryId || i.categoryIds?.[0] || ""),
                price: Number(i.price || 0),
                quantity: Number(i.quantity || 1),
            }))
        return (promoCodes as any[])
            .map((promo: any) => {
                const { isEligible, eligibleSubtotal, eligibleItems } = checkPromoEligibility(promo, bag)
                const min = Number(promo.min_order_amount || 0)
                const value = Number(promo.discount_value || 0)
                const offerValue = promo.discount_type === "percentage"
                    ? `${value}%`
                    : `₹${value.toLocaleString("en-IN")}`
                const remaining = Math.max(0, min - eligibleSubtotal)
                const hint = isEligible
                    ? ""
                    : eligibleItems.length === 0
                        ? "Add this product to your bag to unlock"
                        : `Add ₹${remaining.toLocaleString("en-IN")} more to unlock`
                return {
                    id: String(promo.id),
                    code: String(promo.code),
                    value: offerValue,
                    label: String(promo.description || "").trim() || (min > 0 ? `On orders above ₹${min.toLocaleString("en-IN")}` : "No minimum order"),
                    unlocked: isEligible,
                    hint,
                    min,
                }
            })
            .sort((a, b) => a.min - b.min)
            .slice(0, 3)
    }, [promoCodes, cartItems])

    const [product, setProduct] = useState(initialProduct)
    const [activeImage, setActiveImage] = useState(0)
    const [showLightbox, setShowLightbox] = useState(false)
    const [lightboxScale, setLightboxScale] = useState(1)
    const [lightboxPan, setLightboxPan] = useState({ x: 0, y: 0 })
    const [dragging, setDragging] = useState(false)
    const pinchRef = useRef<{ initialDist: number; initialScale: number } | null>(null)
    const dragRef = useRef<{ startX: number; startY: number; startPanX: number; startPanY: number } | null>(null)
    const [selectedVariant, setSelectedVariant] = useState<any>(null)
    const [selectedVariantData, setSelectedVariantData] = useState<any>(null)
    const [descExpanded, setDescExpanded] = useState(false)
    const [variantModalVisible, setVariantModalVisible] = useState(false)
    const [couponSheetVisible, setCouponSheetVisible] = useState(false)
    const [compareShadesOpen, setCompareShadesOpen] = useState(false)
    const [tryOnOpen, setTryOnOpen] = useState(false)
    const [addedPopup, setAddedPopup] = useState<{
        name: string
        variantTitle?: string | null
        image?: string | null
        price: number
        pairName?: string | null
    } | null>(null)
    const addedPopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const [notifyModalVisible, setNotifyModalVisible] = useState(false)
    const [notifyNotice, setNotifyNotice] = useState<{ type: "error" | "success"; text: string } | null>(null)
    const [shareCopied, setShareCopied] = useState(false)
    const [reviewsModalVisible, setReviewsModalVisible] = useState(false)
    const [inlineReviewMode, setInlineReviewMode] = useState<ReviewFilterMode>("all")
    const [activeReviewPhoto, setActiveReviewPhoto] = useState<ReviewPhotoItem | null>(null)
    const [onlyInStockShades, setOnlyInStockShades] = useState(false)
    const [reviewDeepLink, setReviewDeepLink] = useState<{ openSubmit: boolean; shade: string | null }>({
        openSubmit: false,
        shade: null,
    })

    const productReviews = initialProduct.product_reviews || []
    const initialAvgRating = productReviews.length > 0
        ? Math.round(productReviews.reduce((sum: number, r: any) => sum + r.rating, 0) / productReviews.length * 10) / 10
        : 0

    const [averageRating, setAverageRating] = useState(initialAvgRating)
    const [totalReviews, setTotalReviews] = useState(productReviews.length)
    const reviewDistribution = useMemo(() => computeRatingDistribution(productReviews), [productReviews])
    const hasBeautyProfileReviewFilter = Boolean(initialBeautyProfile && (initialBeautyProfile.skinType || initialBeautyProfile.skinTone))
    const profileMatchingReviewsCount = useMemo(
        () => (hasBeautyProfileReviewFilter ? productReviews.filter((r: any) => doesReviewMatchProfile(r, initialBeautyProfile)).length : 0),
        [productReviews, hasBeautyProfileReviewFilter, initialBeautyProfile]
    )
    const inlineFilteredReviews = useMemo(
        () => filterReviews(productReviews, { mode: inlineReviewMode, beautyProfile: initialBeautyProfile }),
        [productReviews, inlineReviewMode, initialBeautyProfile]
    )
    const [isWishlisted, setIsWishlisted] = useState(false)
    const [wishlistLoading, setWishlistLoading] = useState(false)
    const [user, setUser] = useState<any>(null)

    const scrollRef = useRef<HTMLDivElement>(null)
    const imageContainerRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        if (typeof window === "undefined") return
        const params = new URLSearchParams(window.location.search)
        if (params.get("review") === "1") {
            setReviewDeepLink({
                openSubmit: true,
                shade: params.get("shade")?.trim() || null,
            })
            setReviewsModalVisible(true)
        }
    }, [initialProduct.id])

    useEffect(() => {
        addToRecentlyViewed({
            id: initialProduct.id, name: initialProduct.name, slug: initialProduct.slug,
            base_price: initialProduct.base_price, thumbnail_url: initialProduct.thumbnail_url,
            category_id: initialProduct.category_id, product_categories: initialProduct.product_categories || [],
            brand: initialProduct.brand, discount_type: initialProduct.discount_type,
            discount_value: initialProduct.discount_value, has_variants: initialProduct.has_variants,
            status: initialProduct.status, product_variants: initialProduct.product_variants || [],
        })

        const init = async () => {
            try {
                const { data: { user: u } } = await supabase.auth.getUser()
                setUser(u)

                if (u) {
                    const { data: wl } = await supabase
                        .from("wishlist")
                        .select("id")
                        .eq("user_id", u.id)
                        .eq("product_id", initialProduct.id)
                        .single()
                    if (wl) setIsWishlisted(true)
                } else {
                    setIsWishlisted(isInGuestWishlist(initialProduct.id))
                }
            } catch (e) {
                console.error("Failed to initialize product page", e)
            }
        }
        init()
    }, [])

    useEffect(() => {
        if (!variantModalVisible && !notifyModalVisible && !showLightbox && !couponSheetVisible) return
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return
            if (showLightbox) setShowLightbox(false)
            else if (couponSheetVisible) setCouponSheetVisible(false)
            else if (notifyModalVisible) setNotifyModalVisible(false)
            else if (variantModalVisible) setVariantModalVisible(false)
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [variantModalVisible, notifyModalVisible, showLightbox, couponSheetVisible])

    useEffect(() => {
        if (product?.product_variants?.length > 0) {
            const urlVariant =
                initialVariantId ||
                (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("variant") : null)
            const requested = urlVariant
                ? product.product_variants.find((v: any) => v.id === urlVariant)
                : null
            const first = requested || product.product_variants.find((v: any) => v.stock > 0) || product.product_variants[0]
            const vp = getVariantPrice(first)
            const variantImages = (first.variant_images || [])
                .sort((a: any, b: any) => (a.position || 0) - (b.position || 0))
                .map((vi: any) => vi.url)
                .filter(Boolean)
            setSelectedVariant(first.id)
            setSelectedVariantData({
                id: first.id,
                title: first.title,
                price: first.price,
                calculated_price: vp.salePrice,
                mrp: vp.mrp,
                image_url: first.image_url || null,
                stock: first.stock,
                hex_code: first.hex_code,
                images: variantImages.length > 0 ? variantImages : (first.image_url ? [first.image_url] : []),
            })
        }
    }, [product?.product_variants, initialVariantId])

    useEffect(() => {
        setActiveImage(0)
        if (scrollRef.current) scrollRef.current.scrollLeft = 0
        if (typeof window === "undefined" || !selectedVariant || (product?.product_variants?.length || 0) <= 1) return
        try {
            const url = new URL(window.location.href)
            if (url.searchParams.get("variant") !== selectedVariant) {
                url.searchParams.set("variant", selectedVariant)
                window.history.replaceState(null, "", url.pathname + url.search + url.hash)
            }
        } catch { /* ignore history restrictions */ }
    }, [selectedVariant, product?.product_variants?.length])

    const currentVariant = product.product_variants?.find((v: any) => v.id === selectedVariantData?.id)
    const currentPricing = currentVariant ? getVariantPrice(currentVariant) : null
    const activeFlashSale = currentPricing?.flashSale || null
    const isEarlyAccessLive = !!activeFlashSale && flashSaleIsEarlyAccess(activeFlashSale, flashNow, userTier)
    const flashTeaser = useMemo(() => {
        if (activeFlashSale) return null
        const variantIds = (initialProduct.product_variants || []).map((v: { id: string }) => v.id)
        return pickFlashSaleTeaser(flashSales, initialProduct.id, productCategoryIds, initialProduct.brand || null, variantIds, flashNow, userTier)
    }, [activeFlashSale, flashSales, initialProduct.id, initialProduct.brand, initialProduct.product_variants, productCategoryIds, flashNow, userTier])
    const teaserVariant = currentVariant || initialProduct.product_variants?.find((v: any) => Number(v.stock || 0) > 0) || initialProduct.product_variants?.[0] || { id: initialProduct.id, price: Number(initialProduct.base_price || 0) }
    const teaserPricing = useMemo(
        () => variantFlashTeaserPricing(teaserVariant, initialProduct, flashTeaser),
        [teaserVariant, initialProduct, flashTeaser]
    )
    const currentSalePrice = currentPricing?.salePrice
    const sellingPrice = useMemo(() => {
        if (!product) return 0
        let price = product.base_price || 0
        if (product.has_variants && product.product_variants?.length > 0) {
            const prices = product.product_variants.map((v: any) => v.price).filter((p: number) => p > 0)
            if (prices.length > 0) price = Math.min(...prices)
        }
        return price
    }, [product])

    const finalPrice = selectedVariantData
        ? (currentSalePrice ?? selectedVariantData.calculated_price)
        : (calculateDiscountPercentage(0, 0) > 0 ? 0 : sellingPrice)
    const displayMrp = selectedVariantData?.price ?? sellingPrice
    const displayPrice = Number(currentSalePrice ?? finalPrice ?? sellingPrice ?? 0)
    const couponBlockedByOffer = !!resolvedBXGY || (!!resolvedGift && giftQualified)
    const bestCouponEstimate = useMemo(
        () => couponBlockedByOffer
            ? null
            : bestCouponForItem(promoCodes, { id: initialProduct.id, categoryIds: productCategoryIds }, displayPrice),
        [couponBlockedByOffer, promoCodes, initialProduct.id, productCategoryIds, displayPrice]
    )
    const lockedCouponEstimate = useMemo(
        () => bestCouponEstimate || couponBlockedByOffer
            ? null
            : bestCouponOfferForItem(promoCodes, { id: initialProduct.id, categoryIds: productCategoryIds }, displayPrice),
        [bestCouponEstimate, couponBlockedByOffer, promoCodes, initialProduct.id, productCategoryIds, displayPrice]
    )
    const productPromoRowsWithPrice = useMemo(
        () => productPromoRows.map((row) => {
            const promo = promoCodes.find((p) => String(p.id) === row.id)
            const estimate = !couponBlockedByOffer && promo
                ? bestCouponForItem([promo], { id: initialProduct.id, categoryIds: productCategoryIds }, displayPrice)
                : null
            return { ...row, price: estimate?.price ?? null }
        }),
        [productPromoRows, promoCodes, couponBlockedByOffer, initialProduct.id, productCategoryIds, displayPrice]
    )
    const coinsToEarn = Math.floor(displayPrice / 100)
    const qualifiesFreeShipping = displayPrice >= FREE_SHIPPING_THRESHOLD || cartSubtotal >= FREE_SHIPPING_THRESHOLD
    const discountPct = calculateDiscountPercentage(
        currentSalePrice ?? sellingPrice,
        displayMrp
    )

    const hasVariants = product?.has_variants && product?.product_variants?.length > 0
    const selectedVariantOOS = selectedVariantData?.stock != null && Number(selectedVariantData.stock) <= 0
    const productIsOutOfStock = !productInStock(product)
    const showOOSButton = productIsOutOfStock || (hasVariants && selectedVariant && selectedVariantOOS)

    const imageList = selectedVariantData?.images?.length
        ? selectedVariantData.images
        : selectedVariantData?.image_url
            ? [selectedVariantData.image_url]
            : product?.image_urls?.length
                ? product.image_urls
                : product?.thumbnail_url
                    ? [product.thumbnail_url]
                    : []

    const dismissAddedPopup = () => {
        if (addedPopupTimerRef.current) {
            clearTimeout(addedPopupTimerRef.current)
            addedPopupTimerRef.current = null
        }
        setAddedPopup(null)
    }

    const triggerAddedPopup = (info: {
        name: string
        variantTitle?: string | null
        image?: string | null
        price: number
        pairName?: string | null
    }) => {
        if (addedPopupTimerRef.current) clearTimeout(addedPopupTimerRef.current)
        setAddedPopup(info)
        addedPopupTimerRef.current = setTimeout(() => {
            setAddedPopup(null)
            addedPopupTimerRef.current = null
        }, 4500)
    }

    useEffect(() => {
        return () => {
            if (addedPopupTimerRef.current) clearTimeout(addedPopupTimerRef.current)
        }
    }, [])

    const handleNotifyMe = async (e: React.FormEvent) => {
        e.preventDefault()
        setNotifyNotice(null)
        const formElement = e.target as HTMLFormElement
        const formData = new FormData(formElement)
        const res = await submitStockNotification({
            userName: formData.get("name") as string,
            email: formData.get("email") as string,
            phone: formData.get("phone") as string,
            productId: product.id,
            variantId: selectedVariant || product.id,
        })
        if (res.success) {
            formElement.reset()
            setNotifyNotice({ type: "success", text: "Notification set! We'll alert you once it's restocked." })
            setTimeout(() => {
                setNotifyModalVisible(false)
                setNotifyNotice(null)
            }, 1400)
        } else {
            setNotifyNotice({ type: "error", text: res.error || "Something went wrong" })
        }
    }

    const addSelectedVariantToBag = (): boolean => {
        if (hasVariants && !selectedVariant) return false
        if (selectedVariantData?.stock === 0) return false

        const result = addItem({
            id: selectedVariant || product.id,
            productId: product.id,
            variantId: selectedVariant || product.id,
            name: product.name,
            price: currentSalePrice ?? selectedVariantData?.price ?? product.base_price ?? 0,
            regularPrice: currentPricing?.regularPrice,
            mrp: currentPricing?.mrp ?? selectedVariantData?.price ?? product.base_price ?? 0,
            originalPrice: currentPricing?.mrp ?? selectedVariantData?.price ?? product.base_price ?? 0,
            image: selectedVariantData?.image_url || product.thumbnail_url,
            quantity: 1,
            variantTitle: selectedVariantData?.title || "Standard",
            categoryId: product.category_id,
            categoryIds: productCategoryIds,
            brand: product.brand || '',
            stock: selectedVariantData?.stock || 0,
        })
        if (result?.capped) {
            toast.info(`Only ${result.maxQty} in stock — quantity capped`)
        }
        return true
    }

    const handleAddToBag = () => {
        if (!addSelectedVariantToBag()) return
        hapticLight()
        triggerAddedPopup({
            name: product.name,
            variantTitle: selectedVariantData?.title,
            image: selectedVariantData?.image_url || product.thumbnail_url,
            price: currentSalePrice ?? selectedVariantData?.price ?? product.base_price ?? 0,
        })
    }

    const handleBuyNow = () => {
        if (!addSelectedVariantToBag()) return
        router.push("/checkout")
    }

    const beautyCategoryNames = useMemo(
        () => (initialProduct.product_categories || []).map((entry: any) => entry?.category?.name).filter(Boolean) as string[],
        [initialProduct.product_categories]
    )

    const beautyFit = useMemo(
        () =>
            evaluateBeautyFit(
                {
                    name: initialProduct.name,
                    description: initialProduct.description,
                    ingredients: initialProduct.ingredients,
                    how_to_use: initialProduct.how_to_use,
                    categoryNames: beautyCategoryNames,
                    skin_types: initialProduct.skin_types,
                    fragrance_free: initialProduct.fragrance_free,
                },
                initialBeautyProfile
            ),
        [initialProduct.name, initialProduct.description, initialProduct.ingredients, initialProduct.how_to_use, initialProduct.skin_types, initialProduct.fragrance_free, beautyCategoryNames, initialBeautyProfile]
    )

    // Face shades only: lipsticks are chosen by look, not by skin tone
    const toneMatchVariantId = useMemo(() => {
        if (!initialBeautyProfile?.skinTone) return null
        if (!isFaceShadeProduct([initialProduct.name, ...beautyCategoryNames])) return null
        return closestVariantForTone(initialProduct.product_variants || [], initialBeautyProfile.skinTone)
    }, [initialProduct.name, initialProduct.product_variants, beautyCategoryNames, initialBeautyProfile])

    // Shown above "Complete Your Routine" on both layouts
    const beautyFitSection = (
        <section aria-labelledby="your-skin-heading" className="space-y-1.5 py-4 border-t border-stone-200">
            <div className="flex items-center justify-between gap-3">
                <h2 id="your-skin-heading" className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                    Your skin
                </h2>
                {beautyFit && (
                    <Link href="/profile" className="text-[11px] font-medium text-slate-500 underline underline-offset-2 hover:text-slate-900">
                        Edit profile
                    </Link>
                )}
            </div>
            {beautyFit ? (
                <>
                    <p
                        className={`text-sm font-medium ${
                            beautyFit.status === "caution"
                                ? "text-amber-800"
                                : beautyFit.status === "match"
                                  ? "text-emerald-700"
                                  : "text-slate-600"
                        }`}
                    >
                        {beautyFit.headline}
                    </p>
                    {beautyFit.reasons.length > 0 && <p className="text-xs text-slate-500">{beautyFit.reasons.join(" · ")}</p>}
                </>
            ) : (
                <p className="text-sm text-slate-600">
                    Add your skin type to see whether this suits you.{" "}
                    <Link href="/profile" className="font-medium text-slate-900 underline underline-offset-2">
                        Set up profile
                    </Link>
                </p>
            )}
        </section>
    )

    const allVariants = product?.product_variants || []
    const inStockVariantCount = useMemo(
        () => allVariants.filter((v: any) => v.stock == null || Number(v.stock) > 0).length,
        [allVariants]
    )
    const hasOutOfStockShades = allVariants.length > inStockVariantCount
    const displayedVariants = useMemo(() => {
        if (!onlyInStockShades) return allVariants
        return allVariants.filter((v: any) => v.id === selectedVariant || v.stock == null || Number(v.stock) > 0)
    }, [allVariants, onlyInStockShades, selectedVariant])

    const selectVariant = (v: any, closeModal = false) => {
        hapticLight()
        const vp = getVariantPrice(v)
        const variantImages = (v.variant_images || [])
            .sort((a: any, b: any) => (a.position || 0) - (b.position || 0))
            .map((vi: any) => vi.url)
            .filter(Boolean)
        setSelectedVariant(v.id)
        setSelectedVariantData({
            id: v.id, title: v.title, price: v.price,
            calculated_price: vp.salePrice, image_url: v.image_url || null,
            stock: v.stock, hex_code: v.hex_code,
            images: variantImages.length > 0 ? variantImages : (v.image_url ? [v.image_url] : []),
        })
        if (closeModal) setVariantModalVisible(false)
    }

    const handleAddRoutinePair = (candidate: RoutinePairCandidate) => {
        if (!addSelectedVariantToBag() || !candidate) return
        hapticLight()
        const { product: comp, variant: cv, price, mrp, regularPrice } = candidate
        const catIds = [
            ...(comp.category_id ? [comp.category_id] : []),
            ...(comp.product_categories || []).map((pc: any) => pc.category_id).filter(Boolean),
        ]
        addItem({
            id: cv.id,
            productId: comp.id,
            variantId: cv.id,
            name: comp.name,
            price,
            regularPrice,
            mrp,
            originalPrice: mrp,
            image: cv.image_url || comp.thumbnail_url || "",
            quantity: 1,
            variantTitle: cv.title || "Standard",
            categoryId: comp.category_id || "",
            categoryIds: catIds,
            brand: comp.brand || "",
            stock: Number(cv.stock || 0),
        })
        hapticLight()
        triggerAddedPopup({
            name: product.name,
            variantTitle: selectedVariantData?.title,
            image: selectedVariantData?.image_url || product.thumbnail_url,
            price: (currentSalePrice ?? selectedVariantData?.price ?? product.base_price ?? 0) + price,
            pairName: comp.name,
        })
    }

    const toggleWishlist = async () => {
        if (wishlistLoading) return
        hapticLight()
        if (!user) {
            const added = toggleGuestWishlist(product.id, selectedVariant)
            setIsWishlisted(added)
            invalidateWishlistBatchCache()
            window.dispatchEvent(new CustomEvent("wishlist-updated"))
            toast.success(added ? "Saved to wishlist" : "Removed from wishlist")
            return
        }
        const prev = isWishlisted
        setIsWishlisted(!prev)
        setWishlistLoading(true)
        try {
            if (prev) {
                await supabase.from("wishlist").delete().eq("user_id", user.id).eq("product_id", product.id)
            } else {
                const payload = selectedVariant
                    ? { user_id: user.id, product_id: product.id, variant_id: selectedVariant }
                    : { user_id: user.id, product_id: product.id }
                const { error } = await supabase.from("wishlist").insert(payload)
                if (error && selectedVariant) {
                    await supabase.from("wishlist").insert({ user_id: user.id, product_id: product.id })
                }
            }
            invalidateWishlistBatchCache()
            window.dispatchEvent(new CustomEvent("wishlist-updated"))
        } catch {
            setIsWishlisted(prev)
        } finally { setWishlistLoading(false) }
    }

    const handleImageScroll = useCallback(() => {
        if (imageContainerRef.current) {
            const scrollLeft = imageContainerRef.current.scrollLeft
            const width = imageContainerRef.current.clientWidth
            const index = Math.round(scrollLeft / width)
            setActiveImage(index)
        }
    }, [])

    const openLightbox = () => {
        setLightboxScale(1)
        setLightboxPan({ x: 0, y: 0 })
        setShowLightbox(true)
    }

    const closeLightbox = () => {
        setShowLightbox(false)
        setLightboxScale(1)
        setLightboxPan({ x: 0, y: 0 })
    }

    const lightboxPaginate = (dir: number) => {
        const next = (activeImage + dir + imageList.length) % imageList.length
        setActiveImage(next)
        setLightboxScale(1)
        setLightboxPan({ x: 0, y: 0 })
    }

    const getTouchDistance = (t1: React.Touch, t2: React.Touch) => {
        const dx = t1.clientX - t2.clientX
        const dy = t1.clientY - t2.clientY
        return Math.sqrt(dx * dx + dy * dy)
    }

    const onLightboxTouchStart = (e: React.TouchEvent) => {
        if (e.touches.length === 2) {
            e.preventDefault()
            pinchRef.current = { initialDist: getTouchDistance(e.touches[0], e.touches[1]), initialScale: lightboxScale }
        } else if (e.touches.length === 1 && lightboxScale > 1) {
            const t = e.touches[0]
            dragRef.current = { startX: t.clientX, startY: t.clientY, startPanX: lightboxPan.x, startPanY: lightboxPan.y }
            setDragging(true)
        }
    }

    const onLightboxTouchMove = (e: React.TouchEvent) => {
        if (e.touches.length === 2 && pinchRef.current) {
            e.preventDefault()
            const dist = getTouchDistance(e.touches[0], e.touches[1])
            const ratio = dist / pinchRef.current.initialDist
            setLightboxScale(Math.min(Math.max(pinchRef.current.initialScale * ratio, 1), 4))
        } else if (e.touches.length === 1 && dragRef.current) {
            e.preventDefault()
            const t = e.touches[0]
            const dx = t.clientX - dragRef.current.startX
            const dy = t.clientY - dragRef.current.startY
            const maxPan = lightboxScale * 120
            const nx = Math.min(Math.max(dragRef.current.startPanX + dx, -maxPan), maxPan)
            const ny = Math.min(Math.max(dragRef.current.startPanY + dy, -maxPan), maxPan)
            setLightboxPan({ x: nx, y: ny })
        }
    }

    const onLightboxTouchEnd = () => { pinchRef.current = null; dragRef.current = null; setDragging(false) }

    const onLightboxMouseDown = (e: React.MouseEvent) => {
        if (lightboxScale > 1) {
            e.preventDefault()
            dragRef.current = { startX: e.clientX, startY: e.clientY, startPanX: lightboxPan.x, startPanY: lightboxPan.y }
            setDragging(true)
        }
    }

    const onLightboxMouseMove = (e: React.MouseEvent) => {
        if (dragRef.current) {
            const dx = e.clientX - dragRef.current.startX
            const dy = e.clientY - dragRef.current.startY
            const maxPan = lightboxScale * 120
            const nx = Math.min(Math.max(dragRef.current.startPanX + dx, -maxPan), maxPan)
            const ny = Math.min(Math.max(dragRef.current.startPanY + dy, -maxPan), maxPan)
            setLightboxPan({ x: nx, y: ny })
        }
    }

    const onLightboxMouseUp = () => { dragRef.current = null; setDragging(false) }

    const onLightboxWheel = (e: React.WheelEvent) => {
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault()
            const delta = e.deltaY > 0 ? -0.2 : 0.2
            const next = Math.min(Math.max(lightboxScale + delta, 1), 4)
            setLightboxScale(next)
            if (next === 1) setLightboxPan({ x: 0, y: 0 })
        }
    }

    const [pincode, setPincode] = useState("")
    const [deliveryChecking, setDeliveryChecking] = useState(false)
    const [deliveryStatus, setDeliveryStatus] = useState<"idle" | "available" | "unavailable">("idle")
    const [deliveryZoneMeta, setDeliveryZoneMeta] = useState<{
        pincode: string
        areaName?: string | null
        zoneName?: string | null
        methodName?: string | null
        methodPrice: number
        deliveryTimeLabel: string
    } | null>(null)
    const [showPincodeInput, setShowPincodeInput] = useState(false)
    const [showPincodeList, setShowPincodeList] = useState(false)
    const [serviceablePincodes, setServiceablePincodes] = useState<any[]>([])
    const pincodesFetched = useRef(false)

    const openPincodeList = async () => {
        if (!pincodesFetched.current) {
            const { data } = await supabase
                .from("shipping_zones")
                .select("pincode, area_name, name, shipping_methods!inner(id)")
                .order("pincode")
            if (data) setServiceablePincodes(data)
            pincodesFetched.current = true
        }
        setShowPincodeList(true)
    }

    const selectPincode = (code: string) => {
        setShowPincodeList(false)
        setPincode(code)
        void checkDelivery(code)
    }

    const checkDelivery = async (prefillPin?: string) => {
        const clean = (prefillPin || pincode).trim()
        if (clean.length !== 6 || !/^\d{6}$/.test(clean)) return
        setDeliveryChecking(true)
        setDeliveryStatus("idle")
        try {
            const { data: zones } = await supabase
                .from("shipping_zones")
                .select("id, name, area_name")
                .eq("pincode", clean)
                .limit(1)
            const zone = zones?.[0]
            if (!zone) {
                setDeliveryZoneMeta(null)
                setDeliveryStatus("unavailable")
                setShowPincodeInput(false)
                setDeliveryChecking(false)
                return
            }
            const { data: methods } = await supabase
                .from("shipping_methods")
                .select("id, name, price, delivery_time_label")
                .eq("zone_id", zone.id)
                .eq("is_active", true)
                .order("price", { ascending: true })
                .limit(1)
            if (methods && methods.length > 0) {
                setDeliveryZoneMeta({
                    pincode: clean,
                    areaName: zone.area_name,
                    zoneName: zone.name,
                    methodName: methods[0].name,
                    methodPrice: Number(methods[0].price ?? 0),
                    deliveryTimeLabel: methods[0].delivery_time_label || "",
                })
                setDeliveryStatus("available")
                try { localStorage.setItem("tms:last_pincode", clean) } catch { /* ignore storage restrictions */ }
            } else {
                setDeliveryZoneMeta(null)
                setDeliveryStatus("unavailable")
            }
        } catch {
            setDeliveryZoneMeta(null)
            setDeliveryStatus("unavailable")
        }
        setShowPincodeInput(false)
        setDeliveryChecking(false)
    }

    const pincodeQuote = useMemo(() => {
        if (deliveryStatus !== "available" || !deliveryZoneMeta) return null
        return buildPincodeQuote({
            pincode: deliveryZoneMeta.pincode,
            areaName: deliveryZoneMeta.areaName,
            zoneName: deliveryZoneMeta.zoneName,
            methodName: deliveryZoneMeta.methodName,
            methodPrice: deliveryZoneMeta.methodPrice,
            deliveryTimeLabel: deliveryZoneMeta.deliveryTimeLabel,
            itemPrice: Number(currentSalePrice ?? finalPrice ?? sellingPrice ?? 0),
            cartSubtotal,
        })
    }, [deliveryStatus, deliveryZoneMeta, currentSalePrice, finalPrice, sellingPrice, cartSubtotal])

    useEffect(() => {
        let cancelled = false
            ; (async () => {
                if (user?.id) {
                    const { data: addr } = await supabase
                        .from("user_addresses")
                        .select("pincode")
                        .eq("user_id", user.id)
                        .order("is_default", { ascending: false })
                        .limit(1)
                        .maybeSingle()
                    if (!cancelled && addr?.pincode) {
                        setPincode(addr.pincode)
                        void checkDelivery(addr.pincode)
                        return
                    }
                }
                try {
                    const savedPin = localStorage.getItem("tms:last_pincode")
                    if (!cancelled && savedPin && /^\d{6}$/.test(savedPin)) {
                        setPincode(savedPin)
                        void checkDelivery(savedPin)
                    }
                } catch { /* ignore storage restrictions */ }
            })()
        return () => { cancelled = true }
    }, [user?.id])

    return (
        <div className="min-h-screen bg-white">
            <ProductNavigation name={product.name} category={product.product_categories?.find((c: { category?: { slug: string; name: string } | null }) => c.category)?.category} />
            {/* Mobile Layout */}
            <div className="md:hidden pb-36">
                {/* Image Gallery */}
                <div className="relative w-full bg-[#fafafa]">
                    <div
                        ref={imageContainerRef}
                        onScroll={handleImageScroll}
                        className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
                    >
                        {imageList.length > 1 ? (
                            imageList.map((img: string, i: number) => (
                                <div key={i} className="w-full shrink-0 snap-center">
                                    <div className="relative w-full" style={{ aspectRatio: "1 / 0.85" }} onClick={openLightbox}>
                                        <Image
                                            src={img}
                                            alt={`${product.name} ${i + 1}`}
                                            fill
                                            sizes="100vw"
                                            priority={i === 0}
                                            className="object-contain"
                                        />
                                    </div>
                                </div>
                            ))
                        ) : (
                            <div className="w-full shrink-0">
                                <div className="relative w-full" style={{ aspectRatio: "1 / 0.85" }} onClick={openLightbox}>
                                    <Image
                                        src={imageList[0] || "/placeholder.png"}
                                        alt={product.name}
                                        fill
                                        sizes="100vw"
                                        priority
                                        className="object-contain"
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                    <ProductGalleryRibbon
                        activeFlashSale={activeFlashSale}
                        isEarlyAccessLive={isEarlyAccessLive}
                        userTier={userTier}
                        flashTeaser={flashTeaser}
                    />
                </div>
                {imageList.length > 1 && (
                    <div className="flex justify-center gap-1.5 mt-2">
                        {imageList.map((_: string, i: number) => (
                            <div
                                key={i}
                                className={`h-1.5 rounded-full transition-all duration-300 ${activeImage === i ? "w-5 bg-[#fc2779]" : "w-1.5 bg-gray-300"}`}
                            />
                        ))}
                    </div>
                )}

                {/* Product Info */}
                <div className="px-4 pt-4">
                    {product.brand && (
                        brandLink ? (
                            <Link href={brandLink} className="text-[11px] font-black text-gray-400 uppercase tracking-[0.15em] underline decoration-black underline-offset-2 hover:text-gray-600 transition-colors">{product.brand}</Link>
                        ) : (
                            <p className="text-[11px] font-black text-gray-400 uppercase tracking-[0.15em]">{product.brand}</p>
                        )
                    )}
                    <h1 className="text-lg font-normal text-gray-900 mt-1 leading-snug">{product.name}</h1>

                    {averageRating > 0 && (
                        <button onClick={() => setReviewsModalVisible(true)} className="flex items-center gap-2 mt-2">
                            <div className="flex items-center gap-1 bg-green-700 text-white px-1.5 py-0.5 rounded text-[11px] font-bold">
                                <span>{averageRating.toFixed(1)}</span>
                                <Star className="w-3 h-3 fill-white" />
                            </div>
                            <div className="flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((s) => (
                                    <Star
                                        key={s}
                                        className={`w-3 h-3 ${s <= Math.round(averageRating) ? "fill-yellow-400 text-yellow-400" : "text-gray-200"}`}
                                    />
                                ))}
                            </div>
                            <span className="text-xs text-gray-400">{totalReviews} Reviews</span>
                        </button>
                    )}
                </div>

                {/* Pricing */}
                <div className="px-4 py-3 border-b border-gray-100 space-y-3">
                    <div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xl font-black text-gray-900">
                                    ₹{Math.round(currentSalePrice ?? finalPrice ?? sellingPrice).toLocaleString("en-IN")}
                                </span>
                                {discountPct > 0 && (
                                    <>
                                        <span className="text-sm text-gray-400 line-through">₹{Math.round(displayMrp).toLocaleString("en-IN")}</span>
                                        <span className="text-[11px] font-bold text-[#fc2779] bg-[#fc2779]/10 px-2 py-0.5 rounded">{discountPct}% OFF</span>
                                    </>
                                )}
                            </div>
                            <button
                                type="button"
                                aria-label="Share product"
                                onClick={async () => {
                                    const shareUrl = new URL(window.location.href)
                                    if (selectedVariant && (product?.product_variants?.length || 0) > 1) {
                                        shareUrl.searchParams.set("variant", selectedVariant)
                                    }
                                    const url = shareUrl.toString()
                                    if (Capacitor.isNativePlatform()) {
                                        await Share.share({ title: document.title, url })
                                    } else if (navigator.share) {
                                        navigator.share({ title: document.title, url }).catch(() => { })
                                    } else {
                                        navigator.clipboard.writeText(url)
                                            .then(() => {
                                                setShareCopied(true)
                                                setTimeout(() => setShareCopied(false), 2000)
                                            })
                                            .catch(() => { })
                                    }
                                }}
                                className="h-9 px-2.5 rounded-full border border-gray-300 flex items-center justify-center gap-1 shrink-0"
                            >
                                {shareCopied ? (
                                    <span className="text-[11px] font-bold text-emerald-700">Copied ✓</span>
                                ) : (
                                    <Share2 className="w-4 h-4 text-gray-500" />
                                )}
                            </button>
                        </div>
                        {discountPct > 0 && (
                            <p className="text-[11px] font-bold text-emerald-700 mt-1">
                                You save ₹{Math.max(0, Math.round(displayMrp - (currentSalePrice ?? finalPrice ?? sellingPrice))).toLocaleString("en-IN")}
                            </p>
                        )}
                        <p className="text-[11px] text-gray-400 mt-1">inclusive of all taxes</p>
                        {bestCouponEstimate && (
                            <CouponPriceCallout
                                code={bestCouponEstimate.promo.code}
                                price={bestCouponEstimate.price}
                                saving={bestCouponEstimate.discount}
                                locked={false}
                                onClick={() => setCouponSheetVisible(true)}
                            />
                        )}
                        {lockedCouponEstimate && (
                            <CouponPriceCallout
                                code={lockedCouponEstimate.promo.code}
                                price={lockedCouponEstimate.price}
                                minOrder={Number(lockedCouponEstimate.promo.min_order_amount || 0)}
                                locked
                                onClick={() => setCouponSheetVisible(true)}
                            />
                        )}
                    </div>
                    <ProductDealBox
                        salePrice={currentSalePrice ?? finalPrice ?? sellingPrice}
                        mrp={displayMrp}
                        activeFlashSale={activeFlashSale}
                        isEarlyAccessLive={isEarlyAccessLive}
                        userTier={userTier}
                        flashTeaser={flashTeaser}
                        teaserPricing={teaserPricing}
                        resolvedBXGY={resolvedBXGY}
                        resolvedGift={resolvedGift}
                        giftQualified={giftQualified}
                        giftRemaining={giftRemaining}
                    />
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {coinsToEarn > 0 && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-gradient-to-r from-amber-100 via-yellow-50 to-amber-100 px-2.5 py-1 text-[11px] font-black text-amber-900 shadow-[0_2px_10px_-2px_rgba(217,119,6,0.35)]">
                                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-white">
                                    <Coins className="h-2.5 w-2.5" />
                                </span>
                                Earn {coinsToEarn} M Coin{coinsToEarn !== 1 ? "s" : ""}
                            </span>
                        )}
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200/80 text-[11px] font-semibold text-slate-700">
                            <Truck className="w-3.5 h-3.5 text-[#fc2779]" />
                            {qualifiesFreeShipping
                                ? "Qualifies for FREE Delivery"
                                : `Free delivery at ₹${FREE_SHIPPING_THRESHOLD.toLocaleString("en-IN")}+ · Free Store Pickup`}
                        </span>
                    </div>
                </div>

                {/* Variant Selector */}
                {hasVariants && (
                    <div className="px-4 py-4 border-b border-gray-100">
                        <div className="flex items-center justify-between gap-2 mb-3">
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="text-sm font-semibold text-gray-900 truncate">{selectedVariantData?.title || "Select Shade"}</span>
                                {selectedVariantData?.id && orderedVariantSet.has(selectedVariantData.id) && (
                                    <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                        Ordered before
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                                {allVariants.length >= 4 && hasOutOfStockShades && (
                                    <button
                                        type="button"
                                        aria-pressed={onlyInStockShades}
                                        onClick={() => setOnlyInStockShades((prev) => !prev)}
                                        className={`px-2 py-1 rounded-full border text-[10px] font-bold transition-colors ${onlyInStockShades ? "border-[#fc2779] bg-pink-50 text-[#fc2779]" : "border-slate-200 text-slate-600"}`}
                                    >
                                        In stock ({inStockVariantCount})
                                    </button>
                                )}
                                {product.product_variants.length > 1 && (
                                    <button type="button" onClick={() => setCompareShadesOpen(true)} className="flex items-center gap-1 text-slate-600 hover:text-[#fc2779] text-xs font-semibold">
                                        <Columns2 className="w-3.5 h-3.5" /> Compare
                                    </button>
                                )}
                                <button onClick={() => setVariantModalVisible(true)} className="flex items-center gap-0.5 text-[#fc2779] text-xs font-semibold">
                                    View All <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>
                        <div className="flex items-start gap-3 overflow-x-auto no-scrollbar pb-1">
                            {displayedVariants.map((v: any) => {
                                const isSelected = selectedVariant === v.id
                                const isOOS = v.stock != null && Number(v.stock) <= 0
                                const supportsTryOn = Boolean(tryOnProfile) && isValidTryOnHex(v.hex_code)
                                const canTryOnShade = isSelected && supportsTryOn
                                return (
                                    <div key={v.id} className="flex flex-col items-center gap-1 shrink-0">
                                        <div
                                            className={`flex items-center rounded-lg border-2 overflow-hidden transition-[border-color,background-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                                isSelected
                                                    ? canTryOnShade
                                                        ? "border-[#fc2779] bg-pink-50/70 shadow-xs"
                                                        : "border-[#fc2779]"
                                                    : "border-transparent"
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => selectVariant(v)}
                                                aria-label={`Select shade ${v.title || ""}`}
                                                aria-pressed={isSelected}
                                                className="relative w-11 h-11 shrink-0 overflow-hidden"
                                            >
                                                <div
                                                    className="w-full h-full"
                                                    style={{ backgroundColor: v.hex_code || "#f1f1f1" }}
                                                />
                                                {isOOS && (
                                                    <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                                                        <span className="text-[7px] font-black text-white uppercase tracking-wider">OOS</span>
                                                    </div>
                                                )}
                                            </button>
                                            {toneMatchVariantId === v.id && (
                                                <span className="rounded-full bg-pink-50 border border-pink-200 px-1.5 py-0.5 text-[9px] font-semibold text-[#fc2779] whitespace-nowrap">Your tone</span>
                                            )}
                                            {supportsTryOn && (
                                                <div
                                                    aria-hidden={!canTryOnShade}
                                                    className={`overflow-hidden transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                                        canTryOnShade
                                                            ? "max-w-[92px] opacity-100"
                                                            : "max-w-0 opacity-0 pointer-events-none"
                                                    }`}
                                                >
                                                    <button
                                                        type="button"
                                                        tabIndex={canTryOnShade ? 0 : -1}
                                                        onClick={() => setTryOnOpen(true)}
                                                        aria-label={`Try on ${v.title || "shade"}`}
                                                        className={`h-11 px-2.5 inline-flex items-center gap-1.5 text-[11px] font-bold text-[#fc2779] hover:bg-pink-100/70 whitespace-nowrap transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                                            canTryOnShade ? "translate-x-0" : "-translate-x-2"
                                                        }`}
                                                    >
                                                        <ScanFace className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                                                        <span>Try On</span>
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                        {v.title && (
                                            <span
                                                className={`text-[9px] font-medium text-center truncate transition-all duration-300 ${
                                                    canTryOnShade
                                                        ? "max-w-[116px] text-[#fc2779]"
                                                        : isSelected
                                                        ? "max-w-[60px] text-[#fc2779]"
                                                        : "max-w-[60px] text-gray-500"
                                                }`}
                                            >
                                                {v.title}
                                            </span>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                )}

                {/* Sold By */}
                <div className="px-4 py-2.5 flex items-center gap-1.5 border-b border-gray-100">
                    <Store className="w-4 h-4 text-gray-400" />
                    <span className="text-xs text-gray-500">
                        Sold by: <span className="font-bold text-gray-800">THE MAKEUPSTORE WANGKHEI</span>
                    </span>
                </div>

                {/* Pincode Checker */}
                <div className="mx-4 mt-3">
                    <PdpPincodeChecker
                        pincode={pincode}
                        onPincodeChange={(next) => { setPincode(next); setDeliveryStatus("idle") }}
                        checking={deliveryChecking}
                        status={deliveryStatus}
                        showInput={showPincodeInput}
                        onOpenInput={() => setShowPincodeInput(true)}
                        onCheck={() => { void checkDelivery() }}
                        onOpenList={() => { void openPincodeList() }}
                        quote={pincodeQuote}
                    />
                </div>

                {/* Features */}
                <div className="flex gap-3 px-4 py-3 border-b border-gray-100">
                    <div className="flex-1 flex items-center gap-2 border border-gray-200 rounded-lg px-3 py-2.5">
                        <ShieldCheck className="w-4 h-4 text-green-500" />
                        <span className="text-[11px] font-semibold text-gray-700">100% Authentic</span>
                    </div>
                    <div className="flex-1 flex items-center gap-2 border border-gray-200 rounded-lg px-3 py-2.5">
                        <RotateCcw className="w-4 h-4 text-green-500" />
                        <span className="text-[11px] font-semibold text-gray-700">Easy Returns</span>
                    </div>
                </div>

                {/* Product Details Tabs */}
                {(product.description || product.how_to_use || product.ingredients) && (
                    <div className="px-4 py-4 border-b border-gray-100">
                        <ProductDetailsTabs
                            description={product.description}
                            howToUse={product.how_to_use}
                            ingredients={product.ingredients}
                            brand={product.brand}
                        />
                    </div>
                )}

                <div className="mx-4">{beautyFitSection}</div>

                {/* Complete Your Routine Bundle — Mobile */}
                {!showOOSButton && (
                    <Suspense fallback={null}>
                        <SuspendedRoutinePairCard
                            variant="mobile"
                            pairCandidatesPromise={pairCandidatesPromise}
                            initialPairCandidates={initialPairCandidates}
                            recommendationsPromise={recommendationsPromise}
                            product={product}
                            allCategories={allCategories}
                            cartItems={cartItems}
                            flashSales={flashSales}
                            flashNow={flashNow}
                            userTier={userTier}
                            beautyProfile={initialBeautyProfile}
                            currentPrice={currentSalePrice ?? selectedVariantData?.price ?? product?.base_price ?? 0}
                            onAddRoutinePair={handleAddRoutinePair}
                        />
                    </Suspense>
                )}

                {/* Reviews Section */}
                <div className="mx-4 my-4 border border-gray-100 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-3">
                        <h3 className="text-sm font-semibold text-gray-900">Customer Reviews</h3>
                        <button onClick={() => setReviewsModalVisible(true)} className="text-[#fc2779] text-xs font-semibold">View All</button>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="text-center min-w-[60px]">
                            <span className="text-2xl font-black text-gray-900">{averageRating > 0 ? averageRating.toFixed(1) : "-"}</span>
                            <p className="text-[10px] text-gray-400">{totalReviews} {totalReviews === 1 ? "Review" : "Reviews"}</p>
                        </div>
                        <div className="flex-1">
                            <div className="flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((s) => (
                                    <Star
                                        key={s}
                                        className={`w-4 h-4 ${s <= Math.round(averageRating) ? "fill-yellow-400 text-yellow-400" : "text-gray-200"}`}
                                    />
                                ))}
                            </div>
                        </div>
                        <div className="shrink-0 flex flex-col items-center gap-0.5">
                            <button
                                onClick={() => setReviewsModalVisible(true)}
                                className="border border-[#fc2779] rounded-lg px-3 py-2 flex items-center gap-1"
                            >
                                <Star className="w-3.5 h-3.5 text-[#fc2779]" />
                                <span className="text-[11px] font-bold text-[#fc2779]">Write</span>
                            </button>
                            <span className="text-[9px] font-semibold text-[#fc2779]">Earn 20 M Coins</span>
                        </div>
                    </div>

                    {product.product_reviews && product.product_reviews.length > 0 && (
                        <div className="mt-4 space-y-3">
                            <div className="rounded-xl bg-gray-50/80 border border-gray-100 p-3 space-y-1.5">
                                {([5, 4, 3, 2, 1] as const).map((star) => {
                                    const count = reviewDistribution.counts[star]
                                    const pct = reviewDistribution.total > 0 ? Math.round((count / reviewDistribution.total) * 100) : 0
                                    return (
                                        <div key={star} className="flex items-center gap-2 text-[11px] text-gray-600">
                                            <span className="w-6">{star}★</span>
                                            <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                                                <div className="h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
                                            </div>
                                            <span className="w-6 text-right text-gray-400 tabular-nums">{count}</span>
                                        </div>
                                    )
                                })}
                                {reviewDistribution.allPhotos.length > 0 && (
                                    <div className="pt-2.5 border-t border-gray-200/70">
                                        <div className="flex items-center justify-between mb-2">
                                            <p className="text-[11px] font-bold text-gray-800">
                                                Customer Photos &amp; Swatches ({reviewDistribution.allPhotos.length})
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setInlineReviewMode("with_photos")
                                                    setReviewsModalVisible(true)
                                                }}
                                                className="text-[11px] font-semibold text-[#fc2779]"
                                            >
                                                See all
                                            </button>
                                        </div>
                                        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                                            {reviewDistribution.allPhotos.slice(0, 10).map((p, idx) => (
                                                <button
                                                    key={`${p.reviewId}-${idx}`}
                                                    type="button"
                                                    onClick={() => setActiveReviewPhoto(p)}
                                                    className="relative w-16 h-16 rounded-xl overflow-hidden border border-gray-200 bg-white shrink-0 group"
                                                    aria-label={`View photo by ${p.userName}`}
                                                >
                                                    <Image src={p.url} alt={`Customer photo by ${p.userName}`} fill sizes="64px" className="object-cover group-hover:scale-105 transition-transform" />
                                                    {p.variantTitle && (
                                                        <span className="absolute inset-x-0 bottom-0 bg-black/65 text-white text-[8px] font-semibold px-1 py-0.5 truncate">
                                                            {p.variantTitle}
                                                        </span>
                                                    )}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                                {([
                                    { id: "all", label: `All (${totalReviews})` },
                                    ...(hasBeautyProfileReviewFilter
                                        ? [{ id: "matches_me" as const, label: `Reviews Like Me (${profileMatchingReviewsCount})` }]
                                        : []),
                                    ...(reviewDistribution.photoCount > 0
                                        ? [{ id: "with_photos" as const, label: `With Photos (${reviewDistribution.photoCount})` }]
                                        : []),
                                    ...(reviewDistribution.verifiedCount > 0
                                        ? [{ id: "verified" as const, label: `Verified (${reviewDistribution.verifiedCount})` }]
                                        : []),
                                ] as const).map((chip) => (
                                    <button
                                        key={chip.id}
                                        type="button"
                                        aria-pressed={inlineReviewMode === chip.id}
                                        onClick={() => setInlineReviewMode(chip.id)}
                                        className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                                            inlineReviewMode === chip.id
                                                ? chip.id === "matches_me"
                                                    ? "bg-[#fc2779] text-white border-[#fc2779]"
                                                    : "bg-gray-900 text-white border-gray-900"
                                                : chip.id === "matches_me"
                                                ? "bg-pink-50 text-[#fc2779] border-pink-200"
                                                : "bg-white text-gray-600 border-gray-200"
                                        }`}
                                    >
                                        {chip.label}
                                    </button>
                                ))}
                                {!hasBeautyProfileReviewFilter && (
                                    <Link
                                        href="/profile"
                                        className="shrink-0 text-[10px] font-semibold text-[#fc2779] px-2 py-1 underline underline-offset-2"
                                    >
                                        Set Beauty Profile
                                    </Link>
                                )}
                            </div>
                            {inlineFilteredReviews.length === 0 ? (
                                <p className="text-xs text-gray-500 py-3 text-center">
                                    No reviews match this filter yet.
                                </p>
                            ) : (
                                inlineFilteredReviews.slice(0, 2).map((r: any) => (
                                    <ReviewCard key={r.id} review={r} />
                                ))
                            )}
                            {product.product_reviews.length > 2 && (
                                <button
                                    onClick={() => setReviewsModalVisible(true)}
                                    className="w-full text-center py-3 text-[#fc2779] text-xs font-semibold flex items-center justify-center gap-1"
                                >
                                    View All {totalReviews} Reviews
                                    <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>
                    )}

                    {(!product.product_reviews || product.product_reviews.length === 0) && (
                        <button onClick={() => setReviewsModalVisible(true)} className="w-full text-center py-4 text-xs text-gray-400 mt-2">
                            Be the first to review this product
                        </button>
                    )}
                </div>

                {/* Mobile Q&A */}
                <div className="mx-4 my-4 space-y-3">
                    {isAiChatEnabled() && (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-[#FAF7F2] px-3.5 py-2.5">
                            <p className="text-xs font-medium text-slate-700">
                                Not sure if this suits your routine?
                            </p>
                            <button
                                type="button"
                                onClick={() => openBeautyAdvisor(`Tell me more about ${product.name} and whether it fits my skin and routine.`, product.id, product.name)}
                                className="shrink-0 rounded-full border border-slate-900 bg-white px-3 py-1 text-[11px] font-bold text-slate-950 hover:border-[#fc2779] hover:text-[#fc2779] transition-colors"
                            >
                                Ask AI Chat
                            </button>
                        </div>
                    )}
                    <Suspense fallback={<div className="h-24 rounded-xl bg-slate-100 animate-pulse" aria-hidden="true" />}>
                        <SuspendedProductQA productId={product.id} initialQuestions={initialQuestions} questionsPromise={questionsPromise} />
                    </Suspense>
                </div>

                {/* Streamed Similar Products & More from Brand (Mobile) */}
                <Suspense
                    fallback={
                        <div className="py-4" aria-hidden="true">
                            <div className="h-4 w-32 bg-slate-100 rounded mx-4 mb-3 animate-pulse" />
                            <div className="flex gap-3 overflow-hidden px-4">
                                {[0, 1, 2].map((s) => (
                                    <div key={s} className="w-40 h-56 shrink-0 rounded-xl bg-slate-100 animate-pulse" />
                                ))}
                            </div>
                        </div>
                    }
                >
                    <SuspendedProductRecommendations
                        variant="mobile"
                        brand={product.brand}
                        recommendationsPromise={recommendationsPromise}
                    />
                </Suspense>

                {/* Fixed Bottom Bar */}
                <div data-mobile-sticky-bar className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 px-4 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(0,0,0,0.06)] z-40 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                        {hasVariants && selectedVariantData?.title && selectedVariantData.title !== "Default" ? (
                            <button
                                type="button"
                                onClick={() => setVariantModalVisible(true)}
                                aria-label={`Selected shade ${selectedVariantData.title}. Tap to change shade`}
                                className="inline-flex items-center gap-2 min-h-9 min-w-0 rounded-full border border-slate-200/90 bg-slate-100/90 hover:bg-slate-200/70 px-3.5 py-1.5 text-[13px] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                            >
                                {selectedVariantData.hex_code && (
                                    <span
                                        className="w-4 h-4 rounded-full border border-slate-300 shrink-0"
                                        style={{ backgroundColor: selectedVariantData.hex_code }}
                                    />
                                )}
                                <span className="truncate font-semibold text-slate-900">
                                    {selectedVariantData.title}
                                </span>
                                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                            </button>
                        ) : (
                            <span className="truncate text-xs font-medium text-slate-700">{product.name}</span>
                        )}
                        <div className="text-right shrink-0 tabular-nums">
                            <div className="flex items-baseline justify-end gap-1.5">
                                <span className="text-base font-bold text-slate-900">
                                    ₹{Math.round(displayPrice).toLocaleString("en-IN")}
                                </span>
                                {displayMrp > displayPrice && (
                                    <span className="text-xs text-slate-500 line-through">
                                        ₹{Math.round(displayMrp).toLocaleString("en-IN")}
                                    </span>
                                )}
                            </div>
                            {coinsToEarn > 0 && (
                                <p className="mt-0.5 text-[10px] font-semibold text-amber-700 text-right">Earn {coinsToEarn} M Coins</p>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={toggleWishlist}
                            aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
                            aria-pressed={isWishlisted}
                            className="w-12 h-12 rounded-full border-2 border-gray-300 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                        >
                            <Heart
                                className={`w-5 h-5 ${isWishlisted ? "fill-[#fc2779] text-[#fc2779]" : "text-gray-600"}`}
                            />
                        </button>
                        {showOOSButton ? (
                            <button onClick={() => setNotifyModalVisible(true)} className="flex-1 h-12 rounded-full bg-[#fc2779] text-white text-sm font-semibold flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900">
                                <Bell className="w-4 h-4" />
                                Notify Me
                            </button>
                        ) : (
                            <div className="flex-1 flex items-center gap-2">
                                <button
                                    onClick={handleAddToBag}
                                    className="flex-1 h-12 rounded-full bg-gray-900 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                                >
                                    <ShoppingBag className="w-4 h-4" />
                                    Add to Bag
                                </button>
                                <button
                                    onClick={handleBuyNow}
                                    className="flex-1 h-12 rounded-full bg-[#fc2779] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                                >
                                    Buy Now
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Desktop Layout */}
            <div className="hidden md:block">
                <div className="max-w-7xl mx-auto px-8 py-8">
                    <div className="grid grid-cols-2 gap-12">
                        {/* Left: Image Gallery */}
                        <div>
                            <div className="relative w-full bg-[#fafafa] rounded-2xl overflow-hidden cursor-zoom-in" style={{ aspectRatio: "1 / 0.85" }} onClick={openLightbox}>
                                <Image
                                    src={imageList[activeImage] || imageList[0] || "/placeholder.png"}
                                    alt={product?.name}
                                    fill
                                    sizes="(min-width: 1280px) 580px, 50vw"
                                    priority
                                    className="object-contain"
                                />
                                <div className="absolute top-3 right-3 w-9 h-9 bg-white/80 backdrop-blur rounded-full flex items-center justify-center shadow-sm">
                                    <Maximize2 className="w-4 h-4 text-slate-500" />
                                </div>
                                <ProductGalleryRibbon
                                    activeFlashSale={activeFlashSale}
                                    isEarlyAccessLive={isEarlyAccessLive}
                                    userTier={userTier}
                                    flashTeaser={flashTeaser}
                                />
                            </div>
                            {imageList.length > 1 && (
                                <div className="flex gap-2 mt-4">
                                    {imageList.map((img: string, i: number) => (
                                        <button
                                            key={i}
                                            onClick={() => setActiveImage(i)}
                                            className={`relative w-16 h-16 rounded-lg border-2 overflow-hidden shrink-0 ${activeImage === i ? "border-[#fc2779]" : "border-gray-200"
                                                }`}
                                        >
                                            <Image src={img} alt={`${product.name} thumbnail ${i + 1}`} fill sizes="64px" className="object-cover" />
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Right: Product Info & Actions */}
                        <div className="flex flex-col gap-5">
                            {product?.brand && (
                                brandLink ? (
                                    <Link href={brandLink} className="text-xs font-black text-gray-400 uppercase tracking-[0.15em] underline decoration-black underline-offset-2 hover:text-gray-600 transition-colors">{product.brand}</Link>
                                ) : (
                                    <p className="text-xs font-black text-gray-400 uppercase tracking-[0.15em]">{product.brand}</p>
                                )
                            )}
                            <h1 className="text-2xl font-normal text-gray-900 leading-snug">{product?.name}</h1>

                            {averageRating > 0 && (
                                <button onClick={() => setReviewsModalVisible(true)} className="flex items-center gap-2 w-fit">
                                    <div className="flex items-center gap-1 bg-green-700 text-white px-1.5 py-0.5 rounded text-xs font-bold">
                                        <span>{averageRating.toFixed(1)}</span>
                                        <Star className="w-3 h-3 fill-white" />
                                    </div>
                                    <div className="flex items-center gap-0.5">
                                        {[1, 2, 3, 4, 5].map((s) => (
                                            <Star
                                                key={s}
                                                className={`w-3.5 h-3.5 ${s <= Math.round(averageRating) ? "fill-yellow-400 text-yellow-400" : "text-gray-200"}`}
                                            />
                                        ))}
                                    </div>
                                    <span className="text-sm text-gray-400">{totalReviews} Reviews</span>
                                </button>
                            )}

                            {/* Pricing */}
                            <div className="space-y-3">
                                <div className="flex items-center gap-3 flex-wrap">
                                    <span className="text-2xl font-black text-gray-900">
                                        ₹{Math.round(currentSalePrice ?? finalPrice ?? sellingPrice).toLocaleString("en-IN")}
                                    </span>
                                    {discountPct > 0 && (
                                        <>
                                            <span className="text-base text-gray-400 line-through">₹{Math.round(displayMrp).toLocaleString("en-IN")}</span>
                                            <span className="text-xs font-bold text-[#fc2779] bg-[#fc2779]/10 px-2.5 py-0.5 rounded">{discountPct}% OFF</span>
                                        </>
                                    )}
                                    {discountPct > 0 && (
                                        <p className="text-xs font-bold text-emerald-700 w-full">
                                            You save ₹{Math.max(0, Math.round(displayMrp - (currentSalePrice ?? finalPrice ?? sellingPrice))).toLocaleString("en-IN")}
                                        </p>
                                    )}
                                    <p className="text-xs text-gray-400 w-full">inclusive of all taxes</p>
                                    {bestCouponEstimate && (
                                        <CouponPriceCallout
                                            code={bestCouponEstimate.promo.code}
                                            price={bestCouponEstimate.price}
                                            saving={bestCouponEstimate.discount}
                                            locked={false}
                                            onClick={() => setCouponSheetVisible(true)}
                                        />
                                    )}
                                    {lockedCouponEstimate && (
                                        <CouponPriceCallout
                                            code={lockedCouponEstimate.promo.code}
                                            price={lockedCouponEstimate.price}
                                            minOrder={Number(lockedCouponEstimate.promo.min_order_amount || 0)}
                                            locked
                                            onClick={() => setCouponSheetVisible(true)}
                                        />
                                    )}
                                </div>
                                <ProductDealBox
                                    salePrice={currentSalePrice ?? finalPrice ?? sellingPrice}
                                    mrp={displayMrp}
                                    activeFlashSale={activeFlashSale}
                                    isEarlyAccessLive={isEarlyAccessLive}
                                    userTier={userTier}
                                    flashTeaser={flashTeaser}
                                    teaserPricing={teaserPricing}
                                    resolvedBXGY={resolvedBXGY}
                                    resolvedGift={resolvedGift}
                                    giftQualified={giftQualified}
                                    giftRemaining={giftRemaining}
                                />
                                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                    {coinsToEarn > 0 && (
                                        <span className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-gradient-to-r from-amber-100 via-yellow-50 to-amber-100 px-3.5 py-1.5 text-xs font-black text-amber-900 shadow-[0_3px_14px_-3px_rgba(217,119,6,0.4)]">
                                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-white">
                                                <Coins className="h-3 w-3" />
                                            </span>
                                            Earn {coinsToEarn} M Coin{coinsToEarn !== 1 ? "s" : ""} on this item
                                        </span>
                                    )}
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-50 border border-slate-200/80 text-xs font-semibold text-slate-700">
                                        <Truck className="w-3.5 h-3.5 text-[#fc2779]" />
                                        {qualifiesFreeShipping
                                            ? "Qualifies for FREE Delivery"
                                            : `Free delivery at ₹${FREE_SHIPPING_THRESHOLD.toLocaleString("en-IN")}+ · Free Store Pickup`}
                                    </span>
                                </div>
                            </div>

                            {/* Variant Selector */}
                            {hasVariants && (
                                <div>
                                    <div className="flex items-center justify-between gap-2 mb-3">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="text-sm font-semibold text-gray-900 truncate">{selectedVariantData?.title || "Select Shade"}</span>
                                            {selectedVariantData?.id && orderedVariantSet.has(selectedVariantData.id) && (
                                                <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                                    Ordered before
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-3 shrink-0">
                                            {allVariants.length >= 4 && hasOutOfStockShades && (
                                                <button
                                                    type="button"
                                                    aria-pressed={onlyInStockShades}
                                                    onClick={() => setOnlyInStockShades((prev) => !prev)}
                                                    className={`px-2.5 py-1 rounded-full border text-[11px] font-bold transition-colors ${onlyInStockShades ? "border-[#fc2779] bg-pink-50 text-[#fc2779]" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}
                                                >
                                                    In stock ({inStockVariantCount})
                                                </button>
                                            )}
                                            {(product?.product_variants?.length || 0) > 1 && (
                                                <button type="button" onClick={() => setCompareShadesOpen(true)} className="flex items-center gap-1 text-slate-600 hover:text-[#fc2779] text-xs font-semibold">
                                                    <Columns2 className="w-3.5 h-3.5" /> Compare Shades
                                                </button>
                                            )}
                                            <button onClick={() => setVariantModalVisible(true)} className="flex items-center gap-0.5 text-[#fc2779] text-xs font-semibold">
                                                View All <ChevronDown className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-start gap-3">
                                        {displayedVariants.map((v: any) => {
                                            const isSelected = selectedVariant === v.id
                                            const isOOS = v.stock != null && Number(v.stock) <= 0
                                            const supportsTryOn = Boolean(tryOnProfile) && isValidTryOnHex(v.hex_code)
                                            const canTryOnShade = isSelected && supportsTryOn
                                            return (
                                                <div key={v.id} className="flex flex-col items-center gap-1 shrink-0">
                                                    <div
                                                        className={`flex items-center rounded-lg border-2 overflow-hidden transition-[border-color,background-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                                            isSelected
                                                                ? canTryOnShade
                                                                    ? "border-[#fc2779] bg-pink-50/70 shadow-xs"
                                                                    : "border-[#fc2779]"
                                                                : "border-transparent"
                                                        }`}
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() => selectVariant(v)}
                                                            aria-label={`Select shade ${v.title || ""}`}
                                                            aria-pressed={isSelected}
                                                            className="relative w-12 h-12 shrink-0 overflow-hidden cursor-pointer"
                                                        >
                                                            <div
                                                                className="w-full h-full"
                                                                style={{ backgroundColor: v.hex_code || "#f1f1f1" }}
                                                            />
                                                            {isOOS && (
                                                                <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                                                                    <span className="text-[7px] font-black text-white uppercase tracking-wider">OOS</span>
                                                                </div>
                                                            )}
                                                        </button>
                                                        {toneMatchVariantId === v.id && (
                                                            <span className="rounded-full bg-pink-50 border border-pink-200 px-1.5 py-0.5 text-[9px] font-semibold text-[#fc2779] whitespace-nowrap">Your tone</span>
                                                        )}
                                                        {supportsTryOn && (
                                                            <div
                                                                aria-hidden={!canTryOnShade}
                                                                className={`overflow-hidden transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                                                    canTryOnShade
                                                                        ? "max-w-[100px] opacity-100"
                                                                        : "max-w-0 opacity-0 pointer-events-none"
                                                                }`}
                                                            >
                                                                <button
                                                                    type="button"
                                                                    tabIndex={canTryOnShade ? 0 : -1}
                                                                    onClick={() => setTryOnOpen(true)}
                                                                    aria-label={`Try on ${v.title || "shade"}`}
                                                                    className={`h-12 px-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#fc2779] hover:bg-pink-100/70 whitespace-nowrap cursor-pointer transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                                                        canTryOnShade ? "translate-x-0" : "-translate-x-2"
                                                                    }`}
                                                                >
                                                                    <ScanFace className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                                                                    <span>Try On</span>
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                    {v.title && (
                                                        <span
                                                            className={`text-[10px] font-medium text-center truncate transition-all duration-300 ${
                                                                canTryOnShade
                                                                    ? "max-w-[124px] text-[#fc2779]"
                                                                    : isSelected
                                                                    ? "max-w-[60px] text-[#fc2779]"
                                                                    : "max-w-[60px] text-gray-500"
                                                            }`}
                                                        >
                                                            {v.title}
                                                        </span>
                                                    )}
                                                </div>
                                            )
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Sold By */}
                            <div className="flex items-center gap-1.5">
                                <Store className="w-4 h-4 text-gray-400" />
                                <span className="text-sm text-gray-500">
                                    Sold by: <span className="font-bold text-gray-800">THE MAKEUPSTORE WANGKHEI</span>
                                </span>
                            </div>

                            {/* Pincode Checker */}
                            <PdpPincodeChecker
                                pincode={pincode}
                                onPincodeChange={(next) => { setPincode(next); setDeliveryStatus("idle") }}
                                checking={deliveryChecking}
                                status={deliveryStatus}
                                showInput={showPincodeInput}
                                onOpenInput={() => setShowPincodeInput(true)}
                                onCheck={() => { void checkDelivery() }}
                                onOpenList={() => { void openPincodeList() }}
                                quote={pincodeQuote}
                            />

                            {/* Features */}
                            <div className="flex gap-3">
                                <div className="flex-1 flex items-center gap-2 border border-gray-200 rounded-lg px-3 py-2.5">
                                    <ShieldCheck className="w-4 h-4 text-green-500" />
                                    <span className="text-xs font-semibold text-gray-700">100% Authentic</span>
                                </div>
                                <div className="flex-1 flex items-center gap-2 border border-gray-200 rounded-lg px-3 py-2.5">
                                    <RotateCcw className="w-4 h-4 text-green-500" />
                                    <span className="text-xs font-semibold text-gray-700">Easy Returns</span>
                                </div>
                            </div>


                            {/* Description Tabs */}
                            {(product?.description || product?.how_to_use || product?.ingredients) && (
                                <ProductDetailsTabs
                                    description={product?.description}
                                    howToUse={product?.how_to_use}
                                    ingredients={product?.ingredients}
                                    brand={product?.brand}
                                />
                            )}

                            {beautyFitSection}

                            {/* Complete Your Routine Bundle — Desktop */}
                            {!showOOSButton && (
                                <Suspense fallback={null}>
                                    <SuspendedRoutinePairCard
                                        variant="desktop"
                                        pairCandidatesPromise={pairCandidatesPromise}
                                        initialPairCandidates={initialPairCandidates}
                                        recommendationsPromise={recommendationsPromise}
                                        product={product}
                                        allCategories={allCategories}
                                        cartItems={cartItems}
                                        flashSales={flashSales}
                                        flashNow={flashNow}
                                        userTier={userTier}
                                        beautyProfile={initialBeautyProfile}
                                        currentPrice={currentSalePrice ?? selectedVariantData?.price ?? product?.base_price ?? 0}
                                        onAddRoutinePair={handleAddRoutinePair}
                                    />
                                </Suspense>
                            )}

                            {/* CTA Buttons */}
                            <div className="flex items-center gap-3 pt-2">
                                <button
                                    onClick={toggleWishlist}
                                    className="w-12 h-12 rounded-full border-2 border-gray-300 flex items-center justify-center shrink-0 hover:border-gray-400 transition-colors"
                                >
                                    <Heart
                                        className={`w-5 h-5 ${isWishlisted ? "fill-[#fc2779] text-[#fc2779]" : "text-gray-600"}`}
                                    />
                                </button>
                                {showOOSButton ? (
                                    <button onClick={() => setNotifyModalVisible(true)} className="flex-1 h-12 rounded-full bg-[#fc2779] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#e0226b] transition-colors">
                                        <Bell className="w-4 h-4" />
                                        Notify Me
                                    </button>
                                ) : (
                                    <>
                                        <button
                                            onClick={handleAddToBag}
                                            className="flex-1 h-12 rounded-full bg-gray-900 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-gray-800 transition-colors"
                                        >
                                            <ShoppingBag className="w-4 h-4" />
                                            Add to Bag
                                        </button>
                                        <button
                                            onClick={handleBuyNow}
                                            className="flex-1 h-12 rounded-full bg-[#fc2779] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#e0226b] transition-colors"
                                        >
                                            Buy Now
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Desktop Reviews */}
                {product?.product_reviews && (
                    <div className="max-w-7xl mx-auto px-8 py-10 border-t border-gray-100 mt-10">
                        <h3 className="text-lg font-semibold text-gray-900 mb-4">Customer Reviews</h3>
                        <div className="flex items-center gap-4 mb-6">
                            <div className="text-center">
                                <span className="text-3xl font-black text-gray-900">{averageRating > 0 ? averageRating.toFixed(1) : "-"}</span>
                                <p className="text-sm text-gray-400">{totalReviews} {totalReviews === 1 ? "Review" : "Reviews"}</p>
                            </div>
                            <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((s) => (
                                    <Star
                                        key={s}
                                        className={`w-5 h-5 ${s <= Math.round(averageRating) ? "fill-yellow-400 text-yellow-400" : "text-gray-200"}`}
                                    />
                                ))}
                            </div>
                            <div className="ml-auto flex flex-col items-end gap-1">
                                <button
                                    onClick={() => setReviewsModalVisible(true)}
                                    className="border border-[#fc2779] rounded-lg px-4 py-2 flex items-center gap-1.5 hover:bg-[#fc2779]/5 transition-colors"
                                >
                                    <Star className="w-4 h-4 text-[#fc2779]" />
                                    <span className="text-sm font-bold text-[#fc2779]">Write a Review</span>
                                </button>
                                <span className="text-[10px] text-gray-500">Reviews earn <span className="font-semibold text-[#fc2779]">20 M Coins</span></span>
                            </div>
                        </div>
                        {product.product_reviews.length > 0 ? (
                            <div className="space-y-6">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 rounded-2xl border border-gray-100 bg-gray-50/70 p-4">
                                    <div className="space-y-1.5">
                                        {([5, 4, 3, 2, 1] as const).map((star) => {
                                            const count = reviewDistribution.counts[star]
                                            const pct = reviewDistribution.total > 0 ? Math.round((count / reviewDistribution.total) * 100) : 0
                                            return (
                                                <div key={star} className="flex items-center gap-2 text-xs text-gray-600">
                                                    <span className="w-7 font-medium">{star}★</span>
                                                    <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                                                        <div className="h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
                                                    </div>
                                                    <span className="w-8 text-right text-gray-400 tabular-nums">{count}</span>
                                                </div>
                                            )
                                        })}
                                    </div>
                                    {reviewDistribution.allPhotos.length > 0 && (
                                        <div>
                                            <div className="flex items-center justify-between mb-2">
                                                <p className="text-xs font-bold text-gray-800">
                                                    Customer Photos &amp; Swatches ({reviewDistribution.allPhotos.length})
                                                </p>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setInlineReviewMode("with_photos")
                                                        setReviewsModalVisible(true)
                                                    }}
                                                    className="text-xs font-semibold text-[#fc2779] hover:underline"
                                                >
                                                    See all
                                                </button>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                {reviewDistribution.allPhotos.slice(0, 10).map((p, idx) => (
                                                    <button
                                                        key={`${p.reviewId}-${idx}`}
                                                        type="button"
                                                        onClick={() => setActiveReviewPhoto(p)}
                                                        className="relative w-16 h-16 rounded-xl overflow-hidden border border-gray-200 bg-white hover:opacity-95 group"
                                                        aria-label={`View photo by ${p.userName}`}
                                                    >
                                                        <Image src={p.url} alt={`Customer photo by ${p.userName}`} fill sizes="64px" className="object-cover group-hover:scale-105 transition-transform" />
                                                        {p.variantTitle && (
                                                            <span className="absolute inset-x-0 bottom-0 bg-black/65 text-white text-[9px] font-semibold px-1 py-0.5 truncate">
                                                                {p.variantTitle}
                                                            </span>
                                                        )}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {([
                                        { id: "all", label: `All (${totalReviews})` },
                                        ...(hasBeautyProfileReviewFilter
                                            ? [{ id: "matches_me" as const, label: `Reviews Like Me (${profileMatchingReviewsCount})` }]
                                            : []),
                                        ...(reviewDistribution.photoCount > 0
                                            ? [{ id: "with_photos" as const, label: `With Photos (${reviewDistribution.photoCount})` }]
                                            : []),
                                        ...(reviewDistribution.verifiedCount > 0
                                            ? [{ id: "verified" as const, label: `Verified Buyers (${reviewDistribution.verifiedCount})` }]
                                            : []),
                                    ] as const).map((chip) => (
                                        <button
                                            key={chip.id}
                                            type="button"
                                            aria-pressed={inlineReviewMode === chip.id}
                                            onClick={() => setInlineReviewMode(chip.id)}
                                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                                                inlineReviewMode === chip.id
                                                    ? chip.id === "matches_me"
                                                        ? "bg-[#fc2779] text-white border-[#fc2779]"
                                                        : "bg-gray-900 text-white border-gray-900"
                                                    : chip.id === "matches_me"
                                                    ? "bg-pink-50 text-[#fc2779] border-pink-200 hover:bg-pink-100/70"
                                                    : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                                            }`}
                                        >
                                            {chip.label}
                                        </button>
                                    ))}
                                    {!hasBeautyProfileReviewFilter && (
                                        <Link
                                            href="/profile"
                                            className="text-xs font-semibold text-[#fc2779] hover:underline ml-1"
                                        >
                                            Set Beauty Profile for tailored reviews →
                                        </Link>
                                    )}
                                </div>
                                {inlineFilteredReviews.length === 0 ? (
                                    <p className="text-sm text-gray-500 py-4">
                                        No reviews match this filter yet.
                                    </p>
                                ) : (
                                    <div className="grid grid-cols-2 gap-4">
                                        {inlineFilteredReviews.slice(0, 4).map((r: any) => (
                                            <ReviewCard key={r.id} review={r} />
                                        ))}
                                    </div>
                                )}
                            </div>
                        ) : (
                            <button onClick={() => setReviewsModalVisible(true)} className="text-sm text-gray-400 hover:text-gray-600">
                                Be the first to review this product
                            </button>
                        )}
                        {product.product_reviews.length > 4 && (
                            <button
                                onClick={() => setReviewsModalVisible(true)}
                                className="text-[#fc2779] text-sm font-semibold mt-4 hover:underline flex items-center gap-1"
                            >
                                View All {totalReviews} Reviews
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                )}

                {/* Desktop Q&A */}
                <div className="max-w-7xl mx-auto px-8 pb-8 space-y-4">
                    {isAiChatEnabled() && (
                        <div className="flex items-center justify-between gap-4 rounded-xl border border-stone-200 bg-[#FAF7F2] px-4 py-3">
                            <p className="text-xs sm:text-sm font-medium text-slate-700">
                                Not sure if <span className="font-semibold text-slate-950">{product.name}</span> suits your skin type or shade?
                            </p>
                            <button
                                type="button"
                                onClick={() => openBeautyAdvisor(`Tell me more about ${product.name} and whether it fits my skin and routine.`, product.id, product.name)}
                                className="shrink-0 rounded-full border border-slate-900 bg-white px-4 py-1.5 text-xs font-bold text-slate-950 hover:border-[#fc2779] hover:text-[#fc2779] transition-colors"
                            >
                                Ask AI Chat
                            </button>
                        </div>
                    )}
                    <Suspense fallback={<div className="h-24 rounded-xl bg-slate-100 animate-pulse" aria-hidden="true" />}>
                        <SuspendedProductQA productId={product.id} initialQuestions={initialQuestions} questionsPromise={questionsPromise} />
                    </Suspense>
                </div>

                {/* Streamed Similar Products & More from Brand (Desktop) */}
                <Suspense
                    fallback={
                        <div className="max-w-7xl mx-auto px-8 py-8 border-t border-gray-100" aria-hidden="true">
                            <div className="h-5 w-40 bg-slate-100 rounded mb-4 animate-pulse" />
                            <div className="flex gap-4 overflow-hidden pb-2">
                                {[0, 1, 2, 3, 4].map((s) => (
                                    <div key={s} className="w-48 h-64 shrink-0 rounded-xl bg-slate-100 animate-pulse" />
                                ))}
                            </div>
                        </div>
                    }
                >
                    <SuspendedProductRecommendations
                        variant="desktop"
                        brand={product?.brand}
                        recommendationsPromise={recommendationsPromise}
                    />
                </Suspense>
            </div>

            {/* Variant Modal */}
            {variantModalVisible && (
                <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="variant-modal-title">
                    <div className="absolute inset-0 bg-black/50" onClick={() => setVariantModalVisible(false)} />
                    <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-2xl max-h-[70vh] overflow-y-auto pb-8">
                        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                            <h3 id="variant-modal-title" className="text-base font-bold text-gray-900">Select Shade</h3>
                            <div className="flex items-center gap-3">
                                {allVariants.length >= 4 && hasOutOfStockShades && (
                                    <button
                                        type="button"
                                        aria-pressed={onlyInStockShades}
                                        onClick={() => setOnlyInStockShades((prev) => !prev)}
                                        className={`px-2.5 py-1 rounded-full border text-[11px] font-bold transition-colors ${onlyInStockShades ? "border-[#fc2779] bg-pink-50 text-[#fc2779]" : "border-slate-200 text-slate-600"}`}
                                    >
                                        In stock ({inStockVariantCount})
                                    </button>
                                )}
                                <button type="button" aria-label="Close shade selector" onClick={() => setVariantModalVisible(false)} className="rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]">
                                    <X className="w-6 h-6 text-gray-500" />
                                </button>
                            </div>
                        </div>
                        <div className="grid grid-cols-4 gap-4 p-5">
                            {displayedVariants.map((v: any) => {
                                const isSelected = selectedVariant === v.id
                                const isOOS = v.stock != null && Number(v.stock) <= 0
                                const vp = getVariantPrice(v)
                                return (
                                    <button
                                        key={v.id}
                                        onClick={() => selectVariant(v, true)}
                                        disabled={isOOS}
                                        className="flex flex-col items-center gap-1.5"
                                    >
                                        <div className="relative">
                                            <div
                                                className={`w-14 h-14 rounded-lg border-2 overflow-hidden ${isSelected ? "border-[#fc2779]" : "border-gray-200"} ${isOOS ? "opacity-30" : ""}`}
                                            >
                                                <div
                                                    className="w-full h-full"
                                                    style={{ backgroundColor: v.hex_code || "#f1f1f1" }}
                                                />
                                            </div>
                                            {isOOS && (
                                                <div className="absolute inset-0 flex items-center justify-center">
                                                    <span className="text-[7px] font-black text-gray-400 uppercase">OOS</span>
                                                </div>
                                            )}
                                        </div>
                                        {v.title && (
                                            <span className="text-[10px] font-medium text-gray-600 text-center leading-tight">{v.title}</span>
                                        )}
                                        {orderedVariantSet.has(v.id) && (
                                            <span className="rounded-full bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
                                                Ordered before
                                            </span>
                                        )}
                                        {toneMatchVariantId === v.id && (
                                            <span className="rounded-full bg-pink-50 border border-pink-200 px-1.5 py-0.5 text-[9px] font-semibold text-[#fc2779]">Your tone</span>
                                        )}
                                        <span className="text-[10px] font-bold text-gray-900">₹{Math.round(vp.salePrice)}</span>
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                </div>
            )}

            {/* Coupon Sheet */}
            {couponSheetVisible && (
                <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="coupon-sheet-title">
                    <div className="absolute inset-0 bg-black/50" onClick={() => setCouponSheetVisible(false)} />
                    <div className="absolute bottom-0 left-0 right-0 max-h-[75vh] overflow-y-auto rounded-t-2xl bg-white pb-8">
                        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-gray-100 bg-white px-5 py-4">
                            <div>
                                <h3 id="coupon-sheet-title" className="text-base font-black tracking-tight text-gray-900">Available offers</h3>
                                <p className="text-[11px] font-semibold text-gray-500">Tap a code to copy it, then apply it in your bag.</p>
                            </div>
                            <button type="button" aria-label="Close offers" onClick={() => setCouponSheetVisible(false)} className="rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]">
                                <X className="h-6 w-6 text-gray-500" />
                            </button>
                        </div>
                        <div className="px-5 pt-4">
                            <PromoCodeList
                                promos={productPromoRowsWithPrice}
                                showAll={promoCodes.length > 3}
                                copiedCode={copiedPromoCode}
                                onCopy={copyPromoCode}
                                nonCombinable={couponBlockedByOffer}
                            />
                        </div>
                    </div>
                </div>
            )}

            {/* Customer Review Photo Lightbox */}
            {activeReviewPhoto && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Customer review photo"
                    className="fixed inset-0 z-[130] bg-black/85 flex items-center justify-center p-4"
                    onClick={() => setActiveReviewPhoto(null)}
                >
                    <div
                        className="relative max-w-md w-full rounded-2xl bg-white overflow-hidden shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button
                            type="button"
                            onClick={() => setActiveReviewPhoto(null)}
                            aria-label="Close photo"
                            className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
                        >
                            <X className="w-4 h-4" />
                        </button>
                        <div className="bg-black flex items-center justify-center max-h-[60vh] overflow-hidden">
                            <img src={activeReviewPhoto.url} alt={`Photo by ${activeReviewPhoto.userName}`} className="max-h-[60vh] w-full object-contain" />
                        </div>
                        <div className="p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-bold text-gray-900">{activeReviewPhoto.userName}</p>
                                <div className="flex items-center gap-0.5">
                                    {[1, 2, 3, 4, 5].map((s) => (
                                        <Star
                                            key={s}
                                            className={`w-3 h-3 ${s <= activeReviewPhoto.rating ? "fill-yellow-400 text-yellow-400" : "text-gray-200"}`}
                                        />
                                    ))}
                                </div>
                            </div>
                            {(activeReviewPhoto.variantTitle || activeReviewPhoto.reviewerSkinType || activeReviewPhoto.reviewerSkinTone) && (
                                <div className="flex flex-wrap gap-1.5">
                                    {activeReviewPhoto.variantTitle && (
                                        <span className="text-[10px] font-medium bg-gray-100 text-gray-700 px-2 py-0.5 rounded-full">
                                            Shade: {activeReviewPhoto.variantTitle}
                                        </span>
                                    )}
                                    {(activeReviewPhoto.reviewerSkinType || activeReviewPhoto.reviewerSkinTone) && (
                                        <span className="text-[10px] font-medium bg-pink-50 text-[#fc2779] px-2 py-0.5 rounded-full">
                                            {[activeReviewPhoto.reviewerSkinType ? `${activeReviewPhoto.reviewerSkinType} skin` : null, activeReviewPhoto.reviewerSkinTone].filter(Boolean).join(" · ")}
                                        </span>
                                    )}
                                </div>
                            )}
                            {activeReviewPhoto.comment && (
                                <p className="text-xs text-gray-600 line-clamp-4 leading-relaxed">{activeReviewPhoto.comment}</p>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveReviewPhoto(null)
                                    setInlineReviewMode("with_photos")
                                    setReviewsModalVisible(true)
                                }}
                                className="w-full mt-1 py-2 rounded-xl bg-gray-900 text-white text-xs font-semibold hover:bg-gray-800"
                            >
                                View All Photo Reviews
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Review Modal */}
            <ReviewModal
                visible={reviewsModalVisible}
                productId={product.id}
                variants={product?.product_variants || []}
                defaultOpenSubmit={reviewDeepLink.openSubmit}
                defaultVariantTitle={reviewDeepLink.shade}
                beautyProfile={initialBeautyProfile}
                initialFilterMode={inlineReviewMode}
                onClose={() => {
                    setReviewsModalVisible(false)
                    setReviewDeepLink({ openSubmit: false, shade: null })
                }}
            />

            {compareShadesOpen && (
                <ShadeCompareModal
                    open={compareShadesOpen}
                    onClose={() => setCompareShadesOpen(false)}
                    productName={product.name}
                    fallbackImage={product.thumbnail_url}
                    variants={product?.product_variants || []}
                    selectedVariantId={selectedVariant}
                    skinTone={initialBeautyProfile?.skinTone ?? null}
                    orderedVariantIds={orderedVariantIds}
                    getVariantPrice={getVariantPrice}
                    onSelectVariant={(variantId) => {
                        const v = (product?.product_variants || []).find((row: any) => row.id === variantId)
                        if (!v) return
                        const vp = getVariantPrice(v)
                        const variantImages = (v.variant_images || [])
                            .sort((a: any, b: any) => (a.position || 0) - (b.position || 0))
                            .map((vi: any) => vi.url)
                            .filter(Boolean)
                        setSelectedVariant(v.id)
                        setSelectedVariantData({
                            id: v.id, title: v.title, price: v.price,
                            calculated_price: vp.salePrice, image_url: v.image_url || null,
                            stock: v.stock, hex_code: v.hex_code,
                            images: variantImages.length > 0 ? variantImages : (v.image_url ? [v.image_url] : []),
                        })
                    }}
                    onQuickAddVariant={(v) => {
                        const vp = getVariantPrice(v)
                        addItem({
                            id: v.id,
                            productId: product.id,
                            variantId: v.id,
                            name: product.name,
                            price: vp.salePrice,
                            regularPrice: vp.regularPrice,
                            mrp: vp.mrp,
                            originalPrice: vp.mrp,
                            image: v.image_url || product.thumbnail_url,
                            quantity: 1,
                            variantTitle: v.title || "Standard",
                            categoryId: product.category_id,
                            categoryIds: productCategoryIds,
                            brand: product.brand || "",
                            stock: Number(v.stock || 0),
                        })
                        triggerAddedPopup({
                            name: product.name,
                            variantTitle: v.title,
                            image: v.image_url || product.thumbnail_url,
                            price: vp.salePrice,
                        })
                    }}
                />
            )}

            {tryOnOpen && tryOnProfile && hasTryOnSwatches && (
                <DynamicVirtualTryOnModal
                    open={tryOnOpen}
                    onClose={() => setTryOnOpen(false)}
                    productName={product.name}
                    brand={product.brand}
                    profile={tryOnProfile}
                    variants={product?.product_variants || []}
                    selectedVariantId={selectedVariant}
                    getVariantPrice={getVariantPrice}
                    onSelectVariant={(variantId) => {
                        const v = (product?.product_variants || []).find((row: any) => row.id === variantId)
                        if (!v) return
                        const vp = getVariantPrice(v)
                        const variantImages = (v.variant_images || [])
                            .sort((a: any, b: any) => (a.position || 0) - (b.position || 0))
                            .map((vi: any) => vi.url)
                            .filter(Boolean)
                        setSelectedVariant(v.id)
                        setSelectedVariantData({
                            id: v.id, title: v.title, price: v.price,
                            calculated_price: vp.salePrice, image_url: v.image_url || null,
                            stock: v.stock, hex_code: v.hex_code,
                            images: variantImages.length > 0 ? variantImages : (v.image_url ? [v.image_url] : []),
                        })
                    }}
                    onQuickAddVariant={(v) => {
                        const vp = getVariantPrice(v)
                        addItem({
                            id: v.id,
                            productId: product.id,
                            variantId: v.id,
                            name: product.name,
                            price: vp.salePrice,
                            regularPrice: vp.regularPrice,
                            mrp: vp.mrp,
                            originalPrice: vp.mrp,
                            image: v.image_url || product.thumbnail_url,
                            quantity: 1,
                            variantTitle: v.title || "Standard",
                            categoryId: product.category_id,
                            categoryIds: productCategoryIds,
                            brand: product.brand || "",
                            stock: Number(v.stock || 0),
                        })
                        triggerAddedPopup({
                            name: product.name,
                            variantTitle: v.title,
                            image: v.image_url || product.thumbnail_url,
                            price: vp.salePrice,
                        })
                    }}
                />
            )}

            {/* Serviceable Pincodes Modal */}
            {showPincodeList && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm max-h-[80vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
                        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b shrink-0">
                            <h3 className="text-sm font-black tracking-tight text-slate-900">Serviceable Pincodes</h3>
                            <button onClick={() => setShowPincodeList(false)} className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center hover:bg-slate-200 transition-colors shrink-0">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <PincodeList pincodes={serviceablePincodes} currentPincode={pincode} onSelect={selectPincode} />
                    </div>
                </div>
            )}

            {/* Notify Me Modal */}
            {notifyModalVisible && (
                <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="notify-modal-title">
                    <div className="absolute inset-0 bg-black/50" onClick={() => setNotifyModalVisible(false)} />
                    <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-2xl pb-8">
                        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                            <h3 id="notify-modal-title" className="text-base font-bold text-gray-900">Notify Me</h3>
                            <button type="button" aria-label="Close restock notification dialog" onClick={() => setNotifyModalVisible(false)} className="rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]">
                                <X className="w-6 h-6 text-gray-500" />
                            </button>
                        </div>
                        <form onSubmit={handleNotifyMe} className="px-5 pt-5 space-y-4">
                            <p className="text-xs text-gray-500 leading-relaxed">
                                This item is currently out of stock. Leave your details and we'll notify you when it's back.
                            </p>
                            {notifyNotice && (
                                <p
                                    role="status"
                                    className={`rounded-lg px-3 py-2 text-xs font-medium ${
                                        notifyNotice.type === "success"
                                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                            : "bg-rose-50 text-rose-700 border border-rose-200"
                                    }`}
                                >
                                    {notifyNotice.text}
                                </p>
                            )}
                            <input required name="name" type="text" aria-label="Full Name" placeholder="Full Name" className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]" />
                            <input required name="email" type="email" aria-label="Email Address" placeholder="Email Address" className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]" />
                            <input required name="phone" type="tel" aria-label="Phone Number" placeholder="Phone Number" className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]" />
                            <button type="submit" className="w-full py-3 bg-gray-900 text-white text-sm font-bold rounded-lg hover:bg-gray-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]">
                                Notify Me
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Image Zoom Lightbox */}
            {showLightbox && (
                <div className="fixed inset-0 z-[500] bg-white flex flex-col touch-none" role="dialog" aria-modal="true" aria-label="Product image zoom viewer">
                    <div className="p-5 flex justify-between items-center bg-white/80 backdrop-blur-md z-10">
                        <div>
                            <h4 className="text-[11px] font-black uppercase tracking-widest text-slate-900">Detail View</h4>
                            <p className="text-[10px] font-bold text-slate-500 uppercase mt-0.5">
                                {activeImage + 1} of {imageList.length}
                            </p>
                        </div>
                        <button type="button" aria-label="Close image zoom viewer" onClick={closeLightbox} className="w-11 h-11 bg-slate-900 text-white rounded-full flex items-center justify-center shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]">
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    <div
                        className="flex-1 relative overflow-hidden flex items-center justify-center bg-slate-50"
                        onTouchStart={onLightboxTouchStart}
                        onTouchMove={onLightboxTouchMove}
                        onTouchEnd={onLightboxTouchEnd}
                        onMouseDown={onLightboxMouseDown}
                        onMouseMove={onLightboxMouseMove}
                        onMouseUp={onLightboxMouseUp}
                        onMouseLeave={onLightboxMouseUp}
                        onWheel={onLightboxWheel}
                    >
                        <img
                            src={imageList[activeImage] || imageList[0] || "/placeholder.png"}
                            alt={product.name}
                            onDoubleClick={() => {
                                if (lightboxScale === 1) { setLightboxScale(2.5); setLightboxPan({ x: 0, y: 0 }) }
                                else { setLightboxScale(1); setLightboxPan({ x: 0, y: 0 }) }
                            }}
                            style={{ transform: `scale(${lightboxScale}) translate(${lightboxPan.x / lightboxScale}px, ${lightboxPan.y / lightboxScale}px)`, transition: dragging ? "none" : "transform 0.25s ease-out" }}
                            className={`max-w-[95%] max-h-[85vh] object-contain select-none ${lightboxScale > 1 ? (dragging ? "cursor-grabbing" : "cursor-grab") : ""}`}
                            draggable={false}
                        />
                        {imageList.length > 1 && (
                            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-between px-4">
                                <button onClick={() => lightboxPaginate(-1)} aria-label="Previous image" className="w-11 h-11 bg-white/70 backdrop-blur-md rounded-full flex items-center justify-center shadow-md hover:bg-white">
                                    <ChevronLeft className="w-6 h-6" />
                                </button>
                                <button onClick={() => lightboxPaginate(1)} aria-label="Next image" className="w-11 h-11 bg-white/70 backdrop-blur-md rounded-full flex items-center justify-center shadow-md hover:bg-white">
                                    <ChevronRight className="w-6 h-6" />
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="p-5 bg-white border-t border-slate-100 flex items-center justify-center">
                        <div className="flex items-center gap-5 bg-slate-100 p-2 rounded-2xl">
                            <button onClick={() => { const n = Math.max(lightboxScale - 0.5, 1); setLightboxScale(n); if (n === 1) setLightboxPan({ x: 0, y: 0 }) }} aria-label="Zoom out" className="p-2 hover:bg-white rounded-xl shadow-sm">
                                <ZoomOut className="w-5 h-5" />
                            </button>
                            <span className="text-[11px] font-black w-12 text-center tracking-widest">{Math.round(lightboxScale * 100)}%</span>
                            <button onClick={() => setLightboxScale(s => Math.min(s + 0.5, 4))} aria-label="Zoom in" className="p-2 hover:bg-white rounded-xl shadow-sm">
                                <ZoomIn className="w-5 h-5" />
                            </button>
                            <div className="w-[1px] h-4 bg-slate-200 mx-1" />
                            <button onClick={() => { setLightboxScale(1); setLightboxPan({ x: 0, y: 0 }) }} aria-label="Reset zoom" className="p-2 hover:bg-white rounded-xl shadow-sm text-slate-400">
                                <RotateCcw className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Redesigned Added-to-Bag Confirmation Popup (Mobile & Desktop) */}
            {addedPopup && (
                <div
                    role="status"
                    aria-live="polite"
                    data-added-bag-popup
                    className="fixed bottom-[9.25rem] left-3 right-3 md:left-auto md:right-6 md:bottom-6 md:w-[390px] z-[120] rounded-2xl border border-stone-200 bg-white p-3.5 shadow-[0_20px_50px_rgba(15,23,42,0.18)] animate-in fade-in slide-in-from-bottom-3 duration-200"
                >
                    <div className="flex items-start gap-3">
                        <div className="relative w-12 h-12 rounded-xl border border-stone-100 bg-stone-50 overflow-hidden shrink-0">
                            {addedPopup.image ? (
                                <Image src={addedPopup.image} alt={addedPopup.name} fill sizes="48px" className="object-cover" />
                            ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                    <ShoppingBag className="w-5 h-5 text-slate-300" />
                                </div>
                            )}
                            <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center ring-2 ring-white">
                                <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                            </span>
                        </div>

                        <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                                    Added to your bag
                                </span>
                                <button
                                    type="button"
                                    aria-label="Dismiss added to bag confirmation"
                                    onClick={dismissAddedPopup}
                                    className="w-6 h-6 -mr-1 -mt-1 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            </div>
                            <p className="text-xs font-bold text-slate-900 line-clamp-1 mt-0.5">
                                {addedPopup.pairName ? `${addedPopup.name} + ${addedPopup.pairName}` : addedPopup.name}
                            </p>
                            <p className="text-[11px] text-slate-600 truncate mt-0.5 tabular-nums">
                                {addedPopup.variantTitle && addedPopup.variantTitle !== "Default" && addedPopup.variantTitle !== "Standard"
                                    ? `${addedPopup.variantTitle} · ₹${Math.round(addedPopup.price).toLocaleString("en-IN")}`
                                    : `₹${Math.round(addedPopup.price).toLocaleString("en-IN")}`}
                            </p>
                        </div>
                    </div>

                    <div className="mt-2.5 pt-2.5 border-t border-stone-100 space-y-2.5">
                        <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-slate-600">
                                <span className="inline-flex items-center gap-1 font-medium">
                                    <Truck className="w-3 h-3 text-[#fc2779]" />
                                    {cartSubtotal >= FREE_SHIPPING_THRESHOLD
                                        ? "Free delivery unlocked"
                                        : `Add ₹${Math.ceil(FREE_SHIPPING_THRESHOLD - cartSubtotal).toLocaleString("en-IN")} more for free delivery`}
                                </span>
                            </div>
                            <div className="h-1 w-full rounded-full bg-slate-100 overflow-hidden">
                                <div
                                    className={`h-full transition-all duration-300 ${cartSubtotal >= FREE_SHIPPING_THRESHOLD ? "bg-emerald-500" : "bg-[#fc2779]"}`}
                                    style={{ width: `${Math.min(100, Math.round((cartSubtotal / FREE_SHIPPING_THRESHOLD) * 100))}%` }}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    dismissAddedPopup()
                                    openDrawer()
                                }}
                                className="h-9 rounded-xl border border-slate-200 bg-white text-slate-900 text-xs font-bold hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                            >
                                View Bag
                            </button>
                            <Link
                                href="/checkout"
                                onClick={dismissAddedPopup}
                                className="h-9 rounded-xl bg-[#fc2779] text-white text-xs font-bold flex items-center justify-center hover:bg-[#e11d74] transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                            >
                                Checkout
                            </Link>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

function PincodeList({ pincodes, currentPincode, onSelect }: { pincodes: any[]; currentPincode: string; onSelect: (code: string) => void }) {
    const [query, setQuery] = useState("")

    const filtered = query
        ? pincodes.filter(z => z.pincode.includes(query) || z.area_name?.toLowerCase().includes(query.toLowerCase()))
        : pincodes

    return (
        <div className="flex flex-col overflow-hidden">
            <div className="relative px-5 pt-4 pb-2">
                <Search className="absolute left-8 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                    type="text"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Search pincode or area..."
                    className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-200"
                />
            </div>
            <div className="overflow-y-auto px-5 pb-5 pt-1 space-y-1">
                {filtered.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">No matches found.</p>
                ) : (
                    filtered.map((z) => {
                        const isSelected = z.pincode === currentPincode
                        return (
                            <button
                                key={z.pincode}
                                type="button"
                                onClick={() => onSelect(z.pincode)}
                                className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition-all ${isSelected
                                        ? "border-slate-900 bg-slate-50"
                                        : "border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50"
                                    }`}
                            >
                                <div className="flex items-center gap-2 min-w-0">
                                    {isSelected && <Check className="w-3.5 h-3.5 text-slate-900 shrink-0" />}
                                    <span className={`text-sm font-bold truncate ${isSelected ? "text-slate-900" : "text-slate-700"}`}>{z.name || z.pincode}</span>
                                </div>
                                <span className={`text-xs font-mono shrink-0 ml-2 ${isSelected ? "text-slate-500" : "text-slate-400"}`}>{z.pincode}</span>
                            </button>
                        )
                    })
                )}
            </div>
        </div>
    )
}
