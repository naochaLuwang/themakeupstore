"use client"

import { useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Check, CheckCircle2, ShoppingBag } from "lucide-react"
import { SKIN_TONES, matchShadeToSkinTone } from "@/lib/shade-matcher"

interface ShadeVariant {
    id: string
    title?: string | null
    hex_code?: string | null
    image_url?: string | null
    stock?: number | null
    price?: number | null
}

interface ShadeCompareModalProps {
    open: boolean
    onClose: () => void
    productName: string
    fallbackImage?: string | null
    variants: ShadeVariant[]
    selectedVariantId?: string | null
    skinTone?: string | null
    orderedVariantIds?: string[]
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
    skinTone = null,
    orderedVariantIds = [],
    getVariantPrice,
    onSelectVariant,
    onQuickAddVariant,
}: ShadeCompareModalProps) {
    const orderedSet = new Set(orderedVariantIds)
    const [activeTone, setActiveTone] = useState<string>(skinTone || "")
    const [comparedIds, setComparedIds] = useState<string[]>(() =>
        variants.slice(0, 3).map((v) => v.id)
    )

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

    const activeCompare = variants.filter((v) => comparedIds.includes(v.id))
    const displayVariants = activeCompare.length > 0 ? activeCompare : variants.slice(0, 3)

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
            <DialogContent className="max-w-2xl rounded-2xl p-5 sm:p-6">
                <DialogHeader>
                    <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                        Compare Shades
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500">
                        Pick up to 3 shades of {productName} to compare tone, price, and availability side by side.
                    </DialogDescription>
                </DialogHeader>

                {/* Skin tone quick matcher */}
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">Your skin tone (optional match guide)</span>
                        {activeTone && (
                            <button
                                type="button"
                                onClick={() => setActiveTone("")}
                                className="text-[#fc2779] font-semibold hover:underline"
                            >
                                Clear
                            </button>
                        )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {SKIN_TONES.map((tone) => {
                            const selected = activeTone === tone
                            return (
                                <button
                                    key={tone}
                                    type="button"
                                    onClick={() => setActiveTone(selected ? "" : tone)}
                                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                        selected
                                            ? "border-slate-900 bg-slate-900 text-white"
                                            : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                                    }`}
                                >
                                    {tone}
                                </button>
                            )
                        })}
                    </div>
                </div>

                {/* Shade chips selector */}
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto py-1">
                    {variants.map((v) => {
                        const checked = displayVariants.some((c) => c.id === v.id)
                        const match = activeTone ? matchShadeToSkinTone(v.title, v.hex_code, activeTone) : null
                        return (
                            <button
                                key={v.id}
                                type="button"
                                onClick={() => toggleId(v.id)}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                    checked
                                        ? "border-[#fc2779] bg-pink-50 text-[#fc2779]"
                                        : match?.matchesUndertone
                                        ? "border-emerald-300 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50"
                                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                }`}
                            >
                                <span
                                    className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                                    style={{ backgroundColor: v.hex_code || "#e2e8f0" }}
                                />
                                <span>{v.title || "Default"}</span>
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
                        const shadeMatch = matchShadeToSkinTone(variant.title, variant.hex_code, activeTone || null)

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
                                        {(shadeMatch.undertone || shadeMatch.label || orderedSet.has(variant.id)) && (
                                            <div className="mt-1 flex flex-wrap items-center gap-1">
                                                {orderedSet.has(variant.id) && (
                                                    <span className="inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200/70">
                                                        Ordered before
                                                    </span>
                                                )}
                                                {shadeMatch.undertone && (
                                                    <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                                        {shadeMatch.depth ? `${shadeMatch.depth} · ` : ""}{shadeMatch.undertone}
                                                    </span>
                                                )}
                                                {shadeMatch.label && (
                                                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                                        <CheckCircle2 className="w-2.5 h-2.5" />
                                                        {shadeMatch.label}
                                                    </span>
                                                )}
                                            </div>
                                        )}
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
