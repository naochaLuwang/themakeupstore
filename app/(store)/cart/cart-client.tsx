"use client"

import { useCart, type CartItem } from "@/components/store/use-cart"
import { Minus, Plus, ShoppingBag, X, Gift, Tag, Loader2, Trash2, Heart, Share2, RotateCw, Sparkles, Check, MessageCircle } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { useEffect, useState, useMemo } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { createClient } from "@/utils/supabase/client"
import { toast } from "sonner"
import { useRecentlyViewed } from "@/hooks/use-recently-viewed"
import { ProductCard } from "@/components/store/product-card"
import { FREE_SHIPPING_THRESHOLD } from "@/lib/cart-constants"
import { validatePromoCode } from "@/app/actions/promo"
import { checkPromoEligibility, recommendBagPromos } from "@/lib/promo-helper"
import { roundMoney } from "@/lib/promotion-engine"
import { lineSubtotal, linePriceLabel } from "@/lib/line-pricing"
import { usePromotions } from "@/hooks/use-promotions"
import dynamic from "next/dynamic"
import { CartOfferCards } from "@/components/store/cart-offer-cards"
import { cartStockIssue } from "@/lib/cart-stock"
import { outOfStockLast } from "@/lib/product-stock"
import { readCatalogPages } from "@/lib/catalog-pages"
import type { CatalogProduct } from "@/lib/storefront-catalog"
import { useFlashSales } from "@/components/store/flash-sales-provider"
import { pickShippingGapCandidates, pickTopUpMinis, topUpShelfSubtitle } from "@/lib/cart-topups"
import { Capacitor } from "@capacitor/core"
import { Share } from "@capacitor/share"
import { APP_ONLY_COUPON_MESSAGE, isAppOnlyWelcomePromo, isPersonalWelcomePromo } from "@/lib/app-coupon"
import { encodeSharedBagParam, parseSharedBagParam } from "@/lib/shared-bag"
import type { LiveCartItemPayload } from "@/lib/live-cart-item"
import type { LatestReorderSummary } from "@/app/actions/reorder"

const OfferProductsPanel = dynamic(() => import("@/components/store/offer-products-panel"), { ssr: false })

const EMPTY_LIST: any[] = []

interface CartClientProps {
    initialPromos?: any[]
    initialTopUpCandidates?: any[]
    initialLatestOrder?: LatestReorderSummary | null
}

export default function CartClient({
    initialPromos,
    initialTopUpCandidates,
    initialLatestOrder,
}: CartClientProps = {}) {
    const [offerRuleId, setOfferRuleId] = useState<string | null>(null)
    const [itemToRemove, setItemToRemove] = useState<CartItem | null>(null)
    const [movingToWishlist, setMovingToWishlist] = useState(false)
    const router = useRouter()
    const reduceMotion = useReducedMotion()
    const { checking: checkingOffers, error: offerError, refresh: refreshOffers } = usePromotions()
    const { items, addItem, removeItem, updateQuantity, bxgyDiscounts, giftProgress, hasAutomaticOffer, appliedPromo, setAppliedPromo, getDiscountAmount } = useCart() as any
    const { sales: flashSales, now: flashNow, userTier } = useFlashSales()
    const [mounted, setMounted] = useState(false)
    const isNativeApp = mounted ? Capacitor.isNativePlatform() : false
    const [recommendations, setRecommendations] = useState<any[]>([])
    const [topUpCandidates, setTopUpCandidates] = useState<any[]>(() => initialTopUpCandidates ?? EMPTY_LIST)
    const [couponCode, setCouponCode] = useState("")
    const [applyingCoupon, setApplyingCoupon] = useState(false)
    const [couponNotice, setCouponNotice] = useState<{ type: "error" | "success"; text: string } | null>(null)
    const [cartNotice, setCartNotice] = useState<{ type: "error" | "info" | "success"; text: string } | null>(null)
    const [welcomePromo, setWelcomePromo] = useState<any | null>(
        () => (initialPromos || EMPTY_LIST).find(isPersonalWelcomePromo) || null
    )
    const [allPromos, setAllPromos] = useState<any[]>(() => initialPromos ?? EMPTY_LIST)
    const [showCouponDrawer, setShowCouponDrawer] = useState(false)
    const [latestOrder, setLatestOrder] = useState<LatestReorderSummary | null>(
        () => initialLatestOrder ?? null
    )
    const [reorderingLast, setReorderingLast] = useState(false)
    const [sharedBagItems, setSharedBagItems] = useState<LiveCartItemPayload[]>([])
    const [sharedBagSkipped, setSharedBagSkipped] = useState(0)
    const [loadingSharedBag, setLoadingSharedBag] = useState(false)
    const [sharedBagDismissed, setSharedBagDismissed] = useState(false)
    const [copiedBagLink, setCopiedBagLink] = useState(false)
    const supabase = createClient()
    const viewedItems = useRecentlyViewed((s) => s.items)
    const recentlyViewed = outOfStockLast(viewedItems)
    const clearRecentlyViewed = useRecentlyViewed((s) => s.clear)

    useEffect(() => { document.title = "Shopping Cart | THE MAKEUP STORE WANGKHEI" }, [])

    useEffect(() => {
        setMounted(true)
        const cartState = useCart.getState()
        if (cartState.selectedShippingId === "pickup") {
            cartState.setShippingMethod({ id: "", name: "", price: 0, delivery_time_label: "" })
            cartState.setShippingPincode("")
        }
    }, [])

    useEffect(() => {
        let cancelled = false
        const loadPromos = () =>
            import("@/app/actions/promo")
                .then((mod) => (typeof mod.getActivePromos === "function" ? mod.getActivePromos() : []))
                .then((promos) => {
                    if (cancelled || !Array.isArray(promos)) return
                    setAllPromos(promos)
                    const personal = promos.find(isPersonalWelcomePromo) || null
                    setWelcomePromo(personal)
                })
                .catch(() => { })

        if (initialPromos === undefined) {
            void loadPromos()
        }
        if (initialTopUpCandidates === undefined) {
            import("@/app/actions/cart-topups")
                .then((mod) => (typeof mod.getCartTopUpCandidates === "function" ? mod.getCartTopUpCandidates() : []))
                .then((rows) => {
                    if (!cancelled && Array.isArray(rows)) setTopUpCandidates(rows)
                })
                .catch(() => { })
        }

        const onVoucherIssued = () => {
            void loadPromos()
        }
        window.addEventListener("tms:growth-voucher-issued", onVoucherIssued)
        return () => {
            cancelled = true
            window.removeEventListener("tms:growth-voucher-issued", onVoucherIssued)
        }
    }, [initialPromos, initialTopUpCandidates])

    useEffect(() => {
        if (typeof window === "undefined") return
        const params = new URLSearchParams(window.location.search)
        const bagRaw = params.get("bag")
        const entries = parseSharedBagParam(bagRaw)
        if (entries.length === 0) return

        let cancelled = false
        setLoadingSharedBag(true)
        fetch(`/api/cart/shared?bag=${encodeURIComponent(bagRaw || "")}`)
            .then((r) => r.json())
            .then((data) => {
                if (cancelled) return
                if (data?.ok && Array.isArray(data.items) && data.items.length > 0) {
                    setSharedBagItems(data.items)
                    setSharedBagSkipped(Number(data.skippedCount || 0))
                }
            })
            .catch(() => { })
            .finally(() => {
                if (!cancelled) setLoadingSharedBag(false)
            })
        return () => { cancelled = true }
    }, [])

    useEffect(() => {
        if (items.length > 0 || initialLatestOrder !== undefined) return
        let cancelled = false
        import("@/app/actions/reorder")
            .then((mod) => (typeof mod.getLatestReorderSummary === "function" ? mod.getLatestReorderSummary() : null))
            .then((summary) => {
                if (!cancelled && summary) setLatestOrder(summary)
            })
            .catch(() => { })
        return () => { cancelled = true }
    }, [items.length, initialLatestOrder])

    useEffect(() => {
        if (!mounted || isNativeApp || !appliedPromo || allPromos.length === 0) return
        const match = allPromos.find((p: any) => p.code === appliedPromo.code)
        if (match && isAppOnlyWelcomePromo(match)) {
            setAppliedPromo?.(null)
            setCouponNotice({ type: "error", text: APP_ONLY_COUPON_MESSAGE })
        }
    }, [mounted, isNativeApp, appliedPromo, allPromos, setAppliedPromo])

    const applyCartCoupon = async (rawCode: string) => {
        setCouponNotice(null)
        if (hasAutomaticOffer) {
            setCouponNotice({ type: "error", text: "Coupons cannot be combined with these offers" })
            return
        }
        const clean = rawCode.trim().toUpperCase()
        if (!clean || applyingCoupon) return
        setApplyingCoupon(true)
        try {
            const res = await validatePromoCode(clean, items, { isNativeApp })
            if (res.success) {
                setAppliedPromo?.(res)
                setCouponNotice({ type: "success", text: `Coupon ${clean} applied` })
                setCouponCode("")
                setShowCouponDrawer(false)
            } else {
                setCouponNotice({ type: "error", text: res.message || "Invalid coupon" })
            }
        } catch {
            setCouponNotice({ type: "error", text: "Failed to apply coupon" })
        } finally {
            setApplyingCoupon(false)
        }
    }

    const handleRemove = (variantId: string) => {
        removeItem(variantId)
        // DB sync handled by CartSync's debounced push
    }

    const requestRemoveItem = (item: CartItem) => {
        if (item.is_gift || item.is_bxgy_free) return
        setItemToRemove(item)
    }

    const confirmRemoveItem = () => {
        if (!itemToRemove || movingToWishlist) return
        const targetId = itemToRemove.variantId
        setItemToRemove(null)
        void handleRemove(targetId)
    }

    const moveTargetToWishlist = async (target: CartItem) => {
        if (movingToWishlist || target.is_gift || target.is_bxgy_free) return
        const productId = target.productId || target.id
        setMovingToWishlist(true)
        try {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) {
                setItemToRemove(null)
                router.push("/login?" + new URLSearchParams({ next: "/cart" }))
                return
            }
            const { data: existing, error: lookupError } = await supabase
                .from("wishlist")
                .select("id")
                .eq("user_id", user.id)
                .eq("product_id", productId)
                .maybeSingle()
            if (lookupError) throw lookupError
            if (!existing) {
                const { error: insertError } = await supabase
                    .from("wishlist")
                    .insert({ user_id: user.id, product_id: productId })
                if (insertError) throw insertError
            }
            window.dispatchEvent(new CustomEvent("wishlist-updated"))
            removeItem(target.variantId)
            setItemToRemove(null)
            setCartNotice({ type: "success", text: existing ? "Saved in your wishlist & removed from bag" : "Moved to wishlist" })
        } catch {
            setCartNotice({ type: "error", text: "Could not move item to wishlist. Please try again." })
        } finally {
            setMovingToWishlist(false)
        }
    }

    const moveItemToWishlist = async () => {
        if (!itemToRemove || movingToWishlist) return
        await moveTargetToWishlist(itemToRemove)
    }

    const handleUpdateQuantity = async (variantId: string, newQty: number) => {
        if (newQty < 1) return
        const item = items.find((i: { variantId: string; quantity: number; stock?: number }) => i.variantId === variantId)
        if (item && newQty > item.quantity && typeof item.stock === "number" && newQty > item.stock) {
            setCartNotice({ type: "info", text: `Only ${item.stock} in stock for ${item.name || "this item"}.` })
            return
        }
        setCartNotice(null)
        updateQuantity(variantId, newQty)
        // DB sync handled by CartSync's debounced push
    }

    const subtotal = useMemo(() => roundMoney(items.filter((i: any) => !i.is_gift && !i.is_bxgy_free).reduce((acc: number, i: any) => acc + lineSubtotal(i), 0)), [items])
    const totalMRP = useMemo(() => roundMoney(items.filter((i: any) => !i.is_gift && !i.is_bxgy_free).reduce((acc: number, i: any) => acc + ((i.originalPrice || i.price) * i.quantity), 0)), [items])
    const totalDiscount = Math.max(0, totalMRP - subtotal)
    const outOfStockVariants = useMemo(() => items.filter((i: any) => (i.stock ?? 1) <= 0 && !i.is_gift && !i.is_bxgy_free), [items])
    const hasOutOfStock = outOfStockVariants.length > 0
    const hasStockProblems = items.some((item: any) => !!cartStockIssue(item))
    const checkoutBlocked = hasStockProblems || checkingOffers || !!offerError
    const checkoutBlockLabel = hasOutOfStock ? 'Some items are out of stock'
        : hasStockProblems ? 'Check item quantities'
        : offerError ? 'Unable to verify availability' : 'Checking availability…'
    const giftItems = useMemo(() => items.filter((i: any) => i.is_gift), [items])
    const totalBXGYDiscount = useMemo(() => (bxgyDiscounts || []).reduce((sum: number, d: any) => sum + d.discount_amount, 0), [bxgyDiscounts])
    const promoDiscount = mounted && typeof getDiscountAmount === "function" ? getDiscountAmount() : 0
    const totalSaving = totalDiscount + totalBXGYDiscount + promoDiscount
    const freeShippingRemaining = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal)
    const topUpMinis = useMemo(() => {
        const inBagIds = new Set<string>(items.map((i: any) => String(i.productId)))
        return pickTopUpMinis(topUpCandidates, inBagIds, flashSales, flashNow, userTier, 8)
    }, [topUpCandidates, items, flashSales, flashNow, userTier])
    const shippingGapItems = useMemo(() => {
        if (freeShippingRemaining <= 0) return []
        const inBagIds = new Set<string>(items.map((i: any) => String(i.productId)))
        return pickShippingGapCandidates(topUpCandidates, inBagIds, freeShippingRemaining, flashSales, flashNow, userTier, 6)
    }, [freeShippingRemaining, topUpCandidates, items, flashSales, flashNow, userTier])

    const handleQuickAddMini = (mini: { product: any; variant: any; salePrice: number; mrp: number }) => {
        const p = mini.product
        const v = mini.variant
        const catIds = [
            ...(p.category_id ? [p.category_id] : []),
            ...(Array.isArray(p.product_categories) ? p.product_categories.map((pc: any) => pc.category_id).filter(Boolean) : []),
        ]
        addItem?.({
            id: v.id || p.id,
            productId: p.id,
            variantId: v.id || p.id,
            name: p.name,
            price: mini.salePrice,
            mrp: mini.mrp,
            originalPrice: mini.mrp,
            image: v.image_url || p.thumbnail_url,
            quantity: 1,
            variantTitle: v.title || "Standard",
            categoryId: p.category_id,
            categoryIds: catIds,
            brand: p.brand || "",
            stock: Number(v.stock || 0),
        })
        setCartNotice({ type: "success", text: `Added ${p.name} to bag` })
    }

    const paidCartItems = useMemo(
        () => items.filter((i: CartItem) => !i.is_gift && !i.is_bxgy_free),
        [items]
    )

    const sharedBagParam = useMemo(
        () =>
            encodeSharedBagParam(
                paidCartItems.map((i: CartItem) => ({
                    variantId: String(i.variantId || i.id),
                    quantity: Number(i.quantity || 1),
                }))
            ),
        [paidCartItems]
    )

    const whatsappShareHref = useMemo(() => {
        if (!sharedBagParam) return null
        const origin = typeof window !== "undefined" ? window.location.origin : "https://themakeupstorewangkhei.com"
        const url = `${origin}/cart?bag=${encodeURIComponent(sharedBagParam)}`
        return `https://wa.me/?text=${encodeURIComponent(`Check out my beauty picks from The Makeup Store Wangkhei: ${url}`)}`
    }, [sharedBagParam])

    const handleShareBag = async () => {
        const param = sharedBagParam
        if (!param || typeof window === "undefined") return
        const url = `${window.location.origin}/cart?bag=${encodeURIComponent(param)}`
        try {
            if (isNativeApp) {
                await Share.share({
                    title: "My Bag at The Makeup Store",
                    text: "Check out these picks from The Makeup Store Wangkhei",
                    url,
                    dialogTitle: "Share Bag",
                })
                return
            }
            if (typeof navigator !== "undefined" && navigator.share) {
                await navigator.share({
                    title: "My Bag at The Makeup Store",
                    text: "Check out these picks from The Makeup Store Wangkhei",
                    url,
                })
                return
            }
            if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(url)
                setCopiedBagLink(true)
                toast.success("Bag link copied! Live prices & stock apply when opened.")
                setTimeout(() => setCopiedBagLink(false), 2500)
                return
            }
        } catch {
            // Fall through silently if native/browser share cancelled
        }
        toast.info("Copy this link from your address bar to share your bag.")
    }

    const pushLiveItemsToBag = (liveItems: LiveCartItemPayload[]) => {
        const store = useCart.getState()
        for (const item of liveItems) {
            for (let i = 0; i < item.quantity; i++) {
                store.addItem({
                    id: item.id,
                    productId: item.productId,
                    variantId: item.variantId,
                    name: item.name,
                    variantTitle: item.variantTitle,
                    price: item.price,
                    mrp: item.mrp,
                    originalPrice: item.originalPrice,
                    image: item.image,
                    quantity: 1,
                    stock: item.stock,
                    brand: item.brand,
                    categoryId: item.categoryId,
                    categoryIds: item.categoryIds,
                })
            }
        }
    }

    const handleAddSharedBag = () => {
        if (sharedBagItems.length === 0) return
        pushLiveItemsToBag(sharedBagItems)
        setSharedBagDismissed(true)
        setSharedBagItems([])
        toast.success(`Added ${sharedBagItems.length} item${sharedBagItems.length === 1 ? "" : "s"} to your bag`)
        if (typeof window !== "undefined") {
            const url = new URL(window.location.href)
            url.searchParams.delete("bag")
            window.history.replaceState({}, "", url.pathname + url.search)
        }
    }

    const handleQuickReorderLatest = async () => {
        if (!latestOrder || reorderingLast) return
        setReorderingLast(true)
        try {
            const mod = await import("@/app/actions/reorder")
            const res = await mod.getReorderCartItems(latestOrder.orderId)
            if (!res.ok) {
                toast.error(res.error || "Could not reorder past items")
                return
            }
            if (res.items.length === 0) {
                toast.info("None of those items are currently in stock")
                return
            }
            pushLiveItemsToBag(res.items)
            toast.success(
                res.skippedNames.length > 0
                    ? `Added ${res.items.length} items (${res.skippedNames.length} sold out)`
                    : `Added ${res.items.length} item${res.items.length === 1 ? "" : "s"} from ${latestOrder.code}`
            )
        } catch {
            toast.error("Could not load previous order")
        } finally {
            setReorderingLast(false)
        }
    }
    const discountMap = useMemo(() => {
        const map: Record<string, { amount: number; freeQty: number }> = {}
            ; (bxgyDiscounts || []).forEach((d: any) => {
                const existing = map[d.variant_id] || { amount: 0, freeQty: 0 }
                existing.amount += d.discount_amount
                existing.freeQty += d.free_quantity || 0
                map[d.variant_id] = existing
            })
        return map
    }, [bxgyDiscounts])

    useEffect(() => {
        if (items.length > 0) {
            const productIds = [...new Set(items.map((i: any) => i.productId))]
            supabase
                .from("products")
                .select("*, product_categories(category_id), product_variants(id, price, stock, title, image_url)").eq("status", "active")
                .in("id", productIds)
                .limit(1)
                .then(({ data }: any) => {
                    if (data?.length) {
                        const brand = data[0].brand
                        if (brand) {
                            readCatalogPages<CatalogProduct>((from, to) => supabase
                                .from("products")
                                .select("*, product_categories(category_id), product_variants(id, price, stock, title, image_url)").eq("status", "active")
                                .eq("brand", brand)
                                .not("id", "in", `(${productIds.join(",")})`)
                                .order("id").range(from, to))
                                .then(recs => setRecommendations(outOfStockLast(recs).slice(0, 6)))
                                .catch(() => setRecommendations([]))
                        }
                    }
                })
        } else {
            setRecommendations([])
        }
    }, [items.length])

    if (!mounted) return null

    const totalQty = items.filter((i: any) => !i.is_gift && !i.is_bxgy_free).reduce((a: number, b: any) => a + b.quantity, 0)

    const welcomeBanner = !hasAutomaticOffer && !appliedPromo && welcomePromo ? (() => {
        const minReq = Number(welcomePromo.min_order_amount || 999)
        const needed = Math.max(0, Math.round(minReq - subtotal))
        const appLocked = isAppOnlyWelcomePromo(welcomePromo) && !isNativeApp
        const eligible = needed === 0 && !appLocked
        return (
            <div className="rounded-xl border border-pink-200 bg-pink-50/75 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">
                        Welcome Gift · ₹{Number(welcomePromo.discount_value || 200)} Off ({welcomePromo.code})
                    </p>
                    <p className="text-[11px] text-pink-700 mt-0.5">
                        {appLocked
                            ? "App exclusive — open The Makeup Store mobile app to redeem."
                            : eligible
                                ? "Your bag qualifies! Tap Apply to save now."
                                : `Add ₹${needed.toLocaleString("en-IN")} more (min ₹${minReq.toLocaleString("en-IN")}) to unlock.`}
                    </p>
                </div>
                {appLocked ? (
                    <Link
                        href="/welcome"
                        className="shrink-0 h-8 px-3 rounded-full border border-pink-300 bg-white text-[#fc2779] text-xs font-bold inline-flex items-center justify-center hover:bg-pink-50 transition-colors"
                    >
                        Open App
                    </Link>
                ) : eligible ? (
                    <button
                        type="button"
                        disabled={applyingCoupon || checkingOffers}
                        onClick={() => applyCartCoupon(welcomePromo.code)}
                        className="shrink-0 h-8 px-3.5 rounded-full bg-[#fc2779] text-white text-xs font-bold hover:bg-[#e0226b] transition-colors disabled:opacity-50"
                    >
                        {applyingCoupon ? "Applying..." : "Apply"}
                    </button>
                ) : null}
            </div>
        )
    })() : null

    const bagPromoRecs = !hasAutomaticOffer && !appliedPromo
        ? recommendBagPromos(allPromos, items, { isNativeApp, hasAutomaticOffer })
        : { bestEligible: null, closestLocked: null }

    const bestPromoBanner = !hasAutomaticOffer && !appliedPromo ? (
        bagPromoRecs.bestEligible && bagPromoRecs.bestEligible.promo.code !== welcomePromo?.code ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">
                        Best Deal · Save ₹{Math.round(bagPromoRecs.bestEligible.discount).toLocaleString("en-IN")} ({bagPromoRecs.bestEligible.promo.code})
                    </p>
                    <p className="text-[11px] text-emerald-700 mt-0.5">
                        Highest eligible coupon discount for your bag.
                    </p>
                </div>
                <button
                    type="button"
                    disabled={applyingCoupon || checkingOffers}
                    onClick={() => applyCartCoupon(bagPromoRecs.bestEligible!.promo.code)}
                    className="shrink-0 h-8 px-3.5 rounded-full bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                    {applyingCoupon ? "Applying..." : "Apply"}
                </button>
            </div>
        ) : !bagPromoRecs.bestEligible && bagPromoRecs.closestLocked && bagPromoRecs.closestLocked.promo.code !== welcomePromo?.code ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-amber-900">
                    Add <strong>₹{bagPromoRecs.closestLocked.amountNeeded.toLocaleString("en-IN")}</strong> more to unlock{" "}
                    <strong>₹{Math.round(bagPromoRecs.closestLocked.potentialDiscount).toLocaleString("en-IN")} OFF</strong> with{" "}
                    <span className="font-bold">{bagPromoRecs.closestLocked.promo.code}</span>
                </p>
            </div>
        ) : null
    ) : null

    const topUpSubtitle = topUpShelfSubtitle(
        subtotal,
        !appliedPromo && welcomePromo ? Number(welcomePromo.min_order_amount || 999) : null
    )
    const shelfItems = freeShippingRemaining > 0 && shippingGapItems.length > 0 ? shippingGapItems : topUpMinis
    const shelfHeading = freeShippingRemaining > 0 && shippingGapItems.length > 0
        ? "Add to Unlock Free Shipping"
        : "Complete Your Bag · Under ₹299"
    const renderTopUpShelf = (mobile = false) => shelfItems.length > 0 ? (
        <div className={mobile ? "px-5 mb-5" : "mt-10 pt-8 border-t border-slate-100"}>
            <div className="flex items-baseline justify-between gap-2 mb-3">
                <div>
                    <h3 className={mobile ? "text-sm font-extrabold tracking-wider text-gray-900" : "text-xs font-semibold uppercase tracking-widest text-slate-500"}>
                        {shelfHeading}
                    </h3>
                    <p className="text-[11px] font-medium text-[#fc2779] mt-0.5">{topUpSubtitle}</p>
                </div>
            </div>
            <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
                {shelfItems.map((mini) => (
                    <div
                        key={mini.product.id}
                        className="w-36 shrink-0 rounded-xl border border-slate-100 bg-white p-2.5 flex flex-col justify-between shadow-[0_1px_4px_rgba(0,0,0,0.03)]"
                    >
                        <div>
                            <Link href={`/products/${mini.product.id}`} className="block aspect-square rounded-lg bg-slate-50 overflow-hidden mb-2">
                                <img
                                    src={mini.variant.image_url || mini.product.thumbnail_url || "/placeholder.png"}
                                    alt={mini.product.name}
                                    className="w-full h-full object-cover"
                                />
                            </Link>
                            <p className="text-[11px] font-semibold text-slate-900 line-clamp-2 leading-snug">
                                {mini.product.name}
                            </p>
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                                <span className="text-xs font-bold text-slate-900">₹{mini.salePrice}</span>
                                {mini.mrp > mini.salePrice && (
                                    <span className="ml-1 text-[10px] text-slate-400 line-through">₹{mini.mrp}</span>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => handleQuickAddMini(mini)}
                                className="h-7 px-2.5 rounded-full bg-gray-900 text-white text-[10px] font-bold hover:bg-[#fc2779] transition-colors shrink-0"
                            >
                                + Add
                            </button>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    ) : null

    // Desktop layout
    const desktop = (
        <div className="hidden lg:block min-h-screen bg-white">
            <div className="max-w-7xl mx-auto px-8 py-10">
                {/* Breadcrumb */}
                <div className="flex items-center gap-2 text-xs text-slate-400 mb-6">
                    <Link href="/" className="hover:text-slate-600 transition-colors">Home</Link>
                    <span>/</span>
                    <span className="text-slate-900 font-medium">Cart</span>
                </div>

                {/* Header */}
                <div className="flex items-end justify-between mb-8">
                    <div>
                        <h1 className="text-[28px] font-light text-slate-900 tracking-tight">
                            Shopping Cart
                        </h1>
                        <p className="text-sm text-slate-400 mt-1.5">
                            {totalQty} item{totalQty !== 1 ? "s" : ""}
                        </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                        {paidCartItems.length > 0 && (
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={handleShareBag}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-colors"
                                >
                                    {copiedBagLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
                                    {copiedBagLink ? "Link Copied" : "Share Bag"}
                                </button>
                                {whatsappShareHref && (
                                    <a
                                        href={whatsappShareHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label="Send bag on WhatsApp"
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
                                    >
                                        <MessageCircle className="w-3.5 h-3.5" />
                                        WhatsApp
                                    </a>
                                )}
                            </div>
                        )}
                        <Link href="/shop" className="text-sm text-slate-400 hover:text-slate-900 transition-colors border-b border-slate-200 hover:border-slate-900 pb-0.5 ml-1.5">
                            Continue Shopping &rarr;
                        </Link>
                    </div>
                </div>

                {/* Shared Bag Preview */}
                {!sharedBagDismissed && (loadingSharedBag || sharedBagItems.length > 0) && (
                    <div className="mb-4 rounded-xl border border-pink-200 bg-pink-50/60 p-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold uppercase tracking-wider text-[#fc2779]">
                                {loadingSharedBag ? "Loading Shared Bag..." : `Shared Bag Ready (${sharedBagItems.length} in stock)`}
                            </p>
                            {!loadingSharedBag && (
                                <p className="text-xs text-slate-600 mt-1">
                                    {sharedBagItems.map((i) => `${i.name}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`).join(", ")}
                                    {sharedBagSkipped > 0 ? ` · ${sharedBagSkipped} unavailable skipped` : ""}
                                </p>
                            )}
                        </div>
                        {!loadingSharedBag && (
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleAddSharedBag}
                                    className="rounded-lg bg-[#fc2779] px-4 py-2 text-xs font-bold text-white hover:bg-[#e51f6a] transition-colors"
                                >
                                    Add All to Bag
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSharedBagDismissed(true)}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                                >
                                    Dismiss
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {/* Free shipping bar */}
                {freeShippingRemaining > 0 && (
                    <div className="mb-4 bg-slate-50 border border-slate-100 rounded-lg p-4">
                        <div className="flex items-center justify-between text-sm">
                            <span className="text-slate-500">
                                Add <span className="font-semibold text-slate-900">₹{freeShippingRemaining.toLocaleString()}</span> more for <span className="font-semibold text-emerald-600">free shipping</span>
                            </span>
                            <span className="text-xs text-slate-400">₹{FREE_SHIPPING_THRESHOLD.toLocaleString()}</span>
                        </div>
                        <div className="mt-2 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-emerald-500 rounded-full transition-all"
                                style={{ width: `${Math.min(100, (subtotal / FREE_SHIPPING_THRESHOLD) * 100)}%` }}
                            />
                        </div>
                        <p className="mt-2 text-xs text-slate-500">
                            In Imphal? <span className="font-semibold text-pink-600">Free Wangkhei Store Pickup</span> (ready in ~2 hrs) is available at checkout on any order.
                        </p>
                    </div>
                )}

                {/* Gift progress banners - desktop */}
                {(giftProgress || []).filter((gp: any) => !gp.qualifies && gp.neededAmount > 0 && gp.qualifyingVariantIds.length > 0).length > 0 && (
                    <div className="mb-6 space-y-3">
                        {(giftProgress || []).filter((gp: any) => !gp.qualifies && gp.neededAmount > 0 && gp.qualifyingVariantIds.length > 0).map((gp: any) => {
                            const totalForProgress = gp.currentSubtotal + gp.neededAmount
                            const progressPct = totalForProgress > 0 ? Math.min(100, (gp.currentSubtotal / totalForProgress) * 100) : 0
                            return (
                                <div key={gp.ruleId} className="bg-white border border-amber-200 rounded-xl overflow-hidden shadow-sm">
                                    <div className="flex items-center gap-4 p-4">
                                        {gp.giftProductImage ? (
                                            <Image src={gp.giftProductImage} alt={gp.giftProductName} width={64} height={64} className="w-16 h-16 rounded-xl object-cover border border-slate-100 shrink-0" />
                                        ) : (
                                            <div className="w-16 h-16 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
                                                <ShoppingBag className="w-6 h-6 text-amber-500" />
                                            </div>
                                        )}
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-semibold text-slate-900">
                                                Free Gift: {gp.giftProductName}
                                            </p>
                                            <p className="text-xs text-amber-700 mt-0.5">
                                                Add <strong>₹{gp.neededAmount.toLocaleString()}</strong>{gp.triggerType !== 'cart_total' ? <> from <strong>{gp.qualifyingLabel}</strong></> : null} more to get it free
                                            </p>
                                            <div className="mt-2.5 h-1.5 bg-amber-100 rounded-full overflow-hidden">
                                                <div className="h-full bg-amber-500 rounded-full transition-all" style={{ width: `${progressPct}%` }} />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}

                <CartOfferCards onShop={setOfferRuleId} className="mb-6" />

                {cartNotice && (
                    <div
                        role="status"
                        className={`mb-4 rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
                            cartNotice.type === "error"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : cartNotice.type === "success"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                    >
                        <span>{cartNotice.text}</span>
                        <button type="button" onClick={() => setCartNotice(null)} aria-label="Dismiss notice" className="text-current opacity-60 hover:opacity-100">×</button>
                    </div>
                )}

                <div className="flex gap-10 items-start">
                    {/* Items Column */}
                    <div className="flex-1 min-w-0">
                        {/* Table header */}
                        <div className="hidden lg:grid grid-cols-[1fr_120px_140px_100px] gap-4 pb-3 border-b border-slate-100 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                            <span>Product</span>
                            <span className="text-center">Price</span>
                            <span className="text-center">Quantity</span>
                            <span className="text-right">Subtotal</span>
                        </div>

                        <div className="divide-y divide-slate-50">
                            <AnimatePresence initial={false}>
                            {items.map((item: any) => {
                                const lineTotal = lineSubtotal(item)
                                const unitMrp = (item.originalPrice || item.price)
                                const hasDiscount = unitMrp * item.quantity > lineTotal
                                const dm = discountMap[item.variantId]
                                const bxgyLine = (dm?.amount || 0) > 0
                                const freeQty = dm?.freeQty || 0
                                const coversFullUnits = bxgyLine && freeQty > 0 && (dm?.amount || 0) >= item.price * freeQty
                                const payableLine = roundMoney(lineTotal - (dm?.amount || 0))

                                return (
                                    <motion.div
                                        key={item.variantId}
                                        layout={!reduceMotion}
                                        exit={reduceMotion ? undefined : { opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0, scale: 0.98 }}
                                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                                        className="py-6 lg:grid lg:grid-cols-[1fr_120px_140px_100px] lg:gap-4 flex gap-4 overflow-hidden"
                                    >
                                        {/* Product info */}
                                        <div className="flex gap-4 min-w-0">
                                            <Link href={`/products/${item.productId || item.id}`} className="w-24 h-28 bg-slate-50 rounded-lg overflow-hidden shrink-0 block">
                                                <Image
                                                    src={item.image || "/placeholder.png"}
                                                    alt={item.name}
                                                    width={96}
                                                    height={112}
                                                    className="w-full h-full object-cover"
                                                />
                                            </Link>
                                            <div className="min-w-0 flex flex-col justify-between py-1">
                                                <div>
                                                    <Link href={`/products/${item.productId || item.id}`} className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2 hover:underline">{item.name}</Link>
                                                    {item.variantTitle && (
                                                        <p className="text-xs text-slate-400 mt-0.5">{item.variantTitle}</p>
                                                    )}
                                                    {item.priceBreakdown?.some((g: { price: number }) => g.price !== item.price) && (
                                                        <p className="text-[10px] text-slate-500 mt-1">Offer units use original prices · {linePriceLabel(item)}</p>
                                                    )}
                                                    {cartStockIssue(item) && (
                                                        <span className="mt-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-red-50 text-red-600 border border-red-100">
                                                            {cartStockIssue(item)}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    <button
                                                        onClick={() => requestRemoveItem(item)}
                                                        className={`text-xs transition-colors w-fit ${item.is_gift || item.is_bxgy_free ? 'text-slate-300 cursor-not-allowed' : 'text-slate-400 hover:text-red-500'}`}
                                                    >
                                                        {item.is_gift || item.is_bxgy_free ? 'Free Gift' : 'Remove'}
                                                    </button>
                                                    {!(item.is_gift || item.is_bxgy_free) && (
                                                        <button
                                                            type="button"
                                                            disabled={movingToWishlist}
                                                            onClick={() => { void moveTargetToWishlist(item) }}
                                                            aria-label={`Save ${item.name} for later`}
                                                            title="Save for later"
                                                            className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#fc2779] hover:bg-pink-50 transition-colors disabled:opacity-50"
                                                        >
                                                            <Heart className="w-3.5 h-3.5" />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Price - desktop */}
                                        <div className="hidden lg:flex flex-col items-center justify-center">
                                            {item.is_gift || item.is_bxgy_free ? (
                                                <span className="text-xs font-bold text-purple-600 bg-purple-50 px-2 py-0.5 rounded">FREE</span>
                                            ) : discountMap[item.variantId]?.amount > 0 ? (
                                                <div className="flex flex-col items-center gap-1">
                                                    <p className="text-xs text-slate-400 line-through">{linePriceLabel(item)}</p>
                                                    <span className="text-[10px] font-bold text-pink-600 bg-pink-50 px-1.5 py-0.5 rounded">{coversFullUnits ? `${freeQty} FREE` : `SAVE ₹${Math.round(dm?.amount || 0)}`}</span>
                                                </div>
                                            ) : (
                                                <>
                                                    <p className="text-sm font-semibold text-slate-900">{linePriceLabel(item)}</p>
                                                    {hasDiscount && (
                                                        <p className="text-xs text-slate-400 line-through">{'₹' + unitMrp.toLocaleString()}</p>
                                                    )}
                                                </>
                                            )}
                                        </div>

                                        {/* Quantity - desktop */}
                                        <div className="hidden lg:flex flex-col items-center justify-center gap-1.5">
                                            {item.is_gift || item.is_bxgy_free ? (
                                                <span className="text-xs font-semibold text-purple-600 bg-purple-50 px-3 py-1 rounded-full">Qty: 1</span>
                                            ) : (
                                                <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden">
                                                    <button
                                                        onClick={() => {
                                                            if (item.quantity <= 1) {
                                                                requestRemoveItem(item)
                                                            } else {
                                                                handleUpdateQuantity(item.variantId, item.quantity - 1)
                                                            }
                                                        }}
                                                        className="w-9 h-9 flex items-center justify-center hover:bg-slate-50 transition-colors"
                                                    >
                                                        <Minus className="w-3 h-3 text-slate-500" />
                                                    </button>
                                                    <span className="w-9 text-center text-sm font-semibold text-slate-900 select-none">{item.quantity}</span>
                                                    <button
                                                        onClick={() => handleUpdateQuantity(item.variantId, item.quantity + 1)}
                                                        className="w-9 h-9 flex items-center justify-center hover:bg-slate-50 transition-colors"
                                                    >
                                                        <Plus className="w-3 h-3 text-slate-500" />
                                                    </button>
                                                </div>
                                            )}
                                            {coversFullUnits && item.quantity - freeQty > 0 && (
                                                <span className="text-[10px] font-semibold text-pink-600 whitespace-nowrap">{item.quantity - freeQty} paid + {freeQty} free</span>
                                            )}
                                        </div>

                                        {/* Subtotal - desktop */}
                                        <div className="hidden lg:flex flex-col items-end justify-center">
                                            {item.is_gift || item.is_bxgy_free ? (
                                                <span className="text-xs font-bold text-purple-600">₹0</span>
                                            ) : discountMap[item.variantId]?.amount > 0 ? (
                                                <div className="flex flex-col items-end gap-0.5">
                                                    <span className="text-xs text-slate-400 line-through">₹{roundMoney(lineTotal).toLocaleString()}</span>
                                                    <span className="text-xs font-semibold text-pink-600">₹{payableLine.toLocaleString()}</span>
                                                </div>
                                            ) : (
                                                <p className="text-sm font-semibold text-slate-900">₹{roundMoney(lineTotal).toLocaleString()}</p>
                                            )}
                                        </div>
                                    </motion.div>
                                )
                            })}
                            </AnimatePresence>
                        </div>

                        {/* Coupon */}
                        <div className="mt-6 pt-6 border-t border-slate-100 space-y-3">
                            {welcomeBanner}
                            {bestPromoBanner}
                            {appliedPromo ? (
                                <div className="flex items-center justify-between rounded-lg border border-pink-200 bg-pink-50/60 px-4 py-2.5 max-w-md">
                                    <div>
                                        <p className="text-xs font-bold text-slate-900">{appliedPromo.code} applied</p>
                                        <p className="text-[11px] font-semibold text-pink-600">Saving ₹{Math.round(promoDiscount).toLocaleString("en-IN")}</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => { setAppliedPromo?.(null); setCouponNotice(null) }}
                                        className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                                    >
                                        Remove
                                    </button>
                                </div>
                            ) : (
                                <div className="flex gap-3">
                                    <input
                                        type="text"
                                        aria-label="Coupon code"
                                        placeholder="Enter coupon code"
                                        value={couponCode}
                                        onChange={e => setCouponCode(e.target.value.toUpperCase())}
                                        className="flex-1 max-w-xs h-10 px-4 text-sm border border-slate-200 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779] focus-visible:border-[#fc2779]"
                                    />
                                    <button
                                        onClick={() => applyCartCoupon(couponCode)}
                                        disabled={checkingOffers || hasAutomaticOffer || applyingCoupon || !couponCode.trim()}
                                        className="h-10 px-5 text-xs font-semibold uppercase tracking-wider text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50 inline-flex items-center gap-2"
                                    >
                                        {applyingCoupon ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                                        Apply
                                    </button>
                                    {allPromos.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => { setCouponNotice(null); setShowCouponDrawer(true) }}
                                            className="h-10 px-4 text-xs font-bold text-[#fc2779] border border-[#fc2779]/30 bg-pink-50/50 rounded-lg hover:bg-pink-50 transition-colors inline-flex items-center gap-1.5"
                                        >
                                            <Tag className="w-3.5 h-3.5" />
                                            View Coupons ({allPromos.length})
                                        </button>
                                    )}
                                </div>
                            )}
                            {couponNotice && (
                                <p
                                    role="status"
                                    className={`text-xs font-medium ${couponNotice.type === "error" ? "text-rose-600" : "text-emerald-700"}`}
                                >
                                    {couponNotice.text}
                                </p>
                            )}
                        </div>

                        {renderTopUpShelf(false)}

                        {/* Recommendations */}
                        {renderTopUpShelf(true)}
                {recommendations.length > 0 && (
                            <div className="mt-10 pt-8 border-t border-slate-100">
                                <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-5">You Might Also Like</h3>
                                <div className="flex gap-5 overflow-x-auto no-scrollbar pb-2">
                                    {recommendations.map((rec: any) => (
                                        <div key={rec.id} className="w-48 shrink-0">
                                            <ProductCard product={rec} />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Summary Column */}
                    <div className="w-[340px] shrink-0">
                        <div className="bg-slate-50 rounded-xl p-6 sticky top-6">
                            <h2 className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-6">Order Summary</h2>
                            <div className="space-y-3">
                                <div className="flex justify-between text-sm">
                                    <span className="text-slate-500">Total MRP ({totalQty} item{totalQty !== 1 ? 's' : ''})</span>
                                    <span className="font-medium text-slate-900">₹{totalMRP.toLocaleString()}</span>
                                </div>
                                {totalDiscount > 0 && (
                                    <div className="flex justify-between text-sm">
                                        <span className="text-emerald-600">Discount</span>
                                        <span className="font-medium text-emerald-600">-₹{totalDiscount.toLocaleString()}</span>
                                    </div>
                                )}
                                {totalBXGYDiscount > 0 && (
                                    <div className="flex justify-between text-sm">
                                        <span className="text-[#fc2779] flex items-center gap-1.5">
                                            <Tag className="w-3.5 h-3.5" />
                                            Buy X Get Y
                                        </span>
                                        <span className="font-medium text-[#fc2779]">-₹{totalBXGYDiscount.toLocaleString()}</span>
                                    </div>
                                )}
                                {giftItems.length > 0 && (
                                    <div className="flex justify-between text-sm">
                                        <span className="text-purple-600 flex items-center gap-1.5">
                                            <Gift className="w-3.5 h-3.5" />
                                            Free Gift{giftItems.length > 1 ? 's' : ''}
                                        </span>
                                        <span className="font-medium text-purple-600">FREE</span>
                                    </div>
                                )}
                                {promoDiscount > 0 && appliedPromo && (
                                    <div className="flex justify-between text-sm">
                                        <span className="text-pink-600 flex items-center gap-1.5">
                                            <Tag className="w-3.5 h-3.5" />
                                            Coupon ({appliedPromo.code})
                                        </span>
                                        <span className="font-medium text-pink-600">-₹{Math.round(promoDiscount).toLocaleString()}</span>
                                    </div>
                                )}
                                <div className="flex justify-between text-sm">
                                    <span className="text-slate-500">Shipping</span>
                                    <span className="font-medium text-slate-500">Calculated at checkout</span>
                                </div>
                                <div className="border-t border-slate-200 pt-3 flex justify-between items-baseline">
                                    <span className="text-sm font-semibold text-slate-900">Total</span>
                                    <span className="text-xl font-light text-slate-900">₹{Math.max(0, roundMoney(subtotal - totalBXGYDiscount - promoDiscount)).toLocaleString()}</span>
                                </div>
                                {(totalDiscount > 0 || totalBXGYDiscount > 0 || promoDiscount > 0) && (
                                    <div className="flex justify-between items-center pt-1">
                                        <span className="text-[11px] font-semibold text-emerald-600">You will save ₹{Math.round(totalDiscount + totalBXGYDiscount + promoDiscount).toLocaleString()} on this order</span>
                                    </div>
                                )}
                            </div>
                            {checkoutBlocked ? (
                                <button type="button" disabled className="mt-6 w-full h-12 bg-slate-300 text-white text-sm font-medium tracking-wide rounded-lg flex items-center justify-center gap-2 cursor-not-allowed">
                                    {checkoutBlockLabel}
                                </button>
                            ) : (
                                <Link
                                    href="/checkout"
                                    className="mt-6 w-full h-12 bg-slate-900 text-white text-sm font-medium tracking-wide rounded-lg flex items-center justify-center gap-2 hover:bg-slate-800 transition-colors"
                                >
                                    Checkout
                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7" />
                                    </svg>
                                </Link>
                            )}
                            <div className="mt-4 flex items-center justify-center gap-2 text-[10px] text-slate-400">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                                </svg>
                                Secure checkout
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )

    if (items.length === 0) {
        return (
            <>
                {/* Desktop empty state */}
                <div className="hidden lg:block min-h-screen bg-white">
                    <div className="max-w-7xl mx-auto px-8 py-24">
                        <div className="max-w-md mx-auto text-center">
                            <div className="w-20 h-20 rounded-full bg-slate-50 border border-slate-100 flex items-center justify-center mx-auto mb-6">
                                <ShoppingBag className="w-10 h-10 text-slate-300" strokeWidth={1} />
                            </div>
                            <h2 className="text-2xl font-light text-slate-900 mb-2">Your cart is empty</h2>
                            <p className="text-sm text-slate-400 mb-8">Looks like you haven&apos;t added anything yet.</p>

                            {!sharedBagDismissed && (loadingSharedBag || sharedBagItems.length > 0) && (
                                <div className="mb-6 rounded-xl border border-pink-200 bg-pink-50/70 p-4 text-left">
                                    <p className="text-xs font-bold uppercase tracking-wider text-[#fc2779]">
                                        {loadingSharedBag ? "Loading Shared Bag..." : `Shared Bag (${sharedBagItems.length} item${sharedBagItems.length === 1 ? "" : "s"} in stock)`}
                                    </p>
                                    {!loadingSharedBag && (
                                        <>
                                            <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                                                {sharedBagItems.map((i) => `${i.name}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`).join(", ")}
                                            </p>
                                            <div className="mt-3 flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={handleAddSharedBag}
                                                    className="rounded-lg bg-[#fc2779] px-4 py-2 text-xs font-bold text-white hover:bg-[#e51f6a] transition-colors"
                                                >
                                                    Add All to My Bag
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setSharedBagDismissed(true)}
                                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"
                                                >
                                                    Dismiss
                                                </button>
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}

                            {latestOrder && (
                                <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-left flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Quick Refill · {latestOrder.code}</p>
                                        <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                                            {latestOrder.previewName}
                                            {latestOrder.itemCount > 1 ? ` + ${latestOrder.itemCount - 1} more` : ""}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleQuickReorderLatest}
                                        disabled={reorderingLast}
                                        className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-pink-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-pink-700 disabled:opacity-50"
                                    >
                                        {reorderingLast ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCw className="w-3.5 h-3.5" />}
                                        Buy Again
                                    </button>
                                </div>
                            )}

                            <div className="flex flex-wrap items-center justify-center gap-3">
                                <Link
                                    href="/shop"
                                    className="inline-flex h-11 px-7 bg-slate-900 text-white text-xs font-semibold uppercase tracking-wider rounded-lg items-center justify-center hover:bg-slate-800 transition-colors"
                                >
                                    Start Shopping
                                </Link>
                                <Link
                                    href="/routine-builder"
                                    className="inline-flex h-11 px-6 border border-pink-200 bg-pink-50 text-[#fc2779] text-xs font-semibold uppercase tracking-wider rounded-lg items-center justify-center gap-1.5 hover:bg-pink-100/70 transition-colors"
                                >
                                    <Sparkles className="w-3.5 h-3.5" />
                                    3-Step Routine
                                </Link>
                            </div>
                        </div>
                        {recentlyViewed.length > 0 && (
                            <div className="mt-20">
                                <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-5">Recently Viewed</h3>
                                <div className="grid grid-cols-5 gap-5">
                                    {recentlyViewed.slice(0, 10).map((item: any) => (
                                        <ProductCard key={item.id} product={item} />
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
                {/* Mobile empty state */}
                <div className="lg:hidden min-h-screen bg-white">
                    <div className="flex flex-col items-center justify-center pt-32 pb-10 px-6">
                        <div className="w-[120px] h-[120px] rounded-full bg-pink-50 flex items-center justify-center mb-8">
                            <ShoppingBag className="w-14 h-14 text-[#fc2779]" strokeWidth={1.2} />
                        </div>
                        <h2 className="text-xl font-bold text-gray-900 text-center">Your cart is feeling lonely!</h2>
                        <p className="text-sm text-gray-400 text-center mt-2 max-w-xs">Discover our bestsellers and fill it up.</p>
                        {!sharedBagDismissed && (loadingSharedBag || sharedBagItems.length > 0) && (
                            <div className="mt-5 w-full max-w-sm rounded-2xl border border-pink-200 bg-pink-50/80 p-4 text-left">
                                <p className="text-xs font-bold uppercase tracking-wider text-[#fc2779]">
                                    {loadingSharedBag ? "Loading Shared Bag..." : `Shared Bag (${sharedBagItems.length} in stock)`}
                                </p>
                                {!loadingSharedBag && (
                                    <>
                                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                                            {sharedBagItems.map((i) => `${i.name}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`).join(", ")}
                                        </p>
                                        <div className="mt-3 flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={handleAddSharedBag}
                                                className="flex-1 rounded-xl bg-[#fc2779] py-2 text-xs font-bold text-white"
                                            >
                                                Add All to Bag
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setSharedBagDismissed(true)}
                                                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"
                                            >
                                                Dismiss
                                            </button>
                                        </div>
                                    </>
                                )}
                            </div>
                        )}
                        {latestOrder && (
                            <div className="mt-5 w-full max-w-sm rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Quick Refill · {latestOrder.code}</p>
                                    <p className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                                        {latestOrder.previewName}
                                        {latestOrder.itemCount > 1 ? ` + ${latestOrder.itemCount - 1} more` : ""}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleQuickReorderLatest}
                                    disabled={reorderingLast}
                                    className="shrink-0 inline-flex items-center gap-1 rounded-full bg-pink-600 px-3.5 py-2 text-[11px] font-bold text-white disabled:opacity-50"
                                >
                                    {reorderingLast ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCw className="w-3 h-3" />}
                                    Buy Again
                                </button>
                            </div>
                        )}
                        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                            <Link
                                href="/shop"
                                className="h-12 px-8 bg-pink-600 text-white text-xs font-black uppercase tracking-widest rounded-full flex items-center justify-center hover:bg-pink-700 transition-colors"
                            >
                                SHOP NOW →
                            </Link>
                            <Link
                                href="/routine-builder"
                                className="h-12 px-6 border border-pink-200 bg-pink-50 text-[#fc2779] text-xs font-bold uppercase tracking-wider rounded-full flex items-center justify-center gap-1.5"
                            >
                                <Sparkles className="w-3.5 h-3.5" />
                                Routine Builder
                            </Link>
                        </div>
                    </div>
                    {recentlyViewed.length > 0 && (
                        <div className="px-5 pb-10">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-base font-bold text-gray-900">Recently Viewed</h3>
                                <button onClick={clearRecentlyViewed} className="text-xs font-semibold text-gray-400 hover:text-gray-600">Clear</button>
                            </div>
                            <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
                                {recentlyViewed.slice(0, 10).map((item: any) => (
                                    <div key={item.id} className="w-40 shrink-0">
                                        <ProductCard product={item} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </>
        )
    }

    return (
        <>
            {offerError && !hasStockProblems && <div className="mx-5 my-3 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600" role="status">
                {offerError}
                {offerError && <button className="ml-3 font-bold text-pink-600" onClick={refreshOffers}>Try again</button>}
            </div>}

            {desktop}

            {/* MOBILE — untouched */}
            <div className="lg:hidden min-h-screen bg-white pb-24">
                <div className="px-5 pt-6 pb-3 flex items-center justify-between gap-2">
                    <h1 className="text-xl font-semibold text-gray-900">
                        Bag Items ({totalQty})
                    </h1>
                    <div className="flex items-center gap-1.5">
                        {paidCartItems.length > 0 && (
                            <>
                                <button
                                    type="button"
                                    onClick={handleShareBag}
                                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                                >
                                    {copiedBagLink ? <Check className="w-3 h-3 text-emerald-600" /> : <Share2 className="w-3 h-3" />}
                                    {copiedBagLink ? "Copied" : "Share"}
                                </button>
                                {whatsappShareHref && (
                                    <a
                                        href={whatsappShareHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label="Send bag on WhatsApp"
                                        className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700"
                                    >
                                        <MessageCircle className="w-3 h-3" />
                                        WhatsApp
                                    </a>
                                )}
                            </>
                        )}
                        {freeShippingRemaining > 0 && !whatsappShareHref && (
                            <span className="text-[11px] font-semibold text-pink-600 bg-pink-50 px-2.5 py-1 rounded-full">
                                Free store pickup at checkout
                            </span>
                        )}
                    </div>
                </div>
                <div className="px-5 mb-3 space-y-2">
                    {!sharedBagDismissed && (loadingSharedBag || sharedBagItems.length > 0) && (
                        <div className="rounded-xl border border-pink-200 bg-pink-50/70 p-3.5">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#fc2779]">
                                {loadingSharedBag ? "Loading Shared Bag..." : `Shared Bag (${sharedBagItems.length} in stock)`}
                            </p>
                            {!loadingSharedBag && (
                                <>
                                    <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                                        {sharedBagItems.map((i) => `${i.name}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`).join(", ")}
                                    </p>
                                    <div className="mt-2.5 flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={handleAddSharedBag}
                                            className="flex-1 rounded-lg bg-[#fc2779] py-1.5 text-xs font-bold text-white"
                                        >
                                            Add All to Bag
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setSharedBagDismissed(true)}
                                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
                                        >
                                            Dismiss
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>
                {/* Gift progress banners - mobile */}
                {(giftProgress || []).filter((gp: any) => !gp.qualifies && gp.neededAmount > 0 && gp.qualifyingVariantIds.length > 0).length > 0 && (
                    <div className="px-5 mb-3 space-y-2">
                        {(giftProgress || []).filter((gp: any) => !gp.qualifies && gp.neededAmount > 0 && gp.qualifyingVariantIds.length > 0).map((gp: any) => {
                            const totalForProgress = gp.currentSubtotal + gp.neededAmount
                            const progressPct = totalForProgress > 0 ? Math.min(100, (gp.currentSubtotal / totalForProgress) * 100) : 0
                            return (
                                <div key={gp.ruleId} className="bg-white border border-amber-200 rounded-xl overflow-hidden shadow-sm">
                                    <div className="flex items-center gap-3 p-3">
                                        {gp.giftProductImage ? (
                                            <Image src={gp.giftProductImage} alt={gp.giftProductName} width={48} height={48} className="w-12 h-12 rounded-lg object-cover border border-slate-100 shrink-0" />
                                        ) : (
                                            <div className="w-12 h-12 rounded-lg bg-amber-100 flex items-center justify-center shrink-0">
                                                <ShoppingBag className="w-5 h-5 text-amber-500" />
                                            </div>
                                        )}
                                        <div className="flex-1 min-w-0">
                                            <p className="text-xs font-semibold text-slate-900 leading-tight">
                                                Free: {gp.giftProductName}
                                            </p>
                                            <p className="text-[11px] text-amber-700 mt-0.5">
                                                Add <strong>₹{gp.neededAmount.toLocaleString()}</strong>{gp.triggerType !== 'cart_total' ? <> from <strong>{gp.qualifyingLabel}</strong></> : null} more
                                            </p>
                                            <div className="mt-1.5 h-1 bg-amber-100 rounded-full overflow-hidden">
                                                <div className="h-full bg-amber-500 rounded-full transition-all" style={{ width: `${progressPct}%` }} />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}
                {(welcomeBanner || bestPromoBanner || appliedPromo || allPromos.length > 0) && (
                    <div className="px-5 mb-3 space-y-2">
                        {welcomeBanner}
                        {bestPromoBanner}
                        {appliedPromo ? (
                            <div className="rounded-xl border border-pink-200 bg-pink-50/70 px-3.5 py-2.5 flex items-center justify-between gap-2">
                                <div>
                                    <p className="text-xs font-bold text-gray-900">{appliedPromo.code} applied</p>
                                    <p className="text-[11px] font-semibold text-pink-600">Saving ₹{Math.round(promoDiscount).toLocaleString("en-IN")}</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => { setAppliedPromo?.(null); setCouponNotice(null) }}
                                    className="text-xs font-semibold text-gray-500 hover:text-gray-800"
                                >
                                    Remove
                                </button>
                            </div>
                        ) : allPromos.length > 0 ? (
                            <button
                                type="button"
                                onClick={() => { setCouponNotice(null); setShowCouponDrawer(true) }}
                                className="w-full rounded-xl border border-pink-200/80 bg-white px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-gray-900 hover:bg-pink-50/40"
                            >
                                <span className="inline-flex items-center gap-2">
                                    <Tag className="w-3.5 h-3.5 text-[#fc2779]" />
                                    Apply Coupons ({allPromos.length} available)
                                </span>
                                <span className="text-[#fc2779]">View</span>
                            </button>
                        ) : null}
                        {couponNotice && (
                            <p
                                role="status"
                                className={`text-xs font-medium px-1 ${couponNotice.type === "error" ? "text-rose-600" : "text-emerald-700"}`}
                            >
                                {couponNotice.text}
                            </p>
                        )}
                    </div>
                )}
                <CartOfferCards onShop={setOfferRuleId} className="px-5 mb-3" />
                {cartNotice && (
                    <div
                        role="status"
                        className={`mx-5 mb-3 rounded-xl border px-3.5 py-2 text-xs font-semibold flex items-center justify-between gap-2 ${
                            cartNotice.type === "error"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : cartNotice.type === "success"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                    >
                        <span>{cartNotice.text}</span>
                        <button type="button" onClick={() => setCartNotice(null)} aria-label="Dismiss notice" className="text-current opacity-60 hover:opacity-100">×</button>
                    </div>
                )}
                <div className="px-5 pb-4 space-y-3">
                    <AnimatePresence initial={false}>
                    {items.map((item: any) => {
                        const lineTotal = lineSubtotal(item)
                        const unitMrp = (item.originalPrice || item.price)
                        const hasDiscount = unitMrp * item.quantity > lineTotal
                        const saving = hasDiscount ? roundMoney(unitMrp * item.quantity - lineTotal) : 0
                        const dm = discountMap[item.variantId]
                        const bxgyLine = (dm?.amount || 0) > 0
                        const freeQty = dm?.freeQty || 0
                        const coversFullUnits = bxgyLine && freeQty > 0 && (dm?.amount || 0) >= item.price * freeQty
                        const payableLine = roundMoney(lineTotal - (dm?.amount || 0))

                        return (
                            <motion.div
                                key={item.variantId}
                                layout={!reduceMotion}
                                exit={reduceMotion ? undefined : { opacity: 0, height: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0, borderWidth: 0, scale: 0.97 }}
                                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                                className="border border-gray-200 rounded-xl p-3 overflow-hidden"
                            >
                                <div className="flex gap-3">
                                    <Link href={`/products/${item.productId || item.id}`} className="w-20 h-[100px] bg-gray-50 rounded-lg overflow-hidden shrink-0 block">
                                        <Image
                                            src={item.image || "/placeholder.png"}
                                            alt={item.name}
                                            width={80}
                                            height={100}
                                            className="w-full h-full object-cover"
                                        />
                                    </Link>
                                    <div className="flex-1 flex flex-col justify-between">
                                        <div>
                                            <div className="flex justify-between gap-2">
                                                <div className="flex-1">
                                                    <Link href={`/products/${item.productId || item.id}`} className="text-sm font-bold text-gray-900 leading-tight line-clamp-2 hover:underline">{item.name}</Link>
                                                    {item.variantTitle && (
                                                        <p className="text-[11px] font-medium text-gray-400 mt-0.5">Shade: {item.variantTitle}</p>
                                                    )}
                                                    {item.priceBreakdown?.some((g: { price: number }) => g.price !== item.price) && (
                                                        <p className="text-[10px] text-slate-500 mt-1">Offer units use original prices · {linePriceLabel(item)}</p>
                                                    )}
                                                    {cartStockIssue(item) && (
                                                        <span className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-red-50 text-red-600 border border-red-100">
                                                            {cartStockIssue(item)}
                                                        </span>
                                                    )}
                                                </div>
                                                <button
                                                    type="button"
                                                    aria-label={`Remove ${item.name}`}
                                                    onClick={() => requestRemoveItem(item)}
                                                    className={`w-5 h-5 flex items-center justify-center shrink-0 ${item.is_gift || item.is_bxgy_free ? 'cursor-default' : ''}`}
                                                >
                                                    {item.is_gift || item.is_bxgy_free ? (
                                                        <span className="text-[10px] font-bold text-purple-600 uppercase tracking-wider">FREE</span>
                                                    ) : (
                                                        <X className="w-4 h-4 text-gray-400" />
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-3 mt-2">
                                            {item.is_gift || item.is_bxgy_free ? (
                                                <span className="text-xs font-semibold text-purple-600 bg-purple-50 px-3 py-1 rounded-full">Qty: 1</span>
                                            ) : (
                                                <>
                                                    <button
                                                        onClick={() => {
                                                            if (item.quantity <= 1) {
                                                                requestRemoveItem(item)
                                                            } else {
                                                                handleUpdateQuantity(item.variantId, item.quantity - 1)
                                                            }
                                                        }}
                                                        className="w-[26px] h-[26px] rounded-full bg-gray-100 flex items-center justify-center border border-gray-200/50"
                                                    >
                                                        <Minus className="w-3 h-3 text-gray-600" />
                                                    </button>
                                                    <span className="text-sm font-extrabold text-gray-900 min-w-[20px] text-center">{item.quantity}</span>
                                                    <button
                                                        onClick={() => handleUpdateQuantity(item.variantId, item.quantity + 1)}
                                                        className="w-[26px] h-[26px] rounded-full bg-gray-100 flex items-center justify-center border border-gray-200/50"
                                                    >
                                                        <Plus className="w-3 h-3 text-gray-600" />
                                                    </button>
                                                </>
                                            )}
                                            {coversFullUnits && item.quantity - freeQty > 0 && (
                                                <span className="text-[10px] font-semibold text-pink-600">{item.quantity - freeQty} paid + {freeQty} free</span>
                                            )}
                                            {!(item.is_gift || item.is_bxgy_free) && (
                                                <button
                                                    type="button"
                                                    disabled={movingToWishlist}
                                                    onClick={() => { void moveTargetToWishlist(item) }}
                                                    aria-label={`Save ${item.name} for later`}
                                                    title="Save for later"
                                                    className="ml-auto h-7 w-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#fc2779] hover:bg-pink-50 transition-colors disabled:opacity-50"
                                                >
                                                    <Heart className="w-3.5 h-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <div className="border-t border-gray-100 mt-2.5 pt-2 flex items-center justify-between">
                                    <span className="text-xs font-medium text-gray-400">
                                        {item.is_gift || item.is_bxgy_free ? 'Free Gift' : 'You pay'}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                        {item.is_gift || item.is_bxgy_free ? (
                                            <span className="text-xs font-bold text-purple-600 bg-purple-50 px-2 py-0.5 rounded">FREE</span>
                                        ) : discountMap[item.variantId]?.amount > 0 ? (
                                            <>
                                                <span className="text-[10px] font-bold text-pink-600 bg-pink-50 px-1.5 py-0.5 rounded">{coversFullUnits ? `${freeQty} FREE` : `SAVE ₹${Math.round(dm?.amount || 0)}`}</span>
                                                <span className="text-xs font-medium text-gray-400 line-through">₹{roundMoney(lineTotal)}</span>
                                                <span className="text-xs font-bold text-pink-600">₹{payableLine}</span>
                                            </>
                                        ) : (
                                            <>
                                                <span className="text-sm font-bold text-gray-900">₹{roundMoney(lineTotal)}</span>
                                                {hasDiscount && (
                                                    <>
                                                        <span className="text-xs font-medium text-gray-400 line-through">₹{Math.round(unitMrp * item.quantity)}</span>
                                                        <span className="text-xs font-bold text-green-500">{saving} off</span>
                                                    </>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>
                            </motion.div>
                        )
                    })}
                    </AnimatePresence>
                </div>
                {renderTopUpShelf(true)}
                {recommendations.length > 0 && (
                    <div className="px-5 mb-4">
                        <h3 className="text-sm font-extrabold tracking-wider text-gray-900 mb-3">YOU MIGHT ALSO LIKE</h3>
                        <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-2">
                            {recommendations.map((rec: any) => (
                                <div key={rec.id} className="w-44 shrink-0">
                                    <ProductCard product={rec} />
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                {totalSaving > 0 && (
                    <div className="fixed bottom-[73px] left-0 right-0 bg-green-50 border-t border-gray-100 py-2 flex items-center justify-center z-30">
                        <p className="text-xs font-bold text-gray-800">
                            You&apos;re saving <span className="text-green-500">₹{totalSaving.toLocaleString()}</span>
                        </p>
                    </div>
                )}
                <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 px-5 py-3 z-30">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black tracking-wider text-gray-400">GRAND TOTAL</p>
                            <p className="text-[22px] font-black text-gray-900">₹{Math.max(0, roundMoney(subtotal - totalBXGYDiscount - promoDiscount)).toLocaleString()}</p>
                        </div>
                        {checkoutBlocked ? (
                            <button type="button" disabled className="h-[42px] bg-gray-300 text-white text-[11px] font-black uppercase tracking-wider rounded-lg flex items-center justify-center gap-1.5 px-6 cursor-not-allowed">
                                {checkoutBlockLabel}
                            </button>
                        ) : (
                            <Link
                                href="/checkout"
                                className="h-[42px] bg-pink-600 text-white text-[11px] font-black tracking-wider rounded-lg flex items-center justify-center gap-1.5 px-6 hover:bg-pink-700 transition-colors"
                            >
                                PROCEED TO CHECKOUT
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7" />
                                </svg>
                            </Link>
                        )}
                    </div>
                </div>
            </div>
            {offerRuleId && <OfferProductsPanel ruleId={offerRuleId} onClose={() => setOfferRuleId(null)} />}
            <Dialog open={!!itemToRemove} onOpenChange={(open) => { if (!open && !movingToWishlist) setItemToRemove(null) }}>
                <DialogContent
                    showCloseButton={false}
                    className="top-auto bottom-[calc(0.75rem+env(safe-area-inset-bottom))] translate-y-0 sm:top-[50%] sm:bottom-auto sm:translate-y-[-50%] w-[calc(100%-1.5rem)] max-w-[390px] border-0 bg-transparent p-0 shadow-none overflow-visible gap-0 data-[state=open]:animate-none data-[state=closed]:animate-none"
                >
                    {itemToRemove && (
                        <motion.div
                            key={itemToRemove.variantId}
                            initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 28 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 30, mass: 0.8 }}
                            className="rounded-3xl border border-pink-100/80 bg-white shadow-2xl overflow-hidden"
                        >
                            <div className="relative bg-gradient-to-b from-pink-50/80 via-pink-50/30 to-white px-5 pt-5 pb-4">
                                <button
                                    type="button"
                                    disabled={movingToWishlist}
                                    onClick={() => setItemToRemove(null)}
                                    aria-label="Close remove confirmation"
                                    className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/90 border border-slate-200/80 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-white transition-colors disabled:opacity-50"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                                <div className="flex items-center gap-3 pr-8">
                                    <motion.div
                                        initial={reduceMotion ? false : { scale: 0.7, rotate: -14, opacity: 0 }}
                                        animate={{ scale: 1, rotate: reduceMotion ? 0 : [0, -8, 6, -3, 0], opacity: 1 }}
                                        transition={reduceMotion ? { duration: 0 } : { duration: 0.45, delay: 0.06, ease: "easeOut" }}
                                        className="w-10 h-10 rounded-2xl bg-[#fc2779]/10 border border-[#fc2779]/20 flex items-center justify-center shrink-0"
                                    >
                                        <Trash2 className="w-4 h-4 text-[#fc2779]" />
                                    </motion.div>
                                    <DialogHeader className="text-left gap-0.5">
                                        <DialogTitle className="text-base font-bold text-slate-900 tracking-tight">
                                            Remove from bag?
                                        </DialogTitle>
                                        <DialogDescription className="text-xs text-slate-500">
                                            This item will be removed from your shopping bag.
                                        </DialogDescription>
                                    </DialogHeader>
                                </div>
                            </div>

                            <div className="px-5 pb-5">
                                <motion.div
                                    initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={reduceMotion ? { duration: 0 } : { duration: 0.24, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
                                    className="flex items-center gap-3.5 rounded-2xl border border-slate-100 bg-slate-50/70 p-3"
                                >
                                    <div className="w-14 h-16 rounded-xl bg-white border border-slate-100 overflow-hidden shrink-0">
                                        <Image
                                            src={itemToRemove.image || "/placeholder.png"}
                                            alt={itemToRemove.name}
                                            width={56}
                                            height={64}
                                            className="w-full h-full object-cover"
                                        />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        {itemToRemove.brand && (
                                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                                                {itemToRemove.brand}
                                            </p>
                                        )}
                                        <p className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                                            {itemToRemove.name}
                                        </p>
                                        <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                                            <span className="text-slate-500 truncate">
                                                {[
                                                    itemToRemove.variantTitle ? `Shade: ${itemToRemove.variantTitle}` : null,
                                                    !itemToRemove.variantTitle || itemToRemove.quantity > 1 ? `Qty: ${itemToRemove.quantity}` : null,
                                                ].filter(Boolean).join(' · ')}
                                            </span>
                                            <span className="font-bold text-slate-900 shrink-0">
                                                ₹{roundMoney(lineSubtotal(itemToRemove)).toLocaleString()}
                                            </span>
                                        </div>
                                    </div>
                                </motion.div>

                                <div className="mt-4 grid grid-cols-2 gap-2.5">
                                    <motion.button
                                        type="button"
                                        disabled={movingToWishlist}
                                        whileTap={reduceMotion || movingToWishlist ? undefined : { scale: 0.97 }}
                                        onClick={() => { void moveItemToWishlist() }}
                                        className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs sm:text-sm font-semibold text-slate-700 hover:border-[#fc2779]/40 hover:bg-pink-50/40 hover:text-[#fc2779] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                                    >
                                        {movingToWishlist ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                        ) : (
                                            <Heart className="w-3.5 h-3.5 shrink-0" />
                                        )}
                                        {movingToWishlist ? "Moving..." : "Move to Wishlist"}
                                    </motion.button>
                                    <motion.button
                                        type="button"
                                        disabled={movingToWishlist}
                                        whileTap={reduceMotion || movingToWishlist ? undefined : { scale: 0.97 }}
                                        onClick={confirmRemoveItem}
                                        className="h-11 rounded-xl bg-[#fc2779] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#e01e68] shadow-sm shadow-[#fc2779]/25 transition-colors disabled:opacity-60"
                                    >
                                        Remove
                                    </motion.button>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </DialogContent>
            </Dialog>

            <Dialog open={showCouponDrawer} onOpenChange={setShowCouponDrawer}>
                <DialogContent className="max-w-md rounded-2xl p-5">
                    <DialogHeader>
                        <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <Tag className="w-4 h-4 text-[#fc2779]" /> Available Coupons
                        </DialogTitle>
                        <DialogDescription className="text-xs text-slate-500">
                            {hasAutomaticOffer
                                ? "Automatic offers are active on your bag and cannot be stacked with coupons."
                                : "Tap Apply on any unlocked coupon for instant savings."}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 max-h-[60dvh] overflow-y-auto pr-1">
                        {couponNotice && (
                            <p
                                role="status"
                                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                                    couponNotice.type === "error"
                                        ? "bg-rose-50 text-rose-700 border-rose-200"
                                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}
                            >
                                {couponNotice.text}
                            </p>
                        )}
                        {allPromos.map((promo: any) => {
                            const appLocked = isAppOnlyWelcomePromo(promo) && !isNativeApp
                            let isEligible = false
                            let reason = "Unavailable"
                            if (appLocked) {
                                reason = APP_ONLY_COUPON_MESSAGE
                            } else {
                                try {
                                    const res = checkPromoEligibility(promo, items)
                                    isEligible = res.isEligible
                                    reason = res.reasons?.[0] || "Check minimum order value"
                                } catch {
                                    // default ineligible
                                }
                            }
                            const unlocked = isEligible && !appLocked && !hasAutomaticOffer
                            return (
                                <div
                                    key={promo.id}
                                    className={`rounded-xl border p-3.5 space-y-2 ${
                                        unlocked ? "border-pink-200 bg-pink-50/40" : "border-slate-200 bg-slate-50/60"
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono text-xs font-black tracking-wider px-2 py-0.5 rounded bg-white border border-dashed border-slate-300 text-slate-900">
                                            {promo.code}
                                        </span>
                                        <button
                                            type="button"
                                            disabled={!unlocked || applyingCoupon}
                                            onClick={() => { void applyCartCoupon(promo.code) }}
                                            className={`h-7 px-3 rounded-lg text-[11px] font-bold transition-colors ${
                                                unlocked
                                                    ? "bg-[#fc2779] text-white hover:bg-[#e0226b]"
                                                    : "bg-slate-200 text-slate-500 cursor-not-allowed"
                                            }`}
                                        >
                                            {unlocked ? "Apply" : "Locked"}
                                        </button>
                                    </div>
                                    <p className="text-xs font-semibold text-slate-900">
                                        {promo.discount_type === "percentage"
                                            ? `Save ${promo.discount_value}%${promo.max_discount_amount ? ` up to ₹${promo.max_discount_amount}` : ""}`
                                            : `Flat ₹${promo.discount_value} off`}
                                    </p>
                                    {promo.description && (
                                        <p className="whitespace-pre-line break-words text-[11px] text-slate-600">
                                            {promo.description}
                                        </p>
                                    )}
                                    {!unlocked && (
                                        <p className="whitespace-pre-line break-words text-[11px] text-slate-500">
                                            {hasAutomaticOffer ? "Not combinable with the current offer" : reason}
                                        </p>
                                    )}
                                </div>
                            )
                        })}
                        {allPromos.length === 0 && (
                            <p className="text-xs text-slate-500 text-center py-6">No active coupons right now.</p>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        </>
    )
}
