"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ShieldCheck } from "lucide-react"
import { setAdminLoyaltyTierOverride } from "@/app/actions/loyalty"
import { loyaltyTierLabel, type LoyaltyTier } from "@/lib/loyalty-tiers"
import type { AdminTierOverrideMode } from "@/lib/loyalty-tier-server"

const OPTIONS: { mode: AdminTierOverrideMode; label: string }[] = [
    { mode: "gold", label: "M Privé" },
    { mode: "silver", label: "M Pro" },
    { mode: "bronze", label: "M Insider" },
    { mode: "auto", label: "Order Spend" },
]

export function AdminTierSwitcher({
    mode,
    effectiveTier,
    actualTier,
}: {
    mode: AdminTierOverrideMode
    effectiveTier: LoyaltyTier
    actualTier: LoyaltyTier
}) {
    const router = useRouter()
    const [pending, startTransition] = useTransition()
    const [error, setError] = useState("")

    const handleSelect = (nextMode: AdminTierOverrideMode) => {
        if (pending || nextMode === mode) return
        setError("")
        startTransition(async () => {
            try {
                await setAdminLoyaltyTierOverride(nextMode)
                router.refresh()
            } catch (err) {
                setError(err instanceof Error ? err.message : "Could not update tier preview.")
            }
        })
    }

    return (
        <div
            data-admin-tier-switcher
            className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 mb-6 shadow-xs"
        >
            <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-1.5 min-w-0">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900">
                        Admin Tier Testing
                    </span>
                </div>
                <span className="text-[10px] font-semibold text-amber-800">
                    Viewing as {loyaltyTierLabel(effectiveTier)}
                </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
                {OPTIONS.map((option) => {
                    const active = mode === option.mode
                    return (
                        <button
                            key={option.mode}
                            type="button"
                            disabled={pending}
                            aria-pressed={active}
                            onClick={() => handleSelect(option.mode)}
                            className={`h-8 rounded-lg px-2 text-[10px] font-bold transition-colors disabled:opacity-50 ${
                                active
                                    ? "bg-slate-900 text-white shadow-xs"
                                    : "bg-white text-slate-700 border border-amber-200/80 hover:bg-amber-100/50"
                            }`}
                        >
                            {option.label}
                        </button>
                    )
                })}
            </div>

            <p className="text-[10px] text-amber-800/80 mt-2">
                {mode === "auto"
                    ? `Using real order spend (${loyaltyTierLabel(actualTier)}).`
                    : `Testing override active across storefront & checkout (real order tier: ${loyaltyTierLabel(actualTier)}).`}
            </p>
            {error && <p className="text-[10px] font-semibold text-red-600 mt-1">{error}</p>}
        </div>
    )
}
