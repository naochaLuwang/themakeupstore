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
import {
    Bell, ChevronRight, Crown, Gift, Heart, History, Loader2,
    LogOut, MapPin, Package, Settings, ShieldCheck, User, UserPlus, X,
} from "lucide-react"

function formatPrice(amount: number) {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount)
}

const statusCfg: Record<string, { label: string; color: string; bg: string }> = {
    pending: { label: "Pending", color: "text-amber-700", bg: "bg-amber-50" },
    confirmed: { label: "Confirmed", color: "text-blue-700", bg: "bg-blue-50" },
    processing: { label: "Processing", color: "text-blue-700", bg: "bg-blue-50" },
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
            <div className="mx-auto max-w-5xl px-4 pb-20 pt-8 sm:px-6 md:pt-12">
                <header className="flex flex-col gap-5 border-b border-slate-200 pb-6 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-center gap-4">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#fc2779]">
                            <span className="font-daciana text-2xl leading-none text-white">{initial}</span>
                        </div>
                        <div className="min-w-0">
                            <h1 className="truncate text-2xl font-black tracking-tight text-slate-900 md:text-3xl">
                                {profile?.full_name || "My Account"}
                            </h1>
                            <p className="truncate text-sm text-slate-500">{user.email}</p>
                            {memberSince && <p className="mt-0.5 text-xs text-slate-400">Member since {memberSince}</p>}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Link
                            href="/profile/notifications"
                            aria-label="Notifications"
                            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                        >
                            <Bell className="h-4 w-4" />
                            {unreadNotificationsCount > 0 && (
                                <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[#fc2779] px-1 text-center text-[10px] font-bold leading-4 text-white">
                                    {unreadNotificationsCount}
                                </span>
                            )}
                        </Link>
                        <Link
                            href="/profile/settings/edit"
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:border-slate-300"
                        >
                            <User className="h-3.5 w-3.5" />
                            Edit profile
                        </Link>
                        {profile?.is_admin && (
                            <Link
                                href="/admin"
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-black"
                            >
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Admin
                            </Link>
                        )}
                        <button
                            type="button"
                            onClick={() => setShowConfirm(true)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:border-rose-200 hover:text-rose-600"
                        >
                            <LogOut className="h-3.5 w-3.5" />
                            Sign Out
                        </button>
                    </div>
                </header>

                <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_250px] lg:items-start">
                    <main className="min-w-0 space-y-8">
                        {/* 2. Highlighted M Beauty Rewards Pass */}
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
                                    className="relative overflow-hidden rounded-2xl border border-pink-400/25 bg-gradient-to-br from-[#1f1219] via-[#2d1423] to-[#41172f] p-5 text-white shadow-md shadow-pink-950/15"
                                >
                                    <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#fc2779]/25 blur-2xl" />
                                    <div className="relative space-y-4">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center">
                                                    <Crown className="w-4 h-4 text-amber-300" />
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-pink-200/80">
                                                        M Beauty Rewards
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="rounded-full bg-white/15 border border-white/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
                                                {tierName}
                                            </span>
                                        </div>

                                        <div className="flex items-end justify-between gap-3">
                                            <div>
                                                <div className="flex items-baseline gap-1.5">
                                                    <span className="text-3xl font-black tracking-tight tabular-nums text-white">
                                                        {coinBalance.toLocaleString("en-IN")}
                                                    </span>
                                                    <span className="text-xs font-bold text-pink-200">M Coins</span>
                                                </div>
                                                <p className="text-[11px] text-white/75 mt-0.5">
                                                    {coinBalance > 0
                                                        ? `Worth ₹${coinBalance.toLocaleString("en-IN")} off at checkout`
                                                        : "Earn 1 M Coin per ₹100 · 1 Coin = ₹1 off"}
                                                </p>
                                            </div>
                                            <Link
                                                href="/rewards"
                                                className="inline-flex items-center gap-1 rounded-full bg-[#fc2779] px-3.5 py-2 text-[11px] font-bold text-white shadow-sm active:scale-95 transition-transform shrink-0"
                                            >
                                                Rewards
                                                <ChevronRight className="w-3.5 h-3.5" />
                                            </Link>
                                        </div>

                                        <div className="space-y-1.5 pt-1">
                                            <div className="flex items-center justify-between text-[10px] text-white/75">
                                                <span>
                                                    {nextTier
                                                        ? `Next tier: ${loyaltyTierLabel(nextTier.tier)}`
                                                        : "Top tier benefits unlocked"}
                                                </span>
                                                <span className="font-semibold text-amber-200">
                                                    {nextTier
                                                        ? `₹${awayAmount.toLocaleString("en-IN")} away`
                                                        : `₹${totalSpendNum.toLocaleString("en-IN")} spent`}
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-gradient-to-r from-[#fc2779] to-amber-300 transition-all"
                                                    style={{ width: `${progressPct}%` }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </section>
                            )
                        })()}

                        <section>
                            <div className="flex items-center justify-between gap-4 pb-3">
                                <h2 className="text-base font-semibold text-slate-900">Recent Orders</h2>
                                <Link href="/profile/orders" className="inline-flex items-center gap-0.5 text-xs font-medium text-[#fc2779] hover:opacity-80">
                                    View all <ChevronRight className="h-3.5 w-3.5" />
                                </Link>
                            </div>
                            {recentOrders.length > 0 ? (
                                <div className="divide-y divide-slate-200 border-y border-slate-200">
                                    {recentOrders.map((order: any) => {
                                        const cfg = statusCfg[order.status] || statusCfg.pending
                                        const date = new Date(order.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                                        const firstItem = order.order_items?.[0]
                                        const thumbUrl = firstItem?.product_id ? thumbMap[firstItem.product_id] : null
                                        return (
                                            <Link
                                                key={order.id}
                                                href={`/profile/orders/${order.id}`}
                                                className="flex items-center gap-3 py-3.5 hover:text-[#fc2779]"
                                            >
                                                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-md bg-slate-100">
                                                    {thumbUrl ? (
                                                        <img src={thumbUrl} alt={firstItem?.product_name || "Order item"} className="h-full w-full object-cover" />
                                                    ) : (
                                                        <div className="flex h-full w-full items-center justify-center">
                                                            <Package className="h-4 w-4 text-slate-300" />
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate text-sm font-medium text-slate-800">
                                                        {order.order_items?.map((item: any) => item.product_name).join(", ") || "Order"}
                                                    </p>
                                                    <p className="mt-0.5 text-xs text-slate-500">{date} · {formatPrice(Number(order.total))}</p>
                                                </div>
                                                <span className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-semibold ${cfg.bg} ${cfg.color}`}>
                                                    {cfg.label}
                                                </span>
                                                <ChevronRight className="hidden h-4 w-4 shrink-0 text-slate-300 sm:block" />
                                            </Link>
                                        )
                                    })}
                                </div>
                            ) : (
                                <div className="border-y border-slate-200 py-10 text-center">
                                    <Package className="mx-auto h-6 w-6 text-slate-300" />
                                    <p className="mt-2 text-sm text-slate-500">No orders yet</p>
                                    <Link href="/products" className="mt-3 inline-block text-xs font-medium text-[#fc2779] hover:opacity-80">
                                        Start shopping
                                    </Link>
                                </div>
                            )}
                        </section>

                        <div className="grid gap-6 md:grid-cols-2 md:items-start">
                            <WatchedStockAlerts initialAlerts={stockAlerts} />
                            <BeautyProfileCard initialProfile={beautyProfile} />
                        </div>

                        <section>
                            <div className="flex items-center justify-between gap-4 pb-3">
                                <div>
                                    <h2 className="text-base font-semibold text-slate-900">Gift Cards</h2>
                                    <p className="mt-0.5 text-xs text-slate-500">
                                        {giftCards.length > 0 ? `${giftCards.length} in your wallet` : "Send a gift or check your balance"}
                                    </p>
                                </div>
                                <Link href="/gift-cards" className="inline-flex h-8 shrink-0 items-center rounded-lg bg-[#fc2779] px-3 text-xs font-semibold text-white hover:bg-[#e01e68]">
                                    Buy gift card
                                </Link>
                            </div>

                            {giftCards.length === 0 ? (
                                <div className="border-y border-slate-200 py-10 text-center">
                                    <Gift className="mx-auto h-6 w-6 text-slate-300" />
                                    <p className="mt-2 text-sm text-slate-500">No gift cards yet</p>
                                </div>
                            ) : (
                                <div className="divide-y divide-slate-200 border-y border-slate-200">
                                    {giftCards.map((gc: any) => {
                                        const redemptions = gc.gift_card_redemptions || []
                                        const now = new Date()
                                        const expiry = gc.expires_at ? new Date(gc.expires_at) : null
                                        const daysLeft = expiry ? Math.ceil((expiry.getTime() - now.getTime()) / 86400000) : null
                                        const expiryColor = !expiry ? "text-slate-400"
                                            : daysLeft! < 0 ? "text-red-600"
                                            : daysLeft! <= 30 ? "text-amber-700"
                                            : "text-emerald-700"
                                        const status = giftStatusCfg[gc.status] || { color: "text-red-700", bg: "bg-red-50" }

                                        return (
                                            <details key={gc.id} className="group">
                                                <summary className="flex cursor-pointer list-none items-center gap-3 py-3.5 [&::-webkit-details-marker]:hidden">
                                                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-rose-50">
                                                        <Gift className="h-4 w-4 text-rose-500" />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="font-mono text-sm font-semibold tracking-wide text-slate-800">{gc.code}</span>
                                                            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${status.bg} ${status.color}`}>
                                                                {gc.status}
                                                            </span>
                                                        </div>
                                                        <p className="mt-0.5 text-xs text-slate-500">
                                                            <span className="font-semibold text-slate-800">{formatPrice(Number(gc.remaining_balance))}</span>
                                                            {" "}of {formatPrice(Number(gc.original_balance))} left
                                                        </p>
                                                    </div>
                                                    <div className="shrink-0 text-right">
                                                        <p className={`text-[11px] font-medium ${expiryColor}`}>
                                                            {expiry ? (daysLeft! < 0 ? "Expired" : daysLeft === 0 ? "Expires today" : `${daysLeft} days left`) : "No expiry"}
                                                        </p>
                                                        {redemptions.length > 0 && (
                                                            <p className="mt-0.5 text-[10px] text-slate-400">{redemptions.length} used</p>
                                                        )}
                                                    </div>
                                                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300 transition-transform group-open:rotate-90" />
                                                </summary>

                                                {redemptions.length > 0 ? (
                                                    <div className="space-y-2 pb-4 pl-12">
                                                        <p className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                                                            <History className="h-3 w-3" />
                                                            Redemption history
                                                        </p>
                                                        {redemptions.map((r: any, i: number) => {
                                                            const order = r.orders
                                                            const cfg = statusCfg[order?.status] || statusCfg.pending
                                                            const date = r.redeemed_at
                                                                ? new Date(r.redeemed_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })
                                                                : order?.created_at
                                                                    ? new Date(order.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })
                                                                    : ""
                                                            return (
                                                                <div key={i} className="rounded-lg bg-slate-50 px-3 py-2.5">
                                                                    <div className="flex items-center justify-between gap-3">
                                                                        <span className="text-xs font-semibold text-slate-800">{formatPrice(Number(r.amount))}</span>
                                                                        <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${cfg.bg} ${cfg.color}`}>
                                                                            {cfg.label}
                                                                        </span>
                                                                    </div>
                                                                    <div className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11px]">
                                                                        <span className="text-slate-400">Order</span>
                                                                        <span className="truncate text-right font-medium text-slate-700">
                                                                            #{order?.id ? order.id.toString().slice(-8).toUpperCase() : "—"}
                                                                        </span>
                                                                        <span className="text-slate-400">Used by</span>
                                                                        <span className="truncate text-right text-slate-700">{order?.user?.full_name || "—"}</span>
                                                                        <span className="text-slate-400">Date</span>
                                                                        <span className="text-right text-slate-700">{date || "—"}</span>
                                                                        <span className="text-slate-400">Order total</span>
                                                                        <span className="text-right font-medium text-slate-700">
                                                                            {order?.total != null ? formatPrice(Number(order.total)) : "—"}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                            )
                                                        })}
                                                    </div>
                                                ) : (
                                                    <p className="pb-4 pl-12 text-xs text-slate-400">Not redeemed yet</p>
                                                )}
                                            </details>
                                        )
                                    })}
                                </div>
                            )}
                        </section>
                    </main>

                    <aside className="space-y-8 lg:sticky lg:top-24">
                        <nav aria-label="Account shortcuts">
                            <p className="text-xs font-semibold text-slate-500">Account</p>
                            <div className="mt-3 space-y-1">
                                <Link href="/profile/orders" className="flex items-center justify-between py-2 text-sm text-slate-700 hover:text-[#fc2779]">
                                    <span className="flex items-center gap-2.5"><Package className="h-4 w-4 text-slate-400" /> Orders</span>
                                    <span className="text-xs text-slate-400">{ordersCount}</span>
                                </Link>
                                <Link href="/profile/wishlist" className="flex items-center justify-between py-2 text-sm text-slate-700 hover:text-[#fc2779]">
                                    <span className="flex items-center gap-2.5"><Heart className="h-4 w-4 text-slate-400" /> Wishlist</span>
                                    <span className="text-xs text-slate-400">{wishlistCount}</span>
                                </Link>
                                <Link href="/profile/addresses" className="flex items-center justify-between py-2 text-sm text-slate-700 hover:text-[#fc2779]">
                                    <span className="flex items-center gap-2.5"><MapPin className="h-4 w-4 text-slate-400" /> Addresses</span>
                                    <span className="text-xs text-slate-400">{addressesCount}</span>
                                </Link>
                            </div>
                        </nav>

                        <div className="border-t border-slate-200 pt-6">
                            <p className="text-xs font-semibold text-slate-500">More</p>
                            <div className="mt-3 space-y-1">
                                <Link href="/profile/invite" className="flex items-center justify-between py-2 text-sm text-slate-700 hover:text-[#fc2779]">
                                    <span className="flex items-center gap-2.5"><UserPlus className="h-4 w-4 text-slate-400" /> Invite &amp; earn</span>
                                    <span className="text-xs text-[#fc2779]">+100 coins</span>
                                </Link>
                                <Link href="/profile/notifications" className="flex items-center justify-between py-2 text-sm text-slate-700 hover:text-[#fc2779]">
                                    <span className="flex items-center gap-2.5"><Bell className="h-4 w-4 text-slate-400" /> Notifications</span>
                                    {unreadNotificationsCount > 0 ? (
                                        <span className="rounded-full bg-[#fc2779] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                                            {unreadNotificationsCount}
                                        </span>
                                    ) : (
                                        <ChevronRight className="h-4 w-4 text-slate-300" />
                                    )}
                                </Link>
                                <Link href="/profile/settings" className="flex items-center justify-between py-2 text-sm text-slate-700 hover:text-[#fc2779]">
                                    <span className="flex items-center gap-2.5"><Settings className="h-4 w-4 text-slate-400" /> Account settings</span>
                                    <ChevronRight className="h-4 w-4 text-slate-300" />
                                </Link>
                            </div>
                        </div>
                    </aside>
                </div>

                <footer className="mt-10 flex flex-col items-center gap-2">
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
