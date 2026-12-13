"use client"

import { useState } from "react"
import { createClient } from "@/utils/supabase/client"
import { loyaltyTierLabel } from "@/lib/loyalty-tiers"
import type { BeautyProfileData } from "@/lib/beauty-profile"
import { BeautyProfileCard } from "@/components/store/beauty-profile-card"
import { WatchedStockAlerts } from "@/components/store/watched-stock-alerts"
import type { WatchedStockAlert } from "@/app/actions/stock-alerts"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { STORE_DIRECTIONS_URL } from "@/lib/store-info"
import {
    ArrowUpRight, Bell, ChevronRight, Clock, Crown, ExternalLink, Gift, Heart, History, Loader2,
    LogOut, MapPin, Package, Settings, ShieldCheck, User, UserPlus, X,
} from "lucide-react"

function formatPrice(amount: number) {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount)
}

const statusCfg: Record<string, { label: string; color: string; bg: string }> = {
    pending: { label: "Pending", color: "text-amber-700", bg: "bg-amber-50" },
    confirmed: { label: "Confirmed", color: "text-blue-700", bg: "bg-blue-50" },
    processing: { label: "Processing", color: "text-blue-700", bg: "bg-blue-50" },
    packed: { label: "Packed", color: "text-indigo-700", bg: "bg-indigo-50" },
    shipped: { label: "Shipped", color: "text-purple-700", bg: "bg-purple-50" },
    out_for_delivery: { label: "Out for delivery", color: "text-purple-700", bg: "bg-purple-50" },
    failed_delivery: { label: "Failed delivery", color: "text-red-700", bg: "bg-red-50" },
    ready_for_pickup: { label: "Ready for pickup", color: "text-teal-700", bg: "bg-teal-50" },
    no_show: { label: "No show", color: "text-orange-700", bg: "bg-orange-50" },
    delivered: { label: "Delivered", color: "text-emerald-700", bg: "bg-emerald-50" },
    picked_up: { label: "Picked up", color: "text-emerald-700", bg: "bg-emerald-50" },
    cancelled: { label: "Cancelled", color: "text-red-700", bg: "bg-red-50" },
}

const giftStatusCfg: Record<string, { color: string; bg: string }> = {
    active: { color: "text-emerald-700", bg: "bg-emerald-50" },
    redeemed: { color: "text-blue-700", bg: "bg-blue-50" },
    expired: { color: "text-slate-600", bg: "bg-slate-100" },
}

function formatOrderNumber(id?: string | null) {
    return id ? `#${id.slice(-8).toUpperCase()}` : "—"
}

type ProfileOrderItem = {
    id?: string
    product_id?: string | null
    product_name?: string | null
}

type GiftRedemption = {
    amount?: number | string | null
    redeemed_at?: string | null
    orders?: {
        id?: string | null
        status?: string | null
        total?: number | string | null
        created_at?: string | null
        user?: { full_name?: string | null } | null
    } | null
}

export function ProfileContent({
    profile, user, ordersCount, wishlistCount, addressesCount, unreadNotificationsCount = 0, stockAlerts = [], totalSpent, recentOrders, thumbMap, giftCards, loyaltyData, beautyProfile = null,
}: {
    profile: any
    user: { email: string; id: string }
    ordersCount: number
    wishlistCount: number
    addressesCount: number
    unreadNotificationsCount?: number
    stockAlerts?: WatchedStockAlert[]
    totalSpent: number
    recentOrders: any[]
    thumbMap: Record<string, string>
    giftCards: any[]
    loyaltyData: any
    beautyProfile?: BeautyProfileData | null
}) {
    const [showConfirm, setShowConfirm] = useState(false)
    const [signingOut, setSigningOut] = useState(false)
    const [signOutError, setSignOutError] = useState<string | null>(null)
    const supabase = createClient()
    const router = useRouter()

    if (!user?.id) {
        return (
            <div className="flex min-h-[60vh] items-center justify-center bg-[#f7f5f2] px-4">
                <div className="text-center">
                    <User className="mx-auto h-8 w-8 text-slate-300" />
                    <p className="mt-3 text-sm text-slate-600">Please sign in to view your profile.</p>
                    <button onClick={() => router.push("/login")} className="mt-4 rounded-xl bg-[#fc2779] px-5 py-2.5 text-sm font-semibold text-white">
                        Sign In
                    </button>
                </div>
            </div>
        )
    }

    const handleSignOut = async () => {
        if (signingOut) return
        setSignOutError(null)
        setSigningOut(true)
        try {
            const { error } = await supabase.auth.signOut()
            if (error) throw error
            setShowConfirm(false)
            router.push("/login")
            router.refresh()
        } catch {
            setSignOutError("Could not sign out. Please try again.")
        } finally {
            setSigningOut(false)
        }
    }

    const initial = (profile?.full_name || user?.email?.[0] || "M")[0].toUpperCase()
    const memberSince = profile?.created_at
        ? new Date(profile.created_at).toLocaleDateString("en-US", { month: "long", year: "numeric" })
        : null

    return (
        <div className="min-h-screen bg-[#f7f5f2]">
            <div className="mx-auto max-w-6xl px-4 pb-28 pt-4 sm:px-6 lg:pt-8">
                <header className="rounded-2xl border border-[#E7E1DA] bg-[#FCFBF9] p-4 shadow-sm sm:p-5">
                    <div className="relative overflow-hidden">
                        <div className="pointer-events-none absolute -right-5 -top-12 hidden font-daciana text-[150px] leading-none text-[#fc2779]/[0.04] sm:block">M</div>
                        <div className="relative flex items-start gap-3">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#fc2779] shadow-sm ring-4 ring-pink-50 sm:h-14 sm:w-14">
                                <span className="font-daciana text-2xl leading-none text-white">{initial}</span>
                            </div>
                            <div className="min-w-0 flex-1 pt-0.5">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <h1 className="truncate text-lg font-black tracking-tight text-slate-900 sm:text-xl">
                                        {profile?.full_name || "My Account"}
                                    </h1>
                                    <span className="rounded-full bg-[#fc2779]/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#fc2779]">
                                        {loyaltyTierLabel(loyaltyData?.points?.tier ?? "bronze")}
                                    </span>
                                </div>
                                <p className="truncate text-[11px] text-slate-500">{user.email}</p>
                                {memberSince && (
                                    <p className="mt-0.5 text-[10px] text-slate-400">Member since {memberSince}</p>
                                )}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                                <Link
                                    href="/profile/notifications"
                                    aria-label="Notifications"
                                    className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E1DA] bg-white text-slate-600 active:scale-95"
                                >
                                    <Bell className="h-4 w-4" />
                                    {unreadNotificationsCount > 0 && (
                                        <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[#fc2779] px-1 text-center text-[10px] font-bold leading-4 text-white">
                                            {unreadNotificationsCount}
                                        </span>
                                    )}
                                </Link>
                                <Link
                                    href="/profile/settings"
                                    aria-label="Account settings"
                                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E1DA] bg-white text-slate-600 active:scale-95"
                                >
                                    <Settings className="h-4 w-4" />
                                </Link>
                            </div>
                        </div>
                    </div>

                    <nav aria-label="Account shortcuts" className="mt-4 grid grid-cols-3 divide-x divide-[#E7E1DA] border-y border-[#E7E1DA]">
                        <Link href="/profile/orders" className="flex items-center justify-center gap-1 px-1 py-2.5 active:bg-white/70">
                            <Package className="h-4 w-4 shrink-0 text-[#fc2779]" strokeWidth={1.6} />
                            <span className="text-[13px] font-black leading-none tabular-nums text-slate-900">{ordersCount}</span>
                            <span className="text-[9px] font-bold uppercase tracking-wide text-slate-500">Orders</span>
                        </Link>
                        <Link href="/profile/wishlist" className="flex items-center justify-center gap-1 px-1 py-2.5 active:bg-white/70">
                            <Heart className="h-4 w-4 shrink-0 text-rose-500" strokeWidth={1.6} />
                            <span className="text-[13px] font-black leading-none tabular-nums text-slate-900">{wishlistCount}</span>
                            <span className="text-[9px] font-bold uppercase tracking-wide text-slate-500">Wishlist</span>
                        </Link>
                        <Link href="/profile/addresses" className="flex items-center justify-center gap-1 px-1 py-2.5 active:bg-white/70">
                            <MapPin className="h-4 w-4 shrink-0 text-amber-600" strokeWidth={1.6} />
                            <span className="text-[13px] font-black leading-none tabular-nums text-slate-900">{addressesCount}</span>
                            <span className="text-[9px] font-bold uppercase tracking-wide text-slate-500">Addresses</span>
                        </Link>
                    </nav>

                    <div className="mt-3 flex items-center justify-between gap-2">
                        <Link href="/profile/invite" className="inline-flex items-center gap-1 text-[11px] font-bold text-[#fc2779]">
                            <UserPlus className="h-3.5 w-3.5" />
                            Invite &amp; earn <span className="font-black">+100</span>
                        </Link>
                        <div className="flex items-center gap-2.5">
                            {profile?.is_admin && (
                                <Link href="/admin" className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                                    <ShieldCheck className="h-3.5 w-3.5" />
                                    Admin
                                </Link>
                            )}
                            <button
                                type="button"
                                onClick={() => setShowConfirm(true)}
                                aria-label="Sign Out"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500"
                            >
                                <LogOut className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">Sign Out</span>
                            </button>
                        </div>
                    </div>
                </header>

                <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
                    <main className="min-w-0 space-y-4">
                        {(() => {
                            const coinBalance = Number(loyaltyData?.points?.balance ?? 0)
                            const tierKey = loyaltyData?.points?.tier ?? "bronze"
                            const tierName = loyaltyTierLabel(tierKey)
                            const nextTier = loyaltyData?.nextTier
                            const totalSpendNum = Number(loyaltyData?.totalSpend ?? totalSpent ?? 0)
                            const progressPct = nextTier
                                ? Math.min(100, Math.round((totalSpendNum / Math.max(1, nextTier.minSpend)) * 100))
                                : 100
                            const awayAmount = nextTier ? Math.max(0, nextTier.minSpend - totalSpendNum) : 0
                            return (
                                <section
                                    aria-label="M Beauty Rewards"
                                    className="relative overflow-hidden rounded-2xl border border-pink-400/25 bg-gradient-to-br from-[#1f1219] via-[#2d1423] to-[#41172f] p-4 text-white shadow-sm"
                                >
                                    <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#fc2779]/25 blur-2xl" />
                                    <div className="relative flex items-start justify-between gap-3">
                                        <div className="flex items-center gap-2.5">
                                            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10">
                                                <Crown className="h-4 w-4 text-amber-300" />
                                            </div>
                                            <div>
                                                <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-pink-200/80">M Beauty Rewards</p>
                                                <p className="mt-0.5 text-sm font-black text-amber-200">{tierName}</p>
                                            </div>
                                        </div>
                                        <Link
                                            href="/rewards"
                                            className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#fc2779] px-3 py-1.5 text-[10px] font-bold text-white active:scale-95"
                                        >
                                            Rewards <ChevronRight className="h-3 w-3" />
                                        </Link>
                                    </div>

                                    <div className="relative mt-3 flex items-end justify-between gap-3">
                                        <div>
                                            <div className="flex items-baseline gap-1.5">
                                                <span className="text-2xl font-black tracking-tight tabular-nums text-white">
                                                    {coinBalance.toLocaleString("en-IN")}
                                                </span>
                                                <span className="text-[11px] font-bold text-pink-200">M Coins</span>
                                            </div>
                                            <p className="mt-0.5 text-[10px] text-white/70">
                                                {coinBalance > 0
                                                    ? `Worth ₹${coinBalance.toLocaleString("en-IN")} off at checkout`
                                                    : "Earn 1 M Coin per ₹100 · 1 Coin = ₹1 off"}
                                            </p>
                                        </div>
                                        <div className="text-right text-[10px] leading-4 text-white/75">
                                            <p>{nextTier ? `Next tier: ${loyaltyTierLabel(nextTier.tier)}` : "Top tier benefits unlocked"}</p>
                                            <p className="font-semibold text-amber-200">
                                                {nextTier ? `₹${awayAmount.toLocaleString("en-IN")} away` : `₹${totalSpendNum.toLocaleString("en-IN")} spent`}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="relative mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                                        <div
                                            className="h-full rounded-full bg-gradient-to-r from-[#fc2779] to-amber-300 transition-all"
                                            style={{ width: `${progressPct}%` }}
                                        />
                                    </div>
                                </section>
                            )
                        })()}

                        <section aria-labelledby="recent-orders-heading">
                            <div className="flex items-center justify-between gap-3 pb-2">
                                <h2 id="recent-orders-heading" className="text-sm font-black tracking-tight text-slate-900">Recent Orders</h2>
                                <Link href="/profile/orders" className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#fc2779]">
                                    View all <ChevronRight className="h-3 w-3" />
                                </Link>
                            </div>

                            {recentOrders.length > 0 ? (
                                <div className="space-y-2">
                                    {(() => {
                                        const order = recentOrders[0]
                                        const cfg = statusCfg[order.status] || statusCfg.pending
                                        const date = new Date(order.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })
                                        const items = (order.order_items || []) as ProfileOrderItem[]
                                        const firstItem = items[0]
                                        const thumbUrl = firstItem?.product_id ? thumbMap[firstItem.product_id] : null
                                        const isFinal = ["delivered", "picked_up", "cancelled"].includes(order.status)
                                        return (
                                            <article className="rounded-2xl border border-[#E7E1DA] bg-[#FCFBF9] p-3.5 shadow-sm">
                                                <div className="flex items-start gap-3">
                                                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#E7E1DA] bg-slate-100">
                                                        {thumbUrl ? (
                                                            <img src={thumbUrl} alt={firstItem?.product_name || "Order item"} className="h-full w-full object-cover" />
                                                        ) : (
                                                            <div className="flex h-full w-full items-center justify-center">
                                                                <Package className="h-4 w-4 text-slate-300" />
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">Latest order</p>
                                                            <p className="font-mono text-[11px] font-semibold tracking-wide text-slate-900">{formatOrderNumber(order.id)}</p>
                                                            <span className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold ${cfg.bg} ${cfg.color}`}>
                                                                {cfg.label}
                                                            </span>
                                                        </div>
                                                        <p className="mt-1 line-clamp-1 text-xs font-medium text-slate-700">
                                                            {items.map((item) => item.product_name).join(", ") || "Order"}
                                                        </p>
                                                        <p className="mt-0.5 text-[10px] text-slate-500">{date} · {formatPrice(Number(order.total))}</p>
                                                    </div>
                                                    <Link
                                                        href={`/profile/orders/${order.id}`}
                                                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#fc2779] px-2.5 text-[10px] font-semibold text-white active:scale-95"
                                                    >
                                                        {isFinal ? "View order" : "Track order"}
                                                        <ArrowUpRight className="h-3 w-3" />
                                                    </Link>
                                                </div>
                                            </article>
                                        )
                                    })()}

                                    {recentOrders.length > 1 && (
                                        <div className="divide-y divide-[#E7E1DA] overflow-hidden rounded-2xl border border-[#E7E1DA] bg-[#FCFBF9]">
                                            {recentOrders.slice(1).map((order) => {
                                                const cfg = statusCfg[order.status] || statusCfg.pending
                                                const date = new Date(order.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })
                                                const items = (order.order_items || []) as ProfileOrderItem[]
                                                return (
                                                    <Link
                                                        key={order.id}
                                                        href={`/profile/orders/${order.id}`}
                                                        className="flex items-center gap-2.5 px-3 py-2.5 active:bg-white"
                                                    >
                                                        <Package className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                                                        <div className="min-w-0 flex-1">
                                                            <p className="truncate text-[11px] font-medium text-slate-700">
                                                                {items.map((item) => item.product_name).join(", ") || "Order"}
                                                            </p>
                                                            <p className="text-[10px] text-slate-400">{date} · {formatPrice(Number(order.total))}</p>
                                                        </div>
                                                        <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-semibold ${cfg.bg} ${cfg.color}`}>
                                                            {cfg.label}
                                                        </span>
                                                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                                                    </Link>
                                                )
                                            })}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-[#E7E1DA] bg-[#FCFBF9] px-4 py-3">
                                    <div className="flex items-center gap-2.5">
                                        <Package className="h-4 w-4 text-slate-300" />
                                        <p className="text-xs text-slate-500">No orders yet</p>
                                    </div>
                                    <Link href="/products" className="text-[11px] font-bold text-[#fc2779]">Start shopping</Link>
                                </div>
                            )}
                        </section>

                        <section aria-labelledby="gift-cards-heading">
                            <div className="flex items-center justify-between gap-3 pb-2">
                                <div className="flex items-baseline gap-2">
                                    <h2 id="gift-cards-heading" className="text-sm font-black tracking-tight text-slate-900">Gift Cards</h2>
                                    <span className="text-[10px] text-slate-400">
                                        {giftCards.length > 0 ? `${giftCards.length} in wallet` : "No cards yet"}
                                    </span>
                                </div>
                                <Link href="/gift-cards" className="inline-flex h-7 shrink-0 items-center rounded-lg bg-[#fc2779] px-2.5 text-[10px] font-semibold text-white">
                                    Buy gift card
                                </Link>
                            </div>

                            {giftCards.length === 0 ? (
                                <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-[#E7E1DA] bg-[#FCFBF9] px-4 py-3">
                                    <div className="flex items-center gap-2.5">
                                        <Gift className="h-4 w-4 text-slate-300" />
                                        <p className="text-xs text-slate-500">Send a gift or check your balance</p>
                                    </div>
                                    <Link href="/gift-cards" className="text-[11px] font-bold text-[#fc2779]">Browse</Link>
                                </div>
                            ) : (
                                <div className="grid gap-2.5 sm:grid-cols-2">
                                    {giftCards.map((gc) => {
                                        const redemptions = (gc.gift_card_redemptions || []) as GiftRedemption[]
                                        const now = new Date()
                                        const expiry = gc.expires_at ? new Date(gc.expires_at) : null
                                        const daysLeft = expiry ? Math.ceil((expiry.getTime() - now.getTime()) / 86400000) : null
                                        const expiryTone = !expiry ? "text-white/50"
                                            : daysLeft! < 0 ? "text-rose-200"
                                            : daysLeft! <= 30 ? "text-amber-200"
                                            : "text-emerald-200"
                                        const status = giftStatusCfg[gc.status] || { color: "text-red-700", bg: "bg-red-50" }

                                        return (
                                            <details key={gc.id} className="group">
                                                <summary className="list-none cursor-pointer [&::-webkit-details-marker]:hidden">
                                                    <div className="relative overflow-hidden rounded-xl border border-[#41172F]/30 bg-gradient-to-br from-[#1f1219] via-[#2d1423] to-[#41172f] p-3.5 text-white shadow-sm transition group-open:ring-1 group-open:ring-[#fc2779]/50">
                                                        <div className="pointer-events-none absolute -right-4 -top-8 font-daciana text-[110px] leading-none text-white/[0.06]">M</div>
                                                        <div className="relative flex items-start justify-between gap-2">
                                                            <div>
                                                                <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-pink-200/80">Gift card</p>
                                                                <p className="mt-1 font-mono text-[11px] font-semibold tracking-[0.12em] text-white">{gc.code}</p>
                                                            </div>
                                                            <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${status.bg} ${status.color}`}>
                                                                {gc.status}
                                                            </span>
                                                        </div>
                                                        <div className="relative mt-4 flex items-end justify-between gap-2">
                                                            <div>
                                                                <p className="text-xl font-black tracking-tight tabular-nums text-white">{formatPrice(Number(gc.remaining_balance))}</p>
                                                                <p className="text-[10px] text-white/60">of {formatPrice(Number(gc.original_balance))} left</p>
                                                            </div>
                                                            <div className="text-right">
                                                                <p className={`text-[10px] font-medium ${expiryTone}`}>
                                                                    {expiry ? (daysLeft! < 0 ? "Expired" : daysLeft === 0 ? "Expires today" : `${daysLeft} days left`) : "No expiry"}
                                                                </p>
                                                                {redemptions.length > 0 && (
                                                                    <p className="text-[9px] text-white/50">{redemptions.length} used</p>
                                                                )}
                                                            </div>
                                                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/40 transition-transform group-open:rotate-90" />
                                                        </div>
                                                    </div>
                                                </summary>

                                                {redemptions.length > 0 ? (
                                                    <div className="mt-1.5 space-y-1.5 rounded-xl border border-[#E7E1DA] bg-[#FCFBF9] p-2.5">
                                                        <p className="flex items-center gap-1 px-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                                                            <History className="h-3 w-3" />
                                                            Redemption history
                                                        </p>
                                                        {redemptions.map((r, i) => {
                                                            const order = r.orders
                                                            const cfg = statusCfg[order?.status || "pending"] || statusCfg.pending
                                                            const date = r.redeemed_at
                                                                ? new Date(r.redeemed_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })
                                                                : order?.created_at
                                                                    ? new Date(order.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })
                                                                    : ""
                                                            return (
                                                                <div key={i} className="rounded-lg bg-white px-2.5 py-2">
                                                                    <div className="flex items-center justify-between gap-2">
                                                                        <span className="text-[11px] font-semibold text-slate-800">{formatPrice(Number(r.amount))}</span>
                                                                        <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                                                                    </div>
                                                                    <p className="mt-1 truncate text-[10px] text-slate-500">
                                                                        {formatOrderNumber(order?.id?.toString())} · {date || "—"} · {order?.total != null ? formatPrice(Number(order.total)) : "—"}
                                                                    </p>
                                                                </div>
                                                            )
                                                        })}
                                                    </div>
                                                ) : (
                                                    <p className="mt-1 px-1 text-[10px] text-slate-400">Not redeemed yet · tap for details</p>
                                                )}
                                            </details>
                                        )
                                    })}
                                </div>
                            )}
                        </section>
                    </main>

                    <aside className="min-w-0 space-y-4">
                        <BeautyProfileCard initialProfile={beautyProfile} variant="compact" />
                        <WatchedStockAlerts initialAlerts={stockAlerts} variant="compact" />
                        <section aria-label="Visit Wangkhei" className="relative overflow-hidden rounded-xl border border-[#E7E1DA] bg-[#FCFBF9] p-4 shadow-sm">
                            <div className="pointer-events-none absolute -bottom-8 -right-3 font-daciana text-[100px] leading-none text-[#fc2779]/[0.05]">M</div>
                            <div className="relative flex items-start justify-between gap-2">
                                <div>
                                    <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">Visit Wangkhei</p>
                                    <p className="mt-1.5 text-xs font-semibold text-slate-900">The Makeup Store</p>
                                    <p className="mt-0.5 text-[11px] leading-4 text-slate-500">Michael Plaza 1st Floor, Wangkhei Angom Leikai, Imphal East</p>
                                </div>
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-pink-50 text-[#fc2779]">
                                    <MapPin className="h-3.5 w-3.5" />
                                </span>
                            </div>
                            <div className="relative mt-2.5 flex flex-wrap items-center justify-between gap-2">
                                <p className="flex items-center gap-1 text-[10px] font-medium text-slate-600">
                                    <Clock className="h-3 w-3 text-[#fc2779]" />
                                    9:00 AM – 6:00 PM
                                </p>
                                <a
                                    href={STORE_DIRECTIONS_URL}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-full border border-[#E7E1DA] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#fc2779]"
                                >
                                    View map <ExternalLink className="h-3 w-3" />
                                </a>
                            </div>
                        </section>
                    </aside>
                </div>

                <footer className="mt-6 flex flex-col items-center gap-2">
                    <div className="h-px w-8 bg-slate-300" />
                    <p className="text-[10px] text-slate-400">The Makeup Store Wangkhei</p>
                </footer>
            </div>

            <Dialog open={showConfirm} onOpenChange={(open) => { if (!signingOut) { setShowConfirm(open); if (!open) setSignOutError(null) } }}>
                <DialogContent showCloseButton={false} className="max-w-sm gap-0 overflow-hidden rounded-2xl p-0">
                    <div className="relative px-5 pb-4 pt-5">
                        <button
                            type="button"
                            disabled={signingOut}
                            onClick={() => setShowConfirm(false)}
                            aria-label="Close sign out confirmation"
                            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                        >
                            <X className="h-4 w-4" />
                        </button>
                        <DialogHeader className="text-left">
                            <DialogTitle className="text-base font-semibold text-slate-900">Sign out?</DialogTitle>
                            <DialogDescription className="text-xs text-slate-500">
                                Your bag and wishlist will stay saved for when you return.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="mt-4 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#fc2779] font-daciana text-lg text-white">
                                {initial}
                            </div>
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-slate-900">{profile?.full_name || "Signed in shopper"}</p>
                                {user?.email && <p className="truncate text-xs text-slate-500">{user.email}</p>}
                            </div>
                        </div>

                        {signOutError && (
                            <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                                {signOutError}
                            </p>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 border-t border-slate-100 p-4">
                        <button
                            type="button"
                            disabled={signingOut}
                            onClick={() => setShowConfirm(false)}
                            className="h-10 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                        >
                            Stay Signed In
                        </button>
                        <button
                            type="button"
                            disabled={signingOut}
                            onClick={() => { void handleSignOut() }}
                            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#fc2779] text-sm font-semibold text-white hover:bg-[#e01e68] disabled:opacity-60"
                        >
                            {signingOut ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    Signing out...
                                </>
                            ) : (
                                "Sign Out"
                            )}
                        </button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    )
}
