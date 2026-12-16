"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Gift, Heart, Minus, Plus, ShoppingBag, Sparkles, Trash2, Truck } from "lucide-react"
import { toast } from "sonner"
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet"
import { useCart, type CartItem } from "@/components/store/use-cart"
import { createClient } from "@/utils/supabase/client"
import { FREE_SHIPPING_THRESHOLD } from "@/lib/cart-constants"
import { lineSubtotal } from "@/lib/line-pricing"
import { cartStockIssue } from "@/lib/cart-stock"
import { toggleGuestWishlist } from "@/lib/guest-wishlist"
import { invalidateWishlistBatchCache } from "@/lib/product-card-batch"
import { hapticLight } from "@/lib/haptics"
import { DispatchCutoffNotice } from "@/components/store/dispatch-cutoff-notice"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function QuickBagDrawer() {
    const pathname = usePathname() || ""
    const router = useRouter()
    const drawerOpen = useCart((s) => s.drawerOpen)
    const closeDrawer = useCart((s) => s.closeDrawer)
    const swipeStartRef = useRef<{ x: number; y: number; atTop: boolean } | null>(null)
    const scrollBodyRef = useRef<HTMLDivElement | null>(null)
    const items = useCart((s) => s.items)
    const addItem = useCart((s) => s.addItem)
    const updateQuantity = useCart((s) => s.updateQuantity)
    const removeItem = useCart((s) => s.removeItem)
    const getSubtotal = useCart((s) => s.getSubtotal)
    const getDiscountAmount = useCart((s) => s.getDiscountAmount)
    const getBXGYTotalDiscount = useCart((s) => s.getBXGYTotalDiscount)
    const giftProgress = useCart((s) => s.giftProgress)
    const bxgyProgress = useCart((s) => s.bxgyProgress)
    const [savingId, setSavingId] = useState<string | null>(null)
    const [upsellCatalog, setUpsellCatalog] = useState<Array<{
        id: string
        name: string
        brand?: string | null
        category_id?: string | null
        product_categories?: Array<{ category_id: string }> | null
        thumbnail_url?: string | null
        effectivePrice?: number
        product_variants?: Array<{ id: string; title?: string | null; price: number; stock?: number | null; image_url?: string | null }>
    }>>([])

    useEffect(() => {
        closeDrawer()
    }, [pathname, closeDrawer])

    useEffect(() => {
        if (drawerOpen) {
            router?.prefetch?.("/checkout")
        }
    }, [drawerOpen, router])

    const paidItems = useMemo(
        () => items.filter((item) => !item.is_gift && !item.is_bxgy_free),
        [items]
    )
    const giftItems = useMemo(
        () => items.filter((item) => item.is_gift || item.is_bxgy_free),
        [items]
    )

    const totalCount = useMemo(
        () => items.reduce((sum, item) => sum + (item.quantity || 1), 0),
        [items]
    )

    const subtotal = getSubtotal()
    const couponDiscount = getDiscountAmount()
    const bxgyDiscount = getBXGYTotalDiscount()
    const totalSavings = couponDiscount + bxgyDiscount
    const estimatedTotal = Math.max(0, subtotal - totalSavings)

    const remainingForFreeShipping = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal)
    const freeShippingUnlocked = subtotal >= FREE_SHIPPING_THRESHOLD && subtotal > 0
    const freeShippingProgress = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100))

    useEffect(() => {
        if (!drawerOpen || remainingForFreeShipping <= 0 || paidItems.length === 0 || upsellCatalog.length > 0) return
        if (typeof fetch !== "function") return
        let cancelled = false
        fetch("/api/products/search?mode=browse&stock=in&sort=price_asc&limit=30")
            .then((res) => (res && res.ok ? res.json() : null))
            .then((data) => {
                if (cancelled || !Array.isArray(data?.products)) return
                setUpsellCatalog(data.products.slice(0, 30))
            })
            .catch(() => {})
        return () => {
            cancelled = true
        }
    }, [drawerOpen, remainingForFreeShipping, paidItems.length, upsellCatalog.length])

    const upsellSuggestions = useMemo(() => {
        if (freeShippingUnlocked || paidItems.length === 0 || upsellCatalog.length === 0) return []
        const inBagIds = new Set(items.map((i) => i.productId))
        const candidates = upsellCatalog
            .filter((p) => p?.id && !inBagIds.has(p.id))
            .map((p) => {
                const v = (p.product_variants || []).find((pv) => Number(pv.stock ?? 0) > 0)
                if (!v) return null
                const price = Number(p.effectivePrice ?? v.price ?? 0)
                if (price <= 0) return null
                return { product: p, variant: v, price }
            })
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null)

        const underOrNearGap = candidates.filter((c) => c.price <= remainingForFreeShipping + 400)
        const pool = underOrNearGap.length > 0 ? underOrNearGap : candidates
        return [...pool]
            .sort((a, b) => Math.abs(a.price - remainingForFreeShipping) - Math.abs(b.price - remainingForFreeShipping))
            .slice(0, 3)
    }, [freeShippingUnlocked, paidItems.length, upsellCatalog, items, remainingForFreeShipping])

    const visibleGiftProgress = useMemo(
        () =>
            (giftProgress || []).filter(
                (gp) =>
                    gp &&
                    (gp.qualifies ||
                        ((gp.neededAmount > 0 || gp.neededQty > 0) &&
                            (gp.currentSubtotal > 0 || gp.currentQty > 0 || (gp.qualifyingVariantIds?.length ?? 0) > 0)))
            ),
        [giftProgress]
    )

    const visibleBxgyProgress = useMemo(
        () => (bxgyProgress || []).filter((bp) => bp && (bp.qualifies || bp.currentQty > 0)),
        [bxgyProgress]
    )

    const hasStockIssues = paidItems.some((item) => Boolean(cartStockIssue(item)))

    const handleQuantityChange = (item: CartItem, nextQty: number) => {
        hapticLight()
        if (nextQty <= 0) {
            removeItem(item.variantId)
            return
        }
        if (typeof item.stock === "number" && nextQty > item.stock) {
            toast.error("Uh Oh ! Thats all we have in stock.")
            return
        }
        updateQuantity(item.variantId, nextQty)
    }

    const handleSaveForLater = async (item: CartItem) => {
        if (item.is_gift || item.is_bxgy_free || savingId) return
        hapticLight()
        const productId = item.productId || item.id
        const validVariantId =
            item.variantId && item.variantId !== productId && UUID_REGEX.test(item.variantId)
                ? item.variantId
                : null

        setSavingId(item.variantId)
        try {
            const supabase = createClient()
            const { data: { user } } = await supabase.auth.getUser()

            if (!user) {
                const saved = toggleGuestWishlist(productId, validVariantId)
                if (!saved) {
                    // Item was already in guest wishlist; re-toggle so it stays saved
                    toggleGuestWishlist(productId, validVariantId)
                }
                window.dispatchEvent(new CustomEvent("wishlist-updated"))
                removeItem(item.variantId)
                toast.success("Saved to your wishlist")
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
                const payload = validVariantId
                    ? { user_id: user.id, product_id: productId, variant_id: validVariantId }
                    : { user_id: user.id, product_id: productId }
                let { error: insertError } = await supabase.from("wishlist").insert(payload)
                if (insertError && validVariantId && /variant_id/i.test(insertError.message || "")) {
                    const fallback = await supabase
                        .from("wishlist")
                        .insert({ user_id: user.id, product_id: productId })
                    insertError = fallback.error
                }
                if (insertError) throw insertError
            } else if (validVariantId) {
                await supabase
                    .from("wishlist")
                    .update({ variant_id: validVariantId })
                    .eq("id", existing.id)
            }

            invalidateWishlistBatchCache()
            window.dispatchEvent(new CustomEvent("wishlist-updated"))
            removeItem(item.variantId)
            toast.success(existing ? "Saved in wishlist & removed from bag" : "Moved to wishlist")
        } catch {
            toast.error("Could not save item right now")
        } finally {
            setSavingId(null)
        }
    }

    return (
        <Sheet open={drawerOpen} onOpenChange={(open) => { if (!open) closeDrawer() }}>
            <SheetContent
                side="right"
                className="w-[92vw] sm:max-w-md p-0 flex flex-col bg-white border-l border-slate-200 z-[500]"
                onTouchStart={(e) => {
                    const touch = e.touches[0]
                    if (!touch) return
                    swipeStartRef.current = {
                        x: touch.clientX,
                        y: touch.clientY,
                        atTop: (scrollBodyRef.current?.scrollTop ?? 0) <= 0,
                    }
                }}
                onTouchEnd={(e) => {
                    const start = swipeStartRef.current
                    swipeStartRef.current = null
                    const touch = e.changedTouches[0]
                    if (!start || !touch) return
                    const dx = touch.clientX - start.x
                    const dy = touch.clientY - start.y
                    if ((dx > 72 && Math.abs(dy) < 48) || (start.atTop && dy > 90 && Math.abs(dx) < 55)) {
                        hapticLight()
                        closeDrawer()
                    }
                }}
            >
                <SheetHeader className="px-5 py-4 border-b border-slate-100 text-left space-y-0.5 shrink-0">
                    <SheetTitle className="text-base font-black tracking-tight text-slate-900 flex items-center gap-2">
                        <ShoppingBag className="w-4 h-4 text-[#fc2779]" />
                        Your Bag ({totalCount})
                    </SheetTitle>
                    <SheetDescription className="text-xs text-slate-500">
                        Review items, save favorites for later, or check out cleanly.
                    </SheetDescription>
                </SheetHeader>

                {paidItems.length > 0 && (
                    <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 shrink-0">
                        <div className="flex items-center gap-2 text-xs font-medium text-slate-700 mb-2">
                            <Truck className={`w-3.5 h-3.5 shrink-0 ${freeShippingUnlocked ? "text-emerald-600" : "text-slate-500"}`} />
                            {freeShippingUnlocked ? (
                                <span className="text-emerald-700 font-semibold">You&apos;ve unlocked FREE delivery!</span>
                            ) : (
                                <span>
                                    Add <span className="font-bold text-slate-900">₹{Math.ceil(remainingForFreeShipping).toLocaleString("en-IN")}</span> more for free delivery
                                </span>
                            )}
                        </div>
                        <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                            <div
                                className={`h-full transition-all duration-300 ${freeShippingUnlocked ? "bg-emerald-500" : "bg-[#fc2779]"}`}
                                style={{ width: `${freeShippingProgress}%` }}
                            />
                        </div>
                        <DispatchCutoffNotice variant="pickup" className="mt-2.5" />
                    </div>
                )}

                <div ref={scrollBodyRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
                    {items.length === 0 ? (
                        <div className="py-16 text-center space-y-3">
                            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                                <ShoppingBag className="w-5 h-5" />
                            </div>
                            <p className="text-sm font-semibold text-slate-900">Your bag is empty</p>
                            <p className="text-xs text-slate-500 max-w-[240px] mx-auto">
                                Explore skincare, shades, and new arrivals to fill your bag.
                            </p>
                            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                                <Link
                                    href="/shop"
                                    onClick={closeDrawer}
                                    className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
                                >
                                    Shop Catalog
                                </Link>
                                <Link
                                    href="/routine-builder"
                                    onClick={closeDrawer}
                                    className="inline-flex items-center justify-center rounded-xl border border-pink-200 bg-pink-50 px-4 py-2 text-xs font-semibold text-[#fc2779] hover:bg-pink-100/70 transition-colors"
                                >
                                    3-Step Routine
                                </Link>
                            </div>
                        </div>
                    ) : (
                        <>
                            {(visibleGiftProgress.length > 0 || visibleBxgyProgress.length > 0) && (
                                <div data-offer-progress className="space-y-2">
                                    {visibleGiftProgress.map((gp) => {
                                        const isAmountBased = gp.neededAmount > 0 || gp.triggerType === "min_spend" || gp.triggerType === "amount"
                                        const targetTotal = isAmountBased
                                            ? gp.currentSubtotal + gp.neededAmount
                                            : gp.currentQty + gp.neededQty
                                        const currentVal = isAmountBased ? gp.currentSubtotal : gp.currentQty
                                        const pct = gp.qualifies
                                            ? 100
                                            : targetTotal > 0
                                                ? Math.min(100, Math.max(6, Math.round((currentVal / targetTotal) * 100)))
                                                : 0

                                        return (
                                            <div
                                                key={`gift-${gp.ruleId}`}
                                                className={`rounded-xl border px-3 py-2.5 ${gp.qualifies
                                                    ? "border-emerald-200 bg-emerald-50/70"
                                                    : "border-pink-100 bg-pink-50/50"
                                                    }`}
                                            >
                                                <div className="flex items-start gap-2 text-xs font-medium text-slate-700 mb-1.5">
                                                    <Gift className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${gp.qualifies ? "text-emerald-600" : "text-[#fc2779]"}`} />
                                                    {gp.qualifies ? (
                                                        <span className="text-emerald-800 font-semibold leading-snug">
                                                            Unlocked Free Gift: {gp.giftProductName || gp.ruleName}
                                                        </span>
                                                    ) : gp.neededAmount > 0 ? (
                                                        <span className="leading-snug">
                                                            Add <span className="font-bold text-slate-900">₹{Math.ceil(gp.neededAmount).toLocaleString("en-IN")}</span> more for your Free Gift
                                                            {gp.giftProductName ? ` (${gp.giftProductName})` : ""}
                                                        </span>
                                                    ) : (
                                                        <span className="leading-snug">
                                                            Add <span className="font-bold text-slate-900">{gp.neededQty}</span> more item{gp.neededQty === 1 ? "" : "s"} for your Free Gift
                                                            {gp.giftProductName ? ` (${gp.giftProductName})` : ""}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="h-1.5 w-full bg-white/90 rounded-full overflow-hidden border border-black/5">
                                                    <div
                                                        className={`h-full transition-all duration-300 ${gp.qualifies ? "bg-emerald-500" : "bg-[#fc2779]"}`}
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                            </div>
                                        )
                                    })}

                                    {visibleBxgyProgress.map((bp) => {
                                        const totalRequired = Math.max(1, bp.currentQty + Math.max(0, bp.neededQty))
                                        const pct = bp.qualifies
                                            ? 100
                                            : Math.min(100, Math.max(8, Math.round((bp.currentQty / totalRequired) * 100)))
                                        const freeCount = bp.freeQtyApplied ?? 0

                                        return (
                                            <div
                                                key={`bxgy-${bp.ruleId}`}
                                                className={`rounded-xl border px-3 py-2.5 ${bp.qualifies
                                                    ? "border-emerald-200 bg-emerald-50/70"
                                                    : "border-amber-200/80 bg-amber-50/60"
                                                    }`}
                                            >
                                                <div className="flex items-start justify-between gap-2 text-xs font-medium text-slate-700 mb-1.5">
                                                    <div className="flex items-start gap-2 min-w-0">
                                                        <Sparkles className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${bp.qualifies ? "text-emerald-600" : "text-amber-600"}`} />
                                                        {bp.qualifies ? (
                                                            <span className="text-emerald-800 font-semibold leading-snug">
                                                                {bp.ruleName}: {freeCount > 0 ? `${freeCount} free applied` : "Offer unlocked!"}
                                                            </span>
                                                        ) : (
                                                            <span className="leading-snug">
                                                                Add <span className="font-bold text-slate-900">{bp.neededQty}</span> more to unlock <span className="font-semibold text-slate-900">{bp.ruleName}</span>
                                                            </span>
                                                        )}
                                                    </div>
                                                    {!bp.qualifies && (
                                                        <span className="text-[11px] font-bold text-amber-800 shrink-0 tabular-nums">
                                                            {bp.currentQty}/{totalRequired}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="h-1.5 w-full bg-white/90 rounded-full overflow-hidden border border-black/5">
                                                    <div
                                                        className={`h-full transition-all duration-300 ${bp.qualifies ? "bg-emerald-500" : "bg-amber-500"}`}
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
                            {paidItems.map((item) => {
                                const issue = cartStockIssue(item)
                                const itemTotal = lineSubtotal(item)
                                const itemHref = `/products/${item.productId}${item.variantId && item.variantId !== item.productId ? `?variant=${encodeURIComponent(item.variantId)}` : ""}`
                                return (
                                    <div
                                        key={item.variantId}
                                        className="flex gap-3 rounded-xl border border-slate-100 bg-white p-3"
                                    >
                                        <Link
                                            href={itemHref}
                                            onClick={closeDrawer}
                                            className="w-16 h-20 rounded-lg bg-slate-50 overflow-hidden shrink-0 border border-slate-100"
                                        >
                                            <Image
                                                src={item.image || "/placeholder.png"}
                                                alt={item.name}
                                                width={64}
                                                height={80}
                                                className="w-full h-full object-cover"
                                            />
                                        </Link>

                                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <Link
                                                        href={itemHref}
                                                        onClick={closeDrawer}
                                                        className="text-xs font-semibold text-slate-900 line-clamp-2 hover:text-[#fc2779] transition-colors"
                                                    >
                                                        {item.name}
                                                    </Link>
                                                    {item.variantTitle && (
                                                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.variantTitle}</p>
                                                    )}
                                                    {issue && (
                                                        <span className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-50 text-red-600 border border-red-100">
                                                            {issue}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-xs font-bold text-slate-900 shrink-0 tabular-nums">
                                                    ₹{Math.round(itemTotal).toLocaleString("en-IN")}
                                                </p>
                                            </div>

                                            <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-50">
                                                <div className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden">
                                                    <button
                                                        type="button"
                                                        aria-label={`Decrease quantity for ${item.name}`}
                                                        onClick={() => handleQuantityChange(item, item.quantity - 1)}
                                                        className="h-7 w-7 flex items-center justify-center text-slate-600 hover:bg-slate-50"
                                                    >
                                                        <Minus className="w-3 h-3" />
                                                    </button>
                                                    <span className="w-7 text-center text-xs font-semibold text-slate-900 tabular-nums">
                                                        {item.quantity}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        aria-label={`Increase quantity for ${item.name}`}
                                                        onClick={() => handleQuantityChange(item, item.quantity + 1)}
                                                        className="h-7 w-7 flex items-center justify-center text-slate-600 hover:bg-slate-50"
                                                    >
                                                        <Plus className="w-3 h-3" />
                                                    </button>
                                                </div>

                                                <div className="flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        disabled={savingId === item.variantId}
                                                        onClick={() => { void handleSaveForLater(item) }}
                                                        aria-label={`Save ${item.name} for later`}
                                                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-pink-50 hover:text-[#fc2779] transition-colors disabled:opacity-50"
                                                    >
                                                        <Heart className="w-3.5 h-3.5" />
                                                        Save
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            removeItem(item.variantId)
                                                        }}
                                                        aria-label={`Remove ${item.name}`}
                                                        className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )
                            })}

                            {giftItems.map((gift) => (
                                <div
                                    key={gift.variantId}
                                    className="flex items-center gap-3 rounded-xl border border-pink-100 bg-pink-50/40 p-2.5"
                                >
                                    <div className="w-11 h-11 rounded-lg bg-white overflow-hidden shrink-0 border border-pink-100">
                                        <Image
                                            src={gift.image || "/placeholder.png"}
                                            alt={gift.name}
                                            width={44}
                                            height={44}
                                            className="w-full h-full object-cover"
                                        />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-semibold text-slate-900 truncate">{gift.name}</p>
                                        <p className="text-[11px] font-semibold text-[#fc2779]">Complimentary Gift · Qty {gift.quantity}</p>
                                    </div>
                                </div>
                            ))}

                            {!freeShippingUnlocked && upsellSuggestions.length > 0 && (
                                <div data-shipping-upsells className="pt-2 border-t border-slate-100 space-y-2">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                                        Add to unlock Free Shipping
                                    </p>
                                    <div className="space-y-2">
                                        {upsellSuggestions.map(({ product: up, variant: uv, price }) => (
                                            <div key={up.id} className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/60 p-2">
                                                <Link href={`/products/${up.id}`} onClick={closeDrawer} className="w-10 h-10 rounded-lg bg-white overflow-hidden shrink-0 border border-slate-100">
                                                    <Image
                                                        src={uv.image_url || up.thumbnail_url || "/placeholder.png"}
                                                        alt={up.name}
                                                        width={40}
                                                        height={40}
                                                        className="w-full h-full object-cover"
                                                    />
                                                </Link>
                                                <div className="min-w-0 flex-1">
                                                    <Link href={`/products/${up.id}`} onClick={closeDrawer} className="text-xs font-semibold text-slate-900 line-clamp-1 hover:underline">
                                                        {up.name}
                                                    </Link>
                                                    <p className="text-[11px] font-bold text-slate-700 tabular-nums">
                                                        ₹{Math.round(price).toLocaleString("en-IN")}
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    aria-label={`Add ${up.name} to bag`}
                                                    onClick={() => {
                                                        hapticLight()
                                                        addItem({
                                                            id: uv.id,
                                                            productId: up.id,
                                                            variantId: uv.id,
                                                            name: up.name,
                                                            price,
                                                            regularPrice: price,
                                                            mrp: Number(uv.price || price),
                                                            originalPrice: Number(uv.price || price),
                                                            image: uv.image_url || up.thumbnail_url || "",
                                                            quantity: 1,
                                                            variantTitle: uv.title || "Default",
                                                            categoryId: up.category_id || "",
                                                            categoryIds: [...new Set([up.category_id, ...(up.product_categories || []).map((pc) => pc.category_id)].filter(Boolean))] as string[],
                                                            brand: up.brand || "",
                                                            stock: Number(uv.stock || 0),
                                                        })
                                                        toast.success(`Added ${up.name} to bag`)
                                                    }}
                                                    className="h-7 px-2.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold shrink-0 hover:bg-black transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                                                >
                                                    + Add
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>

                {items.length > 0 && (
                    <div className="px-5 py-4 border-t border-slate-100 bg-white space-y-3 shrink-0 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                        <div className="space-y-1 text-xs">
                            <div className="flex justify-between text-slate-500">
                                <span>Subtotal</span>
                                <span className="font-semibold text-slate-900 tabular-nums">₹{Math.round(subtotal).toLocaleString("en-IN")}</span>
                            </div>
                            {totalSavings > 0 && (
                                <div className="flex justify-between text-emerald-700 font-medium">
                                    <span>Offer & Coupon Savings</span>
                                    <span className="tabular-nums">-₹{Math.round(totalSavings).toLocaleString("en-IN")}</span>
                                </div>
                            )}
                            <div className="flex justify-between text-sm font-black text-slate-900 pt-1 border-t border-slate-100">
                                <span>Estimated Total</span>
                                <span className="tabular-nums">₹{Math.round(estimatedTotal).toLocaleString("en-IN")}</span>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-2">
                            {hasStockIssues ? (
                                <Link
                                    href="/cart"
                                    onClick={closeDrawer}
                                    className="h-11 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center hover:bg-slate-800 transition-colors"
                                >
                                    Review Availability in Bag
                                </Link>
                            ) : (
                                <Link
                                    href="/checkout"
                                    onClick={closeDrawer}
                                    className="h-11 rounded-xl bg-[#fc2779] text-white text-xs font-bold flex items-center justify-center hover:bg-[#e01e68] transition-colors shadow-sm"
                                >
                                    Proceed to Checkout
                                </Link>
                            )}
                            <Link
                                href="/cart"
                                onClick={closeDrawer}
                                className="h-10 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold flex items-center justify-center hover:bg-slate-50 transition-colors"
                            >
                                View Full Bag & Coupons
                            </Link>
                        </div>
                    </div>
                )}
            </SheetContent>
        </Sheet>
    )
}
