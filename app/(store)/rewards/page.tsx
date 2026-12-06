import { redirect } from "next/navigation"
import { getLoyaltyData } from "@/app/actions/loyalty"
import { LOYALTY_TIERS, loyaltyTierLabel, normalizeLoyaltyTier, type LoyaltyTier } from "@/lib/loyalty-tiers"
import { AdminTierSwitcher } from "@/components/store/admin-tier-switcher"
import { ChevronLeft, ChevronRight, Crown, Star, Zap, History, Check, Lock, UserPlus, Tag, ShoppingBag } from "lucide-react"
import Link from "next/link"

const TIER_STYLES: Record<LoyaltyTier, {
    icon: typeof Star
    color: string
    bg: string
    border: string
    ring: string
    badge: string
}> = {
    bronze: { icon: Star, color: "text-orange-600", bg: "bg-orange-50", border: "border-orange-200", ring: "ring-orange-300", badge: "bg-orange-100 text-orange-700" },
    silver: { icon: Zap, color: "text-slate-600", bg: "bg-slate-50", border: "border-slate-300", ring: "ring-slate-300", badge: "bg-slate-100 text-slate-600" },
    gold: { icon: Crown, color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-300", ring: "ring-amber-300", badge: "bg-amber-100 text-amber-700" },
}

const TIERS = LOYALTY_TIERS.map((tier) => ({
    ...tier,
    ...TIER_STYLES[tier.id],
}))

function fmt(n: number) {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n)
}

export default async function RewardsPage() {
    const data = await getLoyaltyData()
    if (!data) redirect("/login")

    const { points, totalSpend, nextTier, transactions, adminTierOverride } = data
    const normalizedTier = normalizeLoyaltyTier(points.tier)
    const tierIndex = Math.max(0, TIERS.findIndex(t => t.id === normalizedTier))
    const currentTier = TIERS[tierIndex]
    const progress = nextTier ? Math.min(100, (totalSpend / nextTier.minSpend) * 100) : 100
    const recentCount = (transactions || []).length

    return (
        <div className="min-h-screen bg-[#FDFBF7]">
            <div className="max-w-lg mx-auto px-4 pt-6 pb-28">

                {/* Back */}
                <Link href="/profile" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-slate-800 mb-6">
                    <ChevronLeft className="w-4 h-4" /> Back
                </Link>

                {/* Balance Card — Signature Anders M */}
                <div className="relative overflow-hidden rounded-2xl bg-slate-900 text-white p-6 mb-6 shadow-xl shadow-slate-900/20">
                    {/* Ghost Anders M watermark */}
                    <span
                        aria-hidden
                        className="pointer-events-none absolute -top-2 right-2 font-daciana leading-none select-none bg-clip-text text-transparent"
                        style={{
                            fontSize: "9rem",
                            backgroundImage: "linear-gradient(180deg, rgba(252,39,121,0.55) 0%, rgba(252,39,121,0.12) 75%)",
                        }}
                    >
                        M
                    </span>

                    {/* subtle radial glow */}
                    <div
                        aria-hidden
                        className="pointer-events-none absolute inset-0"
                        style={{
                            backgroundImage: "radial-gradient(600px 300px at 30% -20%, rgba(252,39,121,0.18), transparent 60%)",
                        }}
                    />

                    <div className="relative">
                        <div className="flex items-center justify-between mb-6">
                            <p className="text-[11px] font-semibold text-white/60 uppercase tracking-[0.25em]">M Beauty Rewards</p>
                            <span className="w-1.5 h-1.5 rounded-full bg-[#fc2779]" />
                        </div>

                        <p className="text-6xl font-black tracking-tight leading-none">{points.balance}</p>
                        <div className="flex items-center gap-2 mt-2">
                            <p className="text-sm font-semibold text-white/80">M Coins</p>
                            <span className="text-[10px] font-bold text-white/50">1 coin = ₹1 off</span>
                        </div>

                        <div className="h-px bg-white/10 mt-6 mb-3" />

                        <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-white/40 uppercase tracking-wider">
                                {currentTier?.label} member
                            </span>
                            <span className="text-[10px] font-semibold text-[#fc2779]">
                                {(transactions || []).filter(t => t.status === "available").length} active txn
                            </span>
                        </div>
                    </div>
                </div>

                {adminTierOverride && (
                    <AdminTierSwitcher
                        mode={adminTierOverride.mode}
                        effectiveTier={adminTierOverride.effectiveTier}
                        actualTier={adminTierOverride.actualTier}
                    />
                )}

                {/* Transaction History — paired directly below balance for quick ledger access */}
                <Link href="/rewards/history" className="block rounded-2xl border border-slate-100 bg-white p-4 shadow-sm mb-4 hover:border-slate-200 transition-colors">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center">
                                <History className="w-4 h-4 text-slate-500" />
                            </div>
                            <div>
                                <p className="text-xs font-bold text-slate-800">Transaction History</p>
                                <p className="text-[10px] text-slate-400 mt-0.5">{recentCount} recent activities</p>
                            </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-300" />
                    </div>
                </Link>

                {/* Earn & Spend Quick Actions */}
                <div className="grid grid-cols-3 gap-2.5 mb-6">
                    <Link href="/profile/invite" className="rounded-2xl border border-pink-100 bg-white p-3.5 text-center shadow-sm hover:border-[#fc2779]/40 transition-colors">
                        <div className="w-8 h-8 rounded-xl bg-pink-50 text-[#fc2779] flex items-center justify-center mx-auto mb-2">
                            <UserPlus className="w-4 h-4" />
                        </div>
                        <p className="text-[11px] font-bold text-slate-900 leading-tight">Invite Friends</p>
                        <p className="text-[10px] text-[#fc2779] font-semibold mt-0.5">+100 Coins</p>
                    </Link>
                    <Link href="/offers" className="rounded-2xl border border-slate-100 bg-white p-3.5 text-center shadow-sm hover:border-slate-200 transition-colors">
                        <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-2">
                            <Tag className="w-4 h-4" />
                        </div>
                        <p className="text-[11px] font-bold text-slate-900 leading-tight">Live Offers</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">Flash &amp; Coupons</p>
                    </Link>
                    <Link href="/shop" className="rounded-2xl border border-slate-100 bg-white p-3.5 text-center shadow-sm hover:border-slate-200 transition-colors">
                        <div className="w-8 h-8 rounded-xl bg-slate-50 text-slate-700 flex items-center justify-center mx-auto mb-2">
                            <ShoppingBag className="w-4 h-4" />
                        </div>
                        <p className="text-[11px] font-bold text-slate-900 leading-tight">Shop &amp; Earn</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">1 Coin / ₹100</p>
                    </Link>
                </div>

                {/* Tier Indicator — horizontal row of circles like Nykaa/Tira */}
                <div className="rounded-2xl bg-white border border-slate-100 shadow-sm p-5 mb-6">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-[10px] font-bold text-slate-800 uppercase tracking-wider">Your Tier</h2>
                        <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${currentTier.badge}`}>
                            {currentTier.label}
                        </span>
                    </div>

                    {/* 3 tier circles in a row */}
                    <div className="flex items-center justify-center gap-3 mb-4">
                        {TIERS.map((tier, i) => {
                            const Icon = tier.icon
                            const isCurrent = normalizedTier === tier.id
                            const isReached = tierIndex >= i

                            return (
                                <div key={tier.id} className="flex flex-col items-center gap-1.5 flex-1">
                                    <div className={`w-14 h-14 rounded-full flex items-center justify-center transition-all ${
                                        isCurrent
                                            ? `${tier.bg} ${tier.ring} ring-2 ring-offset-2 scale-110 shadow-sm`
                                            : isReached
                                            ? `${tier.bg} opacity-70`
                                            : "bg-slate-50 border border-slate-100"
                                    }`}>
                                        <Icon className={`w-5 h-5 ${isCurrent ? tier.color : isReached ? tier.color : "text-slate-300"}`} />
                                    </div>
                                    <span className={`text-[9px] font-bold uppercase tracking-wider ${isCurrent ? "text-slate-900" : "text-slate-400"}`}>
                                        {tier.label}
                                    </span>
                                    <span className="text-[8px] text-slate-400 -mt-0.5">{tier.range}</span>
                                </div>
                            )
                        })}
                    </div>

                    {/* Progress to next tier */}
                    {nextTier && (
                        <div className="rounded-xl bg-slate-50 p-3">
                            <div className="flex items-center justify-between mb-1.5">
                                <span className="font-medium text-slate-500">Spent {fmt(totalSpend)}</span>
                                <span className="font-semibold text-pink-600">
                                    {fmt(Math.max(0, nextTier.minSpend - totalSpend))} to go
                                </span>
                            </div>
                            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                                <div className="h-full rounded-full bg-gradient-to-r from-pink-400 to-pink-500 transition-all" style={{ width: `${progress}%` }} />
                            </div>
                            <p className="text-[9px] text-slate-400 mt-1.5">
                                Next tier: {loyaltyTierLabel(nextTier.tier)} · Unlocks at {fmt(nextTier.minSpend)}
                            </p>
                        </div>
                    )}
                    {!nextTier && (
                        <div className="rounded-xl bg-amber-50 p-3 text-center">
                            <p className="text-[11px] font-semibold text-amber-700">You&apos;re at the top tier — enjoy early sale access &amp; all M Privé perks!</p>
                        </div>
                    )}
                </div>

                {/* Tier Benefits */}
                <section aria-labelledby="tier-benefits-heading" className="rounded-2xl bg-white border border-slate-100 shadow-sm p-5 mb-6">
                    <div className="flex items-center justify-between mb-4">
                        <h2 id="tier-benefits-heading" className="text-[10px] font-bold text-slate-800 uppercase tracking-wider">
                            Tier Benefits
                        </h2>
                        <Link href="/legal/rewards-terms" className="text-[10px] font-semibold text-slate-400 hover:text-slate-700 transition-colors">
                            Terms
                        </Link>
                    </div>

                    <div className="space-y-3">
                        {TIERS.map((tier, i) => {
                            const Icon = tier.icon
                            const isCurrent = normalizedTier === tier.id
                            const isUnlocked = tierIndex >= i

                            return (
                                <div
                                    key={tier.id}
                                    data-tier-benefit={tier.id}
                                    className={`rounded-xl border p-3.5 transition-colors ${
                                        isCurrent
                                            ? `${tier.border} ${tier.bg}`
                                            : isUnlocked
                                            ? "border-slate-100 bg-slate-50/50"
                                            : "border-slate-100 bg-white"
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-2 mb-2.5">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                                                isUnlocked ? "bg-white shadow-xs" : "bg-slate-50 border border-slate-100"
                                            }`}>
                                                <Icon className={`w-4 h-4 ${isUnlocked ? tier.color : "text-slate-300"}`} />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-slate-900 leading-tight">{tier.label}</p>
                                                <p className="text-[10px] text-slate-400 font-medium">{tier.range}</p>
                                            </div>
                                        </div>

                                        {isCurrent ? (
                                            <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white text-[#fc2779] border border-pink-100">
                                                Current
                                            </span>
                                        ) : isUnlocked ? (
                                            <span className="shrink-0 text-[9px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                                                Unlocked
                                            </span>
                                        ) : (
                                            <span className="shrink-0 inline-flex items-center gap-1 text-[9px] font-semibold text-slate-400 px-2 py-0.5 rounded-full bg-slate-50 border border-slate-100">
                                                <Lock className="w-2.5 h-2.5" />
                                                Unlocks at {fmt(tier.minSpend)}
                                            </span>
                                        )}
                                    </div>

                                    <ul className="space-y-1.5">
                                        {tier.benefits.map((benefit) => (
                                            <li key={benefit} className="flex items-start gap-2">
                                                <Check className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${isUnlocked ? tier.color : "text-slate-300"}`} />
                                                <span className={`text-xs leading-snug ${isUnlocked ? "text-slate-700" : "text-slate-500"}`}>
                                                    {benefit}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )
                        })}
                    </div>
                </section>
            </div>
        </div>
    )
}