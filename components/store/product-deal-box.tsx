"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { Clock, Crown, Gift, Lock, ShoppingBag, Tag, Zap } from "lucide-react"
import type { FlashSaleRow, FlashSaleTeaser, FlashTeaserPricing } from "@/lib/flash-sale-helper"
import { loyaltyTierLabel, type LoyaltyTier } from "@/lib/loyalty-tiers"

function DealCountdown({ endsAt, prefix }: { endsAt: string; prefix?: string }) {
    const [timeLeft, setTimeLeft] = useState(() => Math.max(0, new Date(endsAt).getTime() - Date.now()))

    useEffect(() => {
        const end = new Date(endsAt).getTime()
        const update = () => setTimeLeft(Math.max(0, end - Date.now()))
        update()
        const interval = setInterval(update, 1000)
        return () => clearInterval(interval)
    }, [endsAt])

    if (timeLeft <= 0) return <span>ENDED</span>

    const days = Math.floor(timeLeft / (1000 * 60 * 60 * 24))
    const hours = Math.floor((timeLeft % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
    const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60))
    const seconds = Math.floor((timeLeft % (1000 * 60)) / 1000)

    const formatted =
        days > 0
            ? `${days}d ${hours}h ${minutes}m`
            : hours > 0
            ? `${hours}h ${minutes}m ${seconds}s`
            : `${minutes}m ${seconds}s`

    return (
        <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="w-3 h-3 shrink-0" />
            {prefix ? `${prefix} ${formatted}` : formatted}
        </span>
    )
}

export function ProductGalleryRibbon({
    activeFlashSale,
    isEarlyAccessLive,
    userTier,
    flashTeaser,
}: {
    activeFlashSale: FlashSaleRow | null
    isEarlyAccessLive: boolean
    userTier: LoyaltyTier | null
    flashTeaser: FlashSaleTeaser | null
}) {
    if (activeFlashSale) {
        return (
            <div
                data-gallery-ribbon={isEarlyAccessLive ? "early-access" : "flash"}
                className={`absolute inset-x-0 bottom-0 z-10 flex items-center justify-between gap-2 px-3.5 py-2 text-white ${
                    isEarlyAccessLive
                        ? "bg-gradient-to-r from-[#fc2779] to-[#e11d74]"
                        : "bg-slate-900/90 backdrop-blur-xs"
                }`}
            >
                <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider truncate">
                    {isEarlyAccessLive ? (
                        <Crown className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                        <Zap className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                    )}
                    <span className="truncate">
                        {isEarlyAccessLive
                            ? `${loyaltyTierLabel(userTier)} Early Access`
                            : activeFlashSale.label || "FLASH SALE"}
                    </span>
                </span>
                <span className="text-[10px] font-mono font-semibold shrink-0">
                    <DealCountdown endsAt={activeFlashSale.ends_at} prefix="Ends in" />
                </span>
            </div>
        )
    }

    if (flashTeaser) {
        return (
            <div
                data-gallery-ribbon="teaser"
                className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-between gap-2 px-3.5 py-2 bg-slate-900/88 backdrop-blur-xs text-white"
            >
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider truncate">
                    <Lock className="w-3.5 h-3.5 shrink-0 text-pink-300" />
                    <span className="truncate">
                        {flashTeaser.activeTiers.length > 0
                            ? `${flashTeaser.activeTiers.map((t) => loyaltyTierLabel(t)).join(" & ")} Early Access`
                            : flashTeaser.sale.label || "Upcoming Flash Deal"}
                    </span>
                </span>
                <span className="text-[10px] font-mono font-semibold shrink-0 text-pink-200">
                    <DealCountdown
                        endsAt={new Date(flashTeaser.viewerStartsAt).toISOString()}
                        prefix={flashTeaser.activeTiers.length > 0 ? (userTier === "silver" ? "M Pro in" : "Opens in") : "Starts in"}
                    />
                </span>
            </div>
        )
    }

    return null
}

export interface DealBoxBXGY {
    name?: string | null
    pricing_mode?: string | null
    get_product?: {
        name?: string | null
        thumbnail_url?: string | null
    } | null
}

export interface DealBoxGift {
    name?: string | null
    min_cart_amount?: number | null
    gift_product?: {
        name?: string | null
        thumbnail_url?: string | null
    } | null
    gift_product_ref?: {
        name?: string | null
        images?: string[] | null
    } | null
}

export function ProductDealBox({
    salePrice,
    mrp,
    activeFlashSale,
    isEarlyAccessLive,
    userTier,
    flashTeaser,
    teaserPricing,
    resolvedBXGY,
    resolvedGift,
    giftQualified,
    giftRemaining,
}: {
    salePrice: number
    mrp: number
    activeFlashSale: FlashSaleRow | null
    isEarlyAccessLive: boolean
    userTier: LoyaltyTier | null
    flashTeaser: FlashSaleTeaser | null
    teaserPricing: FlashTeaserPricing | null
    resolvedBXGY: DealBoxBXGY | null
    resolvedGift: DealBoxGift | null
    giftQualified: boolean
    giftRemaining: number
}) {
    const showTeaserDeal = !activeFlashSale && !!flashTeaser && !!teaserPricing?.isBetterThanRegular
    const showLiveDeal = !!activeFlashSale
    const hasOffers = !!(resolvedBXGY || resolvedGift)

    if (!showLiveDeal && !showTeaserDeal && !hasOffers) return null

    const savings = Math.max(0, Math.round(mrp - salePrice))
    const teaserTierLabel =
        flashTeaser && flashTeaser.activeTiers.length === 1
            ? `${loyaltyTierLabel(flashTeaser.activeTiers[0])} Price`
            : flashTeaser && flashTeaser.activeTiers.length > 1
            ? "Early Access Price"
            : "Flash Deal Price"

    return (
        <div data-product-deal-box className="rounded-xl border border-pink-100 bg-gradient-to-b from-pink-50/60 to-white overflow-hidden">
            {showLiveDeal && activeFlashSale && (
                <div
                    data-deal-state={isEarlyAccessLive ? "early-access" : "flash"}
                    className={`p-3.5 ${
                        isEarlyAccessLive
                            ? "bg-gradient-to-r from-pink-50 to-rose-50/70"
                            : "bg-amber-50/70"
                    }`}
                >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                            className={`inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                isEarlyAccessLive
                                    ? "bg-[#fc2779] text-white"
                                    : "bg-slate-900 text-amber-300"
                            }`}
                        >
                            {isEarlyAccessLive ? (
                                <>
                                    <Crown className="w-3 h-3" />
                                    {loyaltyTierLabel(userTier)} Early Access
                                </>
                            ) : (
                                <>
                                    <Zap className="w-3 h-3" />
                                    {activeFlashSale.label || "Flash Deal"}
                                </>
                            )}
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-slate-700">
                            <DealCountdown endsAt={activeFlashSale.ends_at} prefix="Ends in" />
                        </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 flex-wrap">
                        <p className="text-sm font-bold text-slate-900">
                            {isEarlyAccessLive ? "Early Access Price" : "Flash Price"} — Get it for{" "}
                            <span className="text-[#fc2779] font-black">
                                ₹{Math.round(salePrice).toLocaleString("en-IN")}
                            </span>
                        </p>
                        {savings > 0 && (
                            <span className="text-[11px] font-bold text-emerald-700">
                                Save ₹{savings.toLocaleString("en-IN")}
                            </span>
                        )}
                    </div>
                </div>
            )}

            {showTeaserDeal && flashTeaser && teaserPricing && (
                <div data-deal-state="teaser" className="p-3.5 bg-gradient-to-r from-pink-50/80 to-rose-50/40">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-900 text-pink-200">
                            <Lock className="w-2.5 h-2.5" />
                            {flashTeaser.activeTiers.length > 0
                                ? `${flashTeaser.activeTiers.map((t) => loyaltyTierLabel(t)).join(" & ")} Early Access`
                                : flashTeaser.sale.label || "Upcoming Flash Deal"}
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-slate-700">
                            <DealCountdown
                                endsAt={new Date(flashTeaser.viewerStartsAt).toISOString()}
                                prefix={flashTeaser.activeTiers.length > 0 ? (userTier === "silver" ? "M Pro in" : "Opens in") : "Starts in"}
                            />
                        </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <p className="text-sm font-bold text-slate-900">
                                {teaserTierLabel} — Get it for{" "}
                                <span className="text-[#fc2779] font-black">
                                    ₹{Math.round(teaserPricing.teaserPrice).toLocaleString("en-IN")}
                                </span>
                            </p>
                            <p className="text-[11px] text-slate-600 mt-0.5">
                                {teaserPricing.discountPct > 0 ? `${teaserPricing.discountPct}% off MRP · ` : ""}
                                {flashTeaser.activeTiers.length > 0
                                    ? `Live now for ${flashTeaser.activeTiers.map((t) => loyaltyTierLabel(t)).join(" & ")}`
                                    : "Deal unlocks when the timer hits zero"}
                            </p>
                        </div>
                        {flashTeaser.activeTiers.length > 0 && (
                            <Link
                                href="/rewards"
                                className="shrink-0 text-[11px] font-bold text-[#fc2779] hover:underline"
                            >
                                View Tier Perks →
                            </Link>
                        )}
                    </div>
                </div>
            )}

            {hasOffers && (
                <div className={`divide-y divide-slate-100 bg-white ${(showLiveDeal || showTeaserDeal) ? "border-t border-pink-100" : ""}`}>
                    {resolvedBXGY && (
                        <div className="flex items-center gap-3 p-3">
                            <div className="relative shrink-0">
                                {resolvedBXGY.get_product?.thumbnail_url ? (
                                    <img
                                        src={resolvedBXGY.get_product.thumbnail_url}
                                        alt={resolvedBXGY.get_product.name || resolvedBXGY.name || "Offer product"}
                                        className="w-12 h-12 rounded-lg object-cover border border-slate-100"
                                    />
                                ) : (
                                    <div className="w-12 h-12 rounded-lg bg-pink-50 flex items-center justify-center">
                                        <Tag className="w-5 h-5 text-[#fc2779]" />
                                    </div>
                                )}
                                <span className="absolute -top-1.5 -right-1.5 bg-[#fc2779] text-white text-[8px] font-black px-1.5 py-0.5 rounded-full max-w-[70px] truncate">
                                    {resolvedBXGY.name || "BOGO"}
                                </span>
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-slate-900 truncate">
                                    {resolvedBXGY.get_product?.name || resolvedBXGY.name}
                                </p>
                                <p className="text-[11px] text-slate-600 mt-0.5">
                                    Buy 2 Get 1 Free · Cheapest eligible unit free
                                </p>
                                {resolvedBXGY.pricing_mode === "replace_discounts" && (
                                    <p className="text-[10px] text-slate-500 mt-0.5">
                                        Offer units use original prices; extra units keep their discounts.
                                    </p>
                                )}
                            </div>
                        </div>
                    )}

                    {resolvedGift && (
                        <div className="flex items-center gap-3 p-3">
                            <div className="relative shrink-0">
                                {(() => {
                                    const giftImg = resolvedGift.gift_product_ref?.images?.[0] || resolvedGift.gift_product?.thumbnail_url
                                    const giftName = resolvedGift.gift_product_ref?.name || resolvedGift.gift_product?.name || resolvedGift.name
                                    return giftImg ? (
                                        <img
                                            src={giftImg}
                                            alt={giftName || "Free gift"}
                                            className={`w-12 h-12 rounded-lg object-cover border border-slate-100 ${giftQualified ? "" : "opacity-60"}`}
                                        />
                                    ) : (
                                        <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${giftQualified ? "bg-purple-50" : "bg-slate-100"}`}>
                                            {giftQualified ? (
                                                <Gift className="w-5 h-5 text-purple-500" />
                                            ) : (
                                                <ShoppingBag className="w-5 h-5 text-slate-400" />
                                            )}
                                        </div>
                                    )
                                })()}
                                <span
                                    className={`absolute -top-1.5 -right-1.5 text-[8px] font-black px-1.5 py-0.5 rounded-full ${
                                        giftQualified ? "bg-purple-600 text-white" : "bg-slate-200 text-slate-600"
                                    }`}
                                >
                                    {giftQualified ? "FREE" : "GIFT"}
                                </span>
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className={`text-xs font-bold truncate ${giftQualified ? "text-slate-900" : "text-slate-600"}`}>
                                    {resolvedGift.gift_product_ref?.name || resolvedGift.gift_product?.name || resolvedGift.name}
                                </p>
                                <p className={`text-[11px] mt-0.5 ${giftQualified ? "text-purple-700 font-medium" : "text-slate-500"}`}>
                                    {giftQualified
                                        ? "Free Gift with Purchase"
                                        : `Add ₹${giftRemaining.toLocaleString("en-IN")} more to unlock free gift`}
                                </p>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}
