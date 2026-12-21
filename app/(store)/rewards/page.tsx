import { redirect } from "next/navigation"
import { getLoyaltyData, getOrCreateMcoinPosPinAction } from "@/app/actions/loyalty"
import { LOYALTY_TIERS, loyaltyTierLabel, normalizeLoyaltyTier, type LoyaltyTier } from "@/lib/loyalty-tiers"
import { AdminTierSwitcher } from "@/components/store/admin-tier-switcher"
import { McoinPosPinCard } from "@/components/store/mcoin-pos-pin-card"
import {
    ChevronLeft,
    ChevronRight,
    Crown,
    Star,
    Zap,
    History,
    Check,
    Lock,
    UserPlus,
    Tag,
    ShoppingBag,
} from "lucide-react"
import Link from "next/link"

const TIER_STYLES: Record<
    LoyaltyTier,
    {
        icon: typeof Star
        color: string
        bg: string
        border: string
        ring: string
        badge: string
    }
> = {
    bronze: {
        icon: Star,
        color: "text-orange-600",
        bg: "bg-orange-50/90",
        border: "border-orange-200",
        ring: "ring-orange-300",
        badge: "bg-orange-100 text-orange-700",
    },
    silver: {
        icon: Zap,
        color: "text-slate-700",
        bg: "bg-slate-100/80",
        border: "border-slate-300",
        ring: "ring-slate-300",
        badge: "bg-slate-100 text-slate-700",
    },
    gold: {
        icon: Crown,
        color: "text-amber-600",
        bg: "bg-amber-50/90",
        border: "border-amber-300",
        ring: "ring-amber-300",
        badge: "bg-amber-100 text-amber-800",
    },
}

const TIERS = LOYALTY_TIERS.map((tier) => ({
    ...tier,
    ...TIER_STYLES[tier.id],
}))

function fmt(n: number) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
    }).format(n)
}

export default async function RewardsPage() {
    const [data, posPin] = await Promise.all([
        getLoyaltyData(),
        getOrCreateMcoinPosPinAction(),
    ])
    if (!data) redirect("/login")

    const { points, totalSpend, nextTier, transactions, adminTierOverride } = data
    const normalizedTier = normalizeLoyaltyTier(points.tier)
    const tierIndex = Math.max(0, TIERS.findIndex((t) => t.id === normalizedTier))
    const currentTier = TIERS[tierIndex]
    const progress = nextTier ? Math.min(100, (totalSpend / nextTier.minSpend) * 100) : 100
    const recentCount = (transactions || []).length
    const availableTxnCount = (transactions || []).filter((t) => t.status === "available").length
    const lifetimeEarned = Number(points.lifetime_earned ?? 0)
    const stepperProgressPct = tierIndex === 0 ? 0 : tierIndex === 1 ? 50 : 100

    return (
        <div className="min-h-screen bg-[#FDFBF7] antialiased selection:bg-pink-100">
            <div className="max-w-lg lg:max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-28">
                {/* Top Header */}
                <div className="flex items-center justify-between gap-4 mb-6">
                    <Link
                        href="/profile"
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-600 shadow-xs hover:text-slate-900 hover:border-slate-300 transition-colors"
                    >
                        <ChevronLeft className="w-4 h-4" />
                        Profile
                    </Link>

                    <div className="text-right">
                        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#fc2779]">
                            Loyalty Membership
                        </p>
                        <h1 className="text-base sm:text-lg font-black tracking-tight text-slate-900">
                            M Beauty Rewards
                        </h1>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-[390px_minmax(0,1fr)] gap-6 lg:gap-8 items-start">
                    {/* Left Column: Membership Card + Quick Links */}
                    <div className="space-y-4">
                        {/* Signature Membership Pass */}
                        <section
                            aria-label="M Coins balance"
                            className="relative overflow-hidden rounded-3xl border border-pink-400/25 bg-gradient-to-br from-[#1f1219] via-[#2d1423] to-[#41172f] p-6 text-white shadow-xl shadow-pink-950/15"
                        >
                            {/* Ghost M watermark */}
                            <span
                                aria-hidden
                                className="pointer-events-none absolute -top-2 right-3 font-daciana leading-none select-none bg-clip-text text-transparent"
                                style={{
                                    fontSize: "9.5rem",
                                    backgroundImage:
                                        "linear-gradient(180deg, rgba(252,39,121,0.5) 0%, rgba(252,39,121,0.08) 78%)",
                                }}
                            >
                                M
                            </span>

                            <div
                                aria-hidden
                                className="pointer-events-none absolute inset-0"
                                style={{
                                    backgroundImage:
                                        "radial-gradient(500px 260px at 20% -10%, rgba(252,39,121,0.22), transparent 65%)",
                                }}
                            />

                            <div className="relative space-y-5">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <span className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center">
                                            <Crown className="w-4 h-4 text-amber-300" />
                                        </span>
                                        <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-pink-200/85">
                                            M Beauty Rewards
                                        </span>
                                    </div>
                                    <span className="rounded-full bg-white/15 border border-white/15 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
                                        {currentTier?.label}
                                    </span>
                                </div>

                                <div>
                                    <div className="flex items-baseline gap-2">
                                        <p className="text-5xl sm:text-6xl font-black tracking-tight leading-none tabular-nums">
                                            {points.balance.toLocaleString("en-IN")}
                                        </p>
                                        <span className="text-sm font-bold text-pink-200">M Coins</span>
                                    </div>
                                    <p className="text-xs text-white/75 mt-2">
                                        {points.balance > 0
                                            ? `Worth ${fmt(points.balance)} off at checkout · 1 Coin = ₹1`
                                            : "1 Coin = ₹1 off at checkout · Redeemable on any order"}
                                    </p>
                                    {points.balance > 0 && (
                                        <Link
                                            href="/checkout"
                                            className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#fc2779] transition-colors hover:bg-pink-50"
                                        >
                                            Spend at checkout
                                            <ChevronRight className="w-3.5 h-3.5" />
                                        </Link>
                                    )}
                                </div>

                                <div className="grid grid-cols-3 gap-2 pt-4 border-t border-white/10 text-left">
                                    <div>
                                        <p className="text-[9px] font-bold uppercase tracking-wider text-white/45">
                                            Lifetime
                                        </p>
                                        <p className="text-xs font-bold text-white tabular-nums mt-0.5">
                                            {lifetimeEarned.toLocaleString("en-IN")} coins
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] font-bold uppercase tracking-wider text-white/45">
                                            Qualifying
                                        </p>
                                        <p className="text-xs font-bold text-white tabular-nums mt-0.5">
                                            {fmt(totalSpend)}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] font-bold uppercase tracking-wider text-white/45">
                                            Active
                                        </p>
                                        <p className="text-xs font-bold text-pink-300 tabular-nums mt-0.5">
                                            {availableTxnCount} txn
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </section>

                        {adminTierOverride && (
                            <AdminTierSwitcher
                                mode={adminTierOverride.mode}
                                effectiveTier={adminTierOverride.effectiveTier}
                                actualTier={adminTierOverride.actualTier}
                            />
                        )}

                        {/* Transaction History */}
                        <Link
                            href="/rewards/history"
                            className="block rounded-2xl border border-slate-100 bg-white p-4 shadow-sm hover:border-pink-200/70 transition-colors"
                        >
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-10 h-10 rounded-xl bg-rose-50/70 border border-pink-100/70 flex items-center justify-center shrink-0">
                                        <History className="w-4 h-4 text-[#fc2779]" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-bold text-slate-900">Transaction History</p>
                                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                                            {recentCount} recent activit{recentCount === 1 ? "y" : "ies"} · View full ledger
                                        </p>
                                    </div>
                                </div>
                                <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                            </div>
                        </Link>

                        {posPin ? (
                            <McoinPosPinCard
                                initialPin={posPin.pin}
                                initialLockedUntil={posPin.lockedUntil}
                            />
                        ) : null}

                        {/* Earn & Spend Quick Actions */}
                        <div className="grid grid-cols-3 gap-2.5">
                            <Link
                                href="/profile/invite"
                                className="rounded-2xl border border-pink-100 bg-white p-3.5 text-center shadow-sm hover:border-[#fc2779]/40 transition-colors"
                            >
                                <div className="w-8 h-8 rounded-xl bg-pink-50 text-[#fc2779] flex items-center justify-center mx-auto mb-2">
                                    <UserPlus className="w-4 h-4" />
                                </div>
                                <p className="text-[11px] font-bold text-slate-900 leading-tight">Invite Friends</p>
                                <p className="text-[10px] text-[#fc2779] font-semibold mt-0.5">+100 Coins</p>
                            </Link>
                            <Link
                                href="/offers"
                                className="rounded-2xl border border-slate-100 bg-white p-3.5 text-center shadow-sm hover:border-slate-200 transition-colors"
                            >
                                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-2">
                                    <Tag className="w-4 h-4" />
                                </div>
                                <p className="text-[11px] font-bold text-slate-900 leading-tight">Live Offers</p>
                                <p className="text-[10px] text-slate-400 mt-0.5">Flash &amp; Coupons</p>
                            </Link>
                            <Link
                                href="/shop"
                                className="rounded-2xl border border-slate-100 bg-white p-3.5 text-center shadow-sm hover:border-slate-200 transition-colors"
                            >
                                <div className="w-8 h-8 rounded-xl bg-slate-50 text-slate-700 flex items-center justify-center mx-auto mb-2">
                                    <ShoppingBag className="w-4 h-4" />
                                </div>
                                <p className="text-[11px] font-bold text-slate-900 leading-tight">Shop &amp; Earn</p>
                                <p className="text-[10px] text-slate-400 mt-0.5">1 Coin / ₹100</p>
                            </Link>
                        </div>
                    </div>

                    {/* Right Column: Tier Stepper + Benefits */}
                    <div className="space-y-6">
                        {/* Your Tier */}
                        <section className="rounded-3xl bg-white border border-slate-100 shadow-sm p-5 sm:p-6">
                            <div className="flex items-center justify-between gap-3 mb-6">
                                <div>
                                    <h2 className="text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                                        Your Tier
                                    </h2>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Calculated from qualifying delivered spend
                                    </p>
                                </div>
                                <span
                                    className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${currentTier.badge}`}
                                >
                                    {currentTier.label}
                                </span>
                            </div>

                            {/* Connected 3-step milestone stepper */}
                            <div className="relative mb-6">
                                <div className="absolute left-[16%] right-[16%] top-6 h-1 rounded-full bg-slate-100 overflow-hidden">
                                    <div
                                        className="h-full bg-gradient-to-r from-[#fc2779] to-amber-400 transition-all"
                                        style={{ width: `${stepperProgressPct}%` }}
                                    />
                                </div>

                                <div className="relative grid grid-cols-3 gap-2">
                                    {TIERS.map((tier, i) => {
                                        const Icon = tier.icon
                                        const isCurrent = normalizedTier === tier.id
                                        const isReached = tierIndex >= i

                                        return (
                                            <div key={tier.id} className="flex flex-col items-center text-center">
                                                <div
                                                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-all bg-white ${
                                                        isCurrent
                                                            ? `${tier.bg} ${tier.ring} ring-2 ring-offset-2 scale-105 shadow-sm`
                                                            : isReached
                                                            ? `${tier.bg} border border-pink-100`
                                                            : "bg-slate-50 border border-slate-200/80"
                                                    }`}
                                                >
                                                    <Icon
                                                        className={`w-5 h-5 ${
                                                            isCurrent || isReached ? tier.color : "text-slate-300"
                                                        }`}
                                                    />
                                                </div>
                                                <span
                                                    className={`mt-2 text-[11px] font-bold ${
                                                        isCurrent ? "text-slate-900" : isReached ? "text-slate-700" : "text-slate-400"
                                                    }`}
                                                >
                                                    {tier.label}
                                                </span>
                                                <span className="text-[10px] text-slate-400 mt-0.5">{tier.range}</span>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>

                            {/* Progress to next tier */}
                            {nextTier ? (
                                <div className="rounded-2xl bg-[#FDFBF7] border border-slate-100 p-4">
                                    <div className="flex items-center justify-between text-xs mb-2">
                                        <span className="font-medium text-slate-600 tabular-nums">
                                            Spent {fmt(totalSpend)}
                                        </span>
                                        <span className="font-bold text-[#fc2779] tabular-nums">
                                            {fmt(Math.max(0, nextTier.minSpend - totalSpend))} to go
                                        </span>
                                    </div>
                                    <div className="w-full h-2.5 bg-slate-200/75 rounded-full overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-gradient-to-r from-[#fc2779] to-amber-400 transition-all"
                                            style={{ width: `${progress}%` }}
                                        />
                                    </div>
                                    <p className="text-[11px] text-slate-500 mt-2">
                                        Next tier: <span className="font-semibold text-slate-700">{loyaltyTierLabel(nextTier.tier)}</span> · Unlocks at {fmt(nextTier.minSpend)}
                                    </p>
                                </div>
                            ) : (
                                <div className="rounded-2xl bg-amber-50/80 border border-amber-200/70 p-4 text-center">
                                    <p className="text-xs font-semibold text-amber-800">
                                        You&apos;re at the top tier — enjoy early sale access &amp; all M Privé perks!
                                    </p>
                                </div>
                            )}
                        </section>

                        {/* Tier Benefits */}
                        <section
                            aria-labelledby="tier-benefits-heading"
                            className="rounded-3xl bg-white border border-slate-100 shadow-sm p-5 sm:p-6"
                        >
                            <div className="flex items-center justify-between mb-4">
                                <h2
                                    id="tier-benefits-heading"
                                    className="text-[11px] font-bold text-slate-800 uppercase tracking-wider"
                                >
                                    Tier Benefits
                                </h2>
                                <Link
                                    href="/legal/rewards-terms"
                                    className="text-xs font-semibold text-slate-400 hover:text-slate-700 transition-colors"
                                >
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
                                            className={`rounded-2xl border p-4 transition-colors ${
                                                isCurrent
                                                    ? `${tier.border} ${tier.bg}`
                                                    : isUnlocked
                                                    ? "border-slate-100 bg-slate-50/60"
                                                    : "border-slate-100 bg-white"
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2 mb-3">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <div
                                                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                                                            isUnlocked
                                                                ? "bg-white shadow-xs"
                                                                : "bg-slate-50 border border-slate-100"
                                                        }`}
                                                    >
                                                        <Icon
                                                            className={`w-4 h-4 ${
                                                                isUnlocked ? tier.color : "text-slate-300"
                                                            }`}
                                                        />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-sm font-bold text-slate-900 leading-tight">
                                                            {tier.label}
                                                        </p>
                                                        <p className="text-[11px] text-slate-400 font-medium">
                                                            {tier.range}
                                                        </p>
                                                    </div>
                                                </div>

                                                {isCurrent ? (
                                                    <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white text-[#fc2779] border border-pink-100">
                                                        Current
                                                    </span>
                                                ) : isUnlocked ? (
                                                    <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                                                        Unlocked
                                                    </span>
                                                ) : (
                                                    <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 px-2.5 py-0.5 rounded-full bg-slate-50 border border-slate-100">
                                                        <Lock className="w-3 h-3" />
                                                        Unlocks at {fmt(tier.minSpend)}
                                                    </span>
                                                )}
                                            </div>

                                            <ul className="space-y-1.5">
                                                {tier.benefits.map((benefit) => (
                                                    <li key={benefit} className="flex items-start gap-2">
                                                        <Check
                                                            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                                                isUnlocked ? tier.color : "text-slate-300"
                                                            }`}
                                                        />
                                                        <span
                                                            className={`text-xs leading-relaxed ${
                                                                isUnlocked ? "text-slate-700" : "text-slate-500"
                                                            }`}
                                                        >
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
            </div>
        </div>
    )
}
