"use client"

import { memo, useState } from "react"
import { Check, ChevronRight, Loader2, Tag, Ticket, X } from "lucide-react"
import { checkPromoEligibility, recommendBagPromos } from "@/lib/promo-helper"
import { isAppOnlyWelcomePromo } from "@/lib/app-coupon"

export interface CheckoutSavingsCardProps {
    appliedPromo: { code: string } | null
    discountAmount: number
    hasAutomaticOffer: boolean
    isNativeApp: boolean
    loading: boolean
    currentSubtotal: number
    items: Parameters<typeof checkPromoEligibility>[1]
    eligiblePromos: Array<{ id: string; code: string }>
    personalWelcomePromo?: {
        id: string
        code: string
        discount_value?: number | null
        min_order_amount?: number | null
        welcome_source?: string | null
    } | null
    recommendations: ReturnType<typeof recommendBagPromos>
    promoNotice: { type: "error" | "success"; text: string } | null
    onApplyPromo: (promo: unknown) => Promise<void> | void
    onApplyTypedCode: (code: string) => Promise<void> | void
    onRemovePromo: () => void
    onOpenPromoPicker: () => void
}

export const CheckoutSavingsCard = memo(function CheckoutSavingsCard({
    appliedPromo,
    discountAmount,
    hasAutomaticOffer,
    isNativeApp,
    loading,
    currentSubtotal,
    items,
    eligiblePromos,
    personalWelcomePromo,
    recommendations,
    promoNotice,
    onApplyPromo,
    onApplyTypedCode,
    onRemovePromo,
    onOpenPromoPicker,
}: CheckoutSavingsCardProps) {
    const [typedCode, setTypedCode] = useState("")
    const [applyingCode, setApplyingCode] = useState<string | null>(null)

    const runApply = async (key: string, action: () => Promise<void> | void) => {
        if (loading || applyingCode) return
        setApplyingCode(key)
        try {
            await action()
        } finally {
            setApplyingCode(null)
        }
    }

    return (
        <section>
            <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                    <Ticket className="w-[18px] h-[18px] text-[#fc2779]" />
                    <h2 className="text-sm font-bold text-gray-900">Offers &amp; Coupons</h2>
                </div>
                {appliedPromo && discountAmount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                        Saved ₹{Math.round(discountAmount).toLocaleString("en-IN")}
                    </span>
                )}
            </div>

            {appliedPromo ? (
                <div className="relative overflow-hidden rounded-2xl border border-pink-200 bg-gradient-to-r from-pink-50/90 via-white to-rose-50/70 p-3.5 shadow-xs">
                    <span aria-hidden="true" className="absolute -left-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-gray-50 border border-pink-200" />
                    <span aria-hidden="true" className="absolute -right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-gray-50 border border-pink-200" />
                    <div className="flex items-center gap-3 px-1">
                        <div className="w-9 h-9 bg-[#fc2779] rounded-xl flex items-center justify-center shrink-0 shadow-xs">
                            <Check className="w-[18px] h-[18px] text-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="font-mono text-sm font-black uppercase tracking-wider text-gray-900 truncate">
                                {appliedPromo.code}
                            </p>
                            <p className="text-xs font-semibold text-[#fc2779]">
                                You saved ₹{Math.round(discountAmount).toLocaleString("en-IN")}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={onRemovePromo}
                            aria-label={`Remove coupon ${appliedPromo.code}`}
                            className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:bg-pink-100/70 hover:text-gray-700 transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            ) : (
                <div className="space-y-2.5">
                    {!hasAutomaticOffer && personalWelcomePromo && (() => {
                        const appLocked = isAppOnlyWelcomePromo(personalWelcomePromo) && !isNativeApp
                        const welcomeEligible = !appLocked && checkPromoEligibility(personalWelcomePromo, items).isEligible
                        const minReq = Number(personalWelcomePromo.min_order_amount || 999)
                        const needed = Math.max(0, Math.round(minReq - currentSubtotal))
                        const isBusy = applyingCode === personalWelcomePromo.code
                        return (
                            <div className="relative overflow-hidden rounded-2xl border border-pink-200 bg-gradient-to-r from-pink-50/90 to-rose-50/60 p-3.5 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-xs font-bold text-gray-900">
                                        Welcome Gift · Save ₹{Number(personalWelcomePromo.discount_value || 200)} ({personalWelcomePromo.code})
                                    </p>
                                    <p className="text-[11px] text-pink-700 mt-0.5">
                                        {appLocked
                                            ? "App exclusive — open The Makeup Store mobile app to apply."
                                            : welcomeEligible
                                                ? "Unlocked! Tap Apply to save instantly."
                                                : `Add ₹${needed.toLocaleString("en-IN")} more (min ₹${minReq.toLocaleString("en-IN")}) to unlock.`}
                                    </p>
                                </div>
                                {appLocked ? (
                                    <span className="shrink-0 rounded-full border border-pink-200 bg-white px-2.5 py-1 text-[10px] font-bold text-[#fc2779]">
                                        App Only
                                    </span>
                                ) : welcomeEligible ? (
                                    <button
                                        type="button"
                                        disabled={loading || Boolean(applyingCode)}
                                        onClick={() => void runApply(personalWelcomePromo.code, () => onApplyPromo(personalWelcomePromo))}
                                        className="shrink-0 h-8 px-3.5 rounded-full bg-[#fc2779] text-white text-xs font-bold hover:bg-[#e0226b] transition-colors disabled:opacity-40 inline-flex items-center gap-1"
                                    >
                                        {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Apply"}
                                    </button>
                                ) : null}
                            </div>
                        )
                    })()}

                    {!hasAutomaticOffer && recommendations.bestEligible && recommendations.bestEligible.promo.code !== personalWelcomePromo?.code && (
                        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50/90 to-teal-50/40 p-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0 flex items-start gap-2.5">
                                <span className="mt-0.5 w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                                    <Tag className="w-3.5 h-3.5" />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-xs font-bold text-gray-900">
                                        Best Deal · Save ₹{Math.round(recommendations.bestEligible.discount).toLocaleString("en-IN")} ({recommendations.bestEligible.promo.code})
                                    </p>
                                    <p className="text-[11px] text-emerald-700 mt-0.5">
                                        Highest eligible coupon savings for your order.
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                disabled={loading || Boolean(applyingCode)}
                                onClick={() => void runApply(recommendations.bestEligible!.promo.code, () => onApplyPromo(recommendations.bestEligible!.promo))}
                                className="shrink-0 h-8 px-3.5 rounded-full bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors disabled:opacity-40 inline-flex items-center gap-1"
                            >
                                {applyingCode === recommendations.bestEligible.promo.code ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                    "Apply"
                                )}
                            </button>
                        </div>
                    )}

                    {!hasAutomaticOffer && !recommendations.bestEligible && recommendations.closestLocked && recommendations.closestLocked.promo.code !== personalWelcomePromo?.code && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50/75 px-3.5 py-2.5">
                            <p className="text-[11px] font-medium text-amber-900">
                                Add <strong>₹{recommendations.closestLocked.amountNeeded.toLocaleString("en-IN")}</strong> more on eligible items to unlock{" "}
                                <strong>₹{Math.round(recommendations.closestLocked.potentialDiscount).toLocaleString("en-IN")} OFF</strong> ({recommendations.closestLocked.promo.code}).
                            </p>
                        </div>
                    )}

                    <div className="rounded-2xl border border-stone-200/90 bg-white overflow-hidden shadow-[0_1px_6px_rgba(15,23,42,0.03)] divide-y divide-stone-100">
                        {!hasAutomaticOffer && (
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault()
                                    const code = typedCode.trim().toUpperCase()
                                    if (!code) return
                                    void runApply("typed", async () => {
                                        await onApplyTypedCode(code)
                                        setTypedCode("")
                                    })
                                }}
                                className="flex items-center gap-2 p-2.5"
                            >
                                <input
                                    type="text"
                                    aria-label="Promo code"
                                    placeholder="Have a coupon code? Enter here"
                                    value={typedCode}
                                    disabled={loading}
                                    onChange={(e) => setTypedCode(e.target.value.toUpperCase())}
                                    className="flex-1 min-w-0 h-9 rounded-xl border border-stone-200 bg-stone-50/60 px-3 text-xs font-semibold uppercase tracking-wide text-gray-900 placeholder:normal-case placeholder:tracking-normal placeholder:font-normal placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                                />
                                <button
                                    type="submit"
                                    disabled={loading || Boolean(applyingCode) || !typedCode.trim()}
                                    className="h-9 px-3.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-40 transition-colors shrink-0 inline-flex items-center gap-1"
                                >
                                    {applyingCode === "typed" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Apply Code"}
                                </button>
                            </form>
                        )}

                        <button
                            type="button"
                            onClick={onOpenPromoPicker}
                            className="w-full px-3.5 py-3 flex items-center gap-3 hover:bg-stone-50/70 transition-colors"
                        >
                            <div className="w-8 h-8 bg-pink-50 rounded-lg flex items-center justify-center shrink-0">
                                <Ticket className="w-4 h-4 text-[#fc2779]" />
                            </div>
                            <span className="flex-1 text-xs sm:text-sm font-semibold text-gray-900 text-left">
                                {eligiblePromos.length > 0
                                    ? `${eligiblePromos.length} coupon${eligiblePromos.length > 1 ? "s" : ""} available`
                                    : "View all coupons"}
                            </span>
                            {eligiblePromos.length > 0 && (
                                <span className="h-5 min-w-[22px] px-1.5 bg-[#fc2779] text-white text-[10px] font-extrabold rounded-full flex items-center justify-center">
                                    {eligiblePromos.length}
                                </span>
                            )}
                            <ChevronRight className="w-4 h-4 text-gray-400" />
                        </button>
                    </div>

                    {promoNotice && (
                        <p
                            role="status"
                            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                                promoNotice.type === "error"
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                        >
                            {promoNotice.text}
                        </p>
                    )}
                </div>
            )}
        </section>
    )
})
