"use client"

import { useMemo, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Check, ShoppingBag, Sparkles } from "lucide-react"
import type { BeautyProfileData } from "@/lib/beauty-profile"
import {
    doesVariantMatchProfileUndertone,
    extractVariantFinish,
    inferVariantUndertone,
    parseBeautyProfileUndertone,
    UNDERTONE_FILTER_OPTIONS,
    type ShadeUndertone,
} from "@/lib/shade-matching"

interface ShadeVariant {
    id: string
    title?: string | null
    hex_code?: string | null
    image_url?: string | null
    stock?: number | null
    price?: number | null
    undertone?: string | null
    finish?: string | null
}

interface ShadeCompareModalProps {
    open: boolean
    onClose: () => void
    productName: string
    fallbackImage?: string | null
    variants: ShadeVariant[]
    selectedVariantId?: string | null
    beautyProfile?: BeautyProfileData | null
    getVariantPrice: (variant: ShadeVariant) => { salePrice: number; mrp: number }
    onSelectVariant: (variantId: string) => void
    onQuickAddVariant: (variant: ShadeVariant) => void
}

export function ShadeCompareModal({
    open,
    onClose,
    productName,
    fallbackImage,
    variants,
    selectedVariantId,
    beautyProfile,
    getVariantPrice,
    onSelectVariant,
    onQuickAddVariant,
}: ShadeCompareModalProps) {
    const [undertoneFilter, setUndertoneFilter] = useState<"all" | ShadeUndertone>("all")
    const [comparedIds, setComparedIds] = useState<string[]>(() =>
        variants.slice(0, 3).map((v) => v.id)
    )

    const profileUndertone = useMemo(
        () => parseBeautyProfileUndertone(beautyProfile?.skinTone),
        [beautyProfile?.skinTone]
    )

    const undertoneCounts = useMemo(() => {
        const counts: Record<"all" | ShadeUndertone, number> = {
            all: variants.length,
            warm: 0,
            cool: 0,
            neutral: 0,
        }
        for (const variant of variants) {
            counts[inferVariantUndertone(variant)] += 1
        }
        return counts
    }, [variants])

    const filteredVariants = useMemo(() => {
        if (undertoneFilter === "all") return variants
        return variants.filter((v) => inferVariantUndertone(v) === undertoneFilter)
    }, [variants, undertoneFilter])

    const toggleId = (id: string) => {
        setComparedIds((prev) => {
            if (prev.includes(id)) {
                return prev.length > 1 ? prev.filter((item) => item !== id) : prev
            }
            if (prev.length >= 3) {
                return [...prev.slice(1), id]
            }
            return [...prev, id]
        })
    }

    const activeCompare = filteredVariants.filter((v) => comparedIds.includes(v.id))
    const displayVariants = activeCompare.length > 0 ? activeCompare : filteredVariants.slice(0, 3)

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
            <DialogContent className="max-w-2xl rounded-2xl p-5 sm:p-6">
                <DialogHeader>
                    <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                        Compare Shades
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500">
                        Filter by undertone and pick up to 3 shades of {productName} to compare side by side.
                    </DialogDescription>
                </DialogHeader>

                {/* Undertone filters + Beauty Profile hint */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter shades by undertone">
                        {UNDERTONE_FILTER_OPTIONS.map((option) => {
                            const count = undertoneCounts[option.value]
                            const active = undertoneFilter === option.value
                            const disabled = option.value !== "all" && count === 0
                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => setUndertoneFilter(option.value)}
                                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                                        active
                                            ? "border-slate-900 bg-slate-900 text-white"
                                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                                    }`}
                                >
                                    <span>{option.label}</span>{" "}
                                    <span className="text-[10px] opacity-75 tabular-nums">({count})</span>
                                </button>
                            )
                        })}
                    </div>

                    {profileUndertone && beautyProfile?.skinTone && (
                        <button
                            type="button"
                            onClick={() => setUndertoneFilter(undertoneFilter === profileUndertone ? "all" : profileUndertone)}
                            className="inline-flex items-center gap-1 rounded-full border border-pink-200 bg-pink-50 px-2.5 py-1 text-[11px] font-semibold text-[#fc2779] hover:bg-pink-100/70 transition-colors"
                        >
                            <Sparkles className="w-3 h-3" />
                            <span>Your Tone: {beautyProfile.skinTone}</span>
                        </button>
                    )}
                </div>

                {/* Shade chips selector */}
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto py-1">
                    {filteredVariants.map((v) => {
                        const checked = displayVariants.some((c) => c.id === v.id)
                        const isMatch = doesVariantMatchProfileUndertone(v, beautyProfile)
                        return (
                            <button
                                key={v.id}
                                type="button"
                                onClick={() => toggleId(v.id)}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                    checked
                                        ? "border-[#fc2779] bg-pink-50 text-[#fc2779]"
                                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                }`}
                            >
                                <span
                                    className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                                    style={{ backgroundColor: v.hex_code || "#e2e8f0" }}
                                />
                                <span>{v.title || "Default"}</span>
                                {isMatch && (
                                    <Sparkles className="w-2.5 h-2.5 text-[#fc2779]" aria-label="Matches your undertone" />
                                )}
                                {checked && <Check className="w-3 h-3" />}
                            </button>
                        )
                    })}
                </div>

                {/* Comparison Grid */}
                <div className={`grid gap-3 ${displayVariants.length <= 1 ? "grid-cols-1" : displayVariants.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
                    {displayVariants.map((variant) => {
                        const pricing = getVariantPrice(variant)
                        const inStock = Number(variant.stock ?? 0) > 0
                        const isSelected = selectedVariantId === variant.id
                        const thumb = variant.image_url || fallbackImage || null
                        const undertone = inferVariantUndertone(variant)
                        const finish = extractVariantFinish(variant)
                        const isProfileMatch = doesVariantMatchProfileUndertone(variant, beautyProfile)

                        return (
                            <div
                                key={variant.id}
                                className={`rounded-xl border p-3 flex flex-col justify-between gap-3 ${
                                    isSelected ? "border-[#fc2779] bg-pink-50/20" : "border-slate-200 bg-white"
                                }`}
                            >
                                <div className="space-y-2.5">
                                    <div
                                        className="h-16 w-full rounded-lg border border-black/10 relative overflow-hidden flex items-center justify-center"
                                        style={{ backgroundColor: variant.hex_code || "#f1f5f9" }}
                                    >
                                        {!variant.hex_code && thumb ? (
                                            <img src={thumb} alt={variant.title || ""} className="w-full h-full object-cover" />
                                        ) : null}
                                    </div>
                                    <div>
                                        <p className="text-xs font-bold text-slate-900 line-clamp-2">
                                            {variant.title || "Shade"}
                                        </p>
                                        <div className="flex flex-wrap items-center gap-1 mt-1">
                                            <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold capitalize text-slate-700">
                                                {undertone}
                                            </span>
                                            {finish && (
                                                <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                                    {finish}
                                                </span>
                                            )}
                                            {isProfileMatch && (
                                                <span className="inline-flex items-center gap-0.5 rounded bg-pink-50 border border-pink-200 px-1.5 py-0.5 text-[10px] font-bold text-[#fc2779]">
                                                    <Sparkles className="w-2.5 h-2.5" /> Matches your undertone
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-baseline gap-1.5 mt-1">
                                            <span className="text-sm font-black text-slate-900">
                                                ₹{Math.round(pricing.salePrice).toLocaleString("en-IN")}
                                            </span>
                                            {pricing.mrp > pricing.salePrice && (
                                                <span className="text-[10px] text-slate-400 line-through">
                                                    ₹{Math.round(pricing.mrp).toLocaleString("en-IN")}
                                                </span>
                                            )}
                                        </div>
                                        <p className={`text-[10px] font-semibold mt-1 ${inStock ? "text-emerald-600" : "text-red-500"}`}>
                                            {inStock ? `${variant.stock} in stock` : "Out of stock"}
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onSelectVariant(variant.id)
                                            onClose()
                                        }}
                                        className="w-full h-8 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                                    >
                                        {isSelected ? "Selected" : "Preview"}
                                    </button>
                                    {inStock && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onSelectVariant(variant.id)
                                                onQuickAddVariant(variant)
                                                onClose()
                                            }}
                                            className="w-full h-8 rounded-lg bg-[#fc2779] text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 hover:bg-[#e0226b]"
                                        >
                                            <ShoppingBag className="w-3 h-3" /> Add
                                        </button>
                                    )}
                                </div>
                            </div>
                        )
                    })}
                </div>
            </DialogContent>
        </Dialog>
    )
}
