"use client"

import * as React from "react"
import { useState, useEffect } from "react"
import { createClient } from "@/utils/supabase/client"
import { loyaltyTierLabel } from "@/lib/loyalty-tiers"
import type { BeautyProfileData } from "@/lib/beauty-profile"
import { BeautyProfileCard } from "@/components/store/beauty-profile-card"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { motion, useReducedMotion } from "framer-motion"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { toast } from "sonner"
import {
    ShoppingBag, Heart, MapPin, Settings,
    LogOut, ShieldCheck, Bell,
    Package, ChevronRight, User,
    MessageCircle, Info, FileText, RotateCcw,
    Gift, Clock, History, Award, Coins, Star, TrendingUp,
    X, Loader2, UserPlus,
} from "lucide-react"

function formatPrice(amount: number) {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount)
}

const statusCfg: Record<string, { label: string; color: string; bg: string }> = {
    pending: { label: "Pending", color: "text-amber-600", bg: "bg-amber-50" },
    confirmed: { label: "Confirmed", color: "text-blue-600", bg: "bg-blue-50" },
    processing: { label: "Processing", color: "text-blue-600", bg: "bg-blue-50" },
    shipped: { label: "Shipped", color: "text-purple-600", bg: "bg-purple-50" },
    out_for_delivery: { label: "Out for Delivery", color: "text-purple-600", bg: "bg-purple-50" },
    failed_delivery: { label: "Failed Delivery", color: "text-red-600", bg: "bg-red-50" },
    ready_for_pickup: { label: "Ready for Pickup", color: "text-teal-600", bg: "bg-teal-50" },
    no_show: { label: "No Show", color: "text-orange-600", bg: "bg-orange-50" },
    delivered: { label: "Delivered", color: "text-emerald-600", bg: "bg-emerald-50" },
    picked_up: { label: "Picked Up", color: "text-green-600", bg: "bg-green-50" },
    cancelled: { label: "Cancelled", color: "text-red-600", bg: "bg-red-50" },
}

export function ProfileContent({
    profile, user, ordersCount, wishlistCount, addressesCount, unreadNotificationsCount = 0, totalSpent, recentOrders, thumbMap, giftCards, loyaltyData, beautyProfile = null,
}: {
    profile: any
    user: { email: string; id: string }
    ordersCount: number
    wishlistCount: number
    addressesCount: number
    unreadNotificationsCount?: number
    totalSpent: number
    recentOrders: any[]
    thumbMap: Record<string, string>
    giftCards: any[]
    loyaltyData: any
    beautyProfile?: BeautyProfileData | null
}) {
    const [showConfirm, setShowConfirm] = useState(false)
    const [signingOut, setSigningOut] = useState(false)
    const [ready, setReady] = useState(false)
    const reduceMotion = useReducedMotion()
    const supabase = createClient()
    const router = useRouter()

    useEffect(() => {
        const t = setTimeout(() => setReady(true), 300)
        return () => clearTimeout(t)
    }, [])

    if (!user?.id) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[#F8F8F8]">
                <div className="text-center space-y-4">
                    <User className="w-12 h-12 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-500">Please sign in to view your profile</p>
                    <button onClick={() => router.push("/login")} className="px-6 py-3 bg-[#fc2779] text-white text-sm font-bold rounded-xl">
                        Sign In
                    </button>
                </div>
            </div>
        )
    }

    if (!ready) return (
        <div className="min-h-screen bg-[#F8F8F8] flex items-center justify-center">
            <div className="w-full max-w-lg mx-auto px-4 space-y-4 pt-12">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-slate-100 animate-pulse" />
                    <div className="space-y-1.5">
                        <div className="h-4 w-32 bg-slate-100 rounded animate-pulse" />
                        <div className="h-3 w-48 bg-slate-100 rounded animate-pulse" />
                    </div>
                </div>
                <div className="h-20 bg-slate-100 rounded-xl animate-pulse" />
                <div className="h-20 bg-slate-100 rounded-xl animate-pulse" />
                <div className="h-20 bg-slate-100 rounded-xl animate-pulse" />
            </div>
        </div>
    )

    const handleSignOut = async () => {
        if (signingOut) return
        setSigningOut(true)
        try {
            const { error } = await supabase.auth.signOut()
            if (error) throw error
            setShowConfirm(false)
            router.push("/login")
            router.refresh()
        } catch {
            toast.error("Could not sign out. Please try again.")
        } finally {
            setSigningOut(false)
        }
    }

    const initial = (profile?.full_name || user?.email?.[0] || "M")[0].toUpperCase()
    const memberSince = profile?.created_at
        ? new Date(profile.created_at).toLocaleDateString("en-US", { month: "long", year: "numeric" })
        : null

    return (
        <div className="min-h-screen bg-[#F8F8F8] antialiased selection:bg-pink-100">

            {/* ===== DESKTOP LAYOUT (lg+) ===== */}
            <div className="hidden lg:block">
                <div className="max-w-[1600px] mx-auto px-16 pt-12 pb-20">
                    {/* Page header */}
                    <div className="flex items-center justify-between mb-10">
                        <div>
                            <h1 className="text-3xl font-black tracking-tight text-slate-900">My Account</h1>
                            <p className="text-sm text-slate-500 mt-1.5">
                                Welcome back, {profile?.full_name?.split(" ")[0] || "friend"} — manage your orders, rewards and settings.
                            </p>
                        </div>
                        <div className="flex items-center gap-3">
                            {profile?.is_admin && (
                                <Link href="/admin"
                                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950 text-white text-xs font-black uppercase tracking-widest hover:opacity-90 transition-opacity"
                                >
                                    <ShieldCheck className="w-4 h-4" /> Admin
                                </Link>
                            )}
                            <motion.button
                                type="button"
                                whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                                onClick={() => setShowConfirm(true)}
                                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200/90 text-slate-700 text-xs font-semibold shadow-xs hover:border-rose-200 hover:bg-rose-50/60 hover:text-rose-600 transition-colors"
                            >
                                <LogOut className="w-4 h-4" /> Sign Out
                            </motion.button>
                        </div>
                    </div>

                    <div className="grid grid-cols-[280px_1fr] gap-10 items-start">
                        {/* Sidebar */}
                        <aside className="space-y-6 sticky top-28">
                            {/* Profile card */}
                            <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                                <div className="flex items-center gap-4">
                                    <div className="w-16 h-16 rounded-full bg-[#fc2779] flex items-center justify-center ring-4 ring-[#fc2779]/10 flex-shrink-0">
                                        <span className="font-daciana text-3xl text-white leading-none mt-1">{initial}</span>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-lg font-black tracking-tight text-slate-900 truncate">{profile?.full_name || "Customer"}</p>
                                        <p className="text-sm text-slate-400 truncate">{user?.email}</p>
                                        {memberSince && (
                                            <p className="text-xs text-slate-400 mt-1">Since {memberSince}</p>
                                        )}
                                    </div>
                                </div>
                                <div className="mt-6 pt-6 border-t border-slate-100">
                                    <Link href="/profile/settings/edit"
                                        className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:border-[#fc2779] hover:text-[#fc2779] transition-colors"
                                    >
                                        <User className="w-4 h-4" /> Edit Profile
                                    </Link>
                                </div>
                            </div>

                            {/* Nav */}
                            <nav className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm space-y-1">
                                <Link href="/profile/orders" className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition-colors">
                                    <Package className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-semibold text-slate-700">My Orders</span>
                                    {ordersCount > 0 && <span className="ml-auto text-[10px] font-black text-slate-400">{ordersCount}</span>}
                                </Link>
                                <Link href="/profile/wishlist" className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition-colors">
                                    <Heart className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-semibold text-slate-700">Wishlist</span>
                                    {wishlistCount > 0 && <span className="ml-auto text-[10px] font-black text-slate-400">{wishlistCount}</span>}
                                </Link>
                                <Link href="/profile/addresses" className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition-colors">
                                    <MapPin className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-semibold text-slate-700">Addresses</span>
                                    {addressesCount > 0 && <span className="ml-auto text-[10px] font-black text-slate-400">{addressesCount}</span>}
                                </Link>
                                <Link href="/rewards" className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition-colors">
                                    <Award className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-semibold text-slate-700">M Beauty Rewards</span>
                                </Link>
                                <Link href="/profile/invite" className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-pink-50/70 transition-colors">
                                    <UserPlus className="w-4 h-4 text-[#fc2779]" />
                                    <span className="text-sm font-semibold text-slate-700">Invite &amp; Earn</span>
                                    <span className="ml-auto text-[10px] font-bold text-[#fc2779]">100 Coins</span>
                                </Link>
                                <Link href="/gift-cards" className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition-colors">
                                    <Gift className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-semibold text-slate-700">Gift Cards</span>
                                </Link>
                                <div className="my-2 border-t border-slate-100" />
                                <Link href="/profile/notifications" className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition-colors">
                                    <Bell className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-semibold text-slate-700">Notifications</span>
                                    {unreadNotificationsCount > 0 && (
                                        <span className="ml-auto px-1.5 py-0.5 rounded-full bg-[#fc2779] text-[10px] font-bold text-white leading-none">
                                            {unreadNotificationsCount}
                                        </span>
                                    )}
                                </Link>
                                <Link href="/profile/settings" className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition-colors">
                                    <Settings className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-semibold text-slate-700">Account Settings</span>
                                </Link>
                                <Link href="/contact" className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition-colors">
                                    <MessageCircle className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-semibold text-slate-700">Contact Us</span>
                                </Link>
                                <div className="my-2 border-t border-slate-100" />
                                <Link href="/legal/return_policy" className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition-colors">
                                    <RotateCcw className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-semibold text-slate-700">Return Policy</span>
                                </Link>
                                <Link href="/legal/privacy_policy" className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition-colors">
                                    <FileText className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-semibold text-slate-700">Privacy Policy</span>
                                </Link>
                            </nav>
                        </aside>

                        {/* Main content */}
                        <main className="space-y-8 min-w-0">
                            {/* Stats */}
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
                                <Link href="/profile/orders" className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm hover:border-[#fc2779]/30 transition-colors">
                                    <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center mb-3">
                                        <Package className="w-5 h-5 text-[#fc2779]" />
                                    </div>
                                    <p className="text-2xl font-black tracking-tight text-slate-900">{ordersCount}</p>
                                    <p className="text-xs font-semibold text-slate-400 mt-0.5">Total Orders</p>
                                </Link>
                                <Link href="/profile/wishlist" className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm hover:border-[#fc2779]/30 transition-colors">
                                    <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center mb-3">
                                        <Heart className="w-5 h-5 text-[#fc2779]" />
                                    </div>
                                    <p className="text-2xl font-black tracking-tight text-slate-900">{wishlistCount}</p>
                                    <p className="text-xs font-semibold text-slate-400 mt-0.5">Wishlist Items</p>
                                </Link>
                                <Link href="/rewards" className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm hover:border-[#fc2779]/30 transition-colors">
                                    <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center mb-3">
                                        <Award className="w-5 h-5 text-amber-500" />
                                    </div>
                                    <p className="text-2xl font-black tracking-tight text-slate-900">{loyaltyData?.points?.balance ?? 0}</p>
                                    <p className="text-xs font-semibold text-slate-400 mt-0.5">Reward Coins</p>
                                </Link>
                                <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                                    <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center mb-3">
                                        <TrendingUp className="w-5 h-5 text-emerald-500" />
                                    </div>
                                    <p className="text-2xl font-black tracking-tight text-slate-900">₹{Number(totalSpent || 0).toLocaleString("en-IN")}</p>
                                    <p className="text-xs font-semibold text-slate-400 mt-0.5">Total Spent</p>
                                </div>
                            </div>

                            {/* Recent Orders */}
                            <BeautyProfileCard initialProfile={beautyProfile} />

                            <section className="rounded-2xl border border-slate-100 bg-white shadow-sm overflow-hidden">
                                <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
                                    <div className="flex items-center gap-2.5">
                                        <Package className="w-4 h-4 text-slate-400" />
                                        <h2 className="text-base font-black tracking-tight text-slate-900">Recent Orders</h2>
                                    </div>
                                    <Link href="/profile/orders" className="flex items-center gap-1 text-xs font-black text-[#fc2779] uppercase tracking-widest hover:opacity-80">
                                        View All <ChevronRight className="w-3.5 h-3.5" />
                                    </Link>
                                </div>
                                {recentOrders.length > 0 ? (
                                    <div className="divide-y divide-slate-50">
                                        {recentOrders.map((order: any) => {
                                            const cfg = statusCfg[order.status] || statusCfg.pending
                                            const date = new Date(order.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                                            const firstItem = order.order_items?.[0]
                                            const thumbUrl = firstItem?.product_id ? thumbMap[firstItem.product_id] : null
                                            return (
                                                <Link key={order.id} href={`/profile/orders/${order.id}`}
                                                    className="flex items-center gap-4 px-6 py-4 hover:bg-slate-50/60 transition-colors"
                                                >
                                                    <div className="w-12 h-12 rounded-xl bg-slate-50 flex-shrink-0 overflow-hidden">
                                                        {thumbUrl ? (
                                                            <img src={thumbUrl} alt={order.order_items?.[0]?.product_name || "Order item"} className="w-full h-full object-cover" />
                                                        ) : (
                                                            <div className="w-full h-full flex items-center justify-center">
                                                                <Package className="w-5 h-5 text-slate-300" />
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-sm font-semibold text-slate-800 truncate">
                                                            {order.order_items?.map((i: any) => i.product_name).join(", ") || "Order"}
                                                        </p>
                                                        <p className="text-xs text-slate-400 mt-0.5">
                                                            {date} · <span className="font-semibold text-slate-500">₹{Number(order.total).toLocaleString("en-IN")}</span>
                                                        </p>
                                                    </div>
                                                    <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded-md ${cfg.bg} ${cfg.color}`}>
                                                        {cfg.label}
                                                    </span>
                                                    <ChevronRight className="w-4 h-4 text-slate-300" />
                                                </Link>
                                            )
                                        })}
                                    </div>
                                ) : (
                                    <div className="px-6 py-12 text-center">
                                        <Package className="w-8 h-8 text-slate-200 mx-auto mb-2" />
                                        <p className="text-sm font-medium text-slate-400">No orders yet</p>
                                        <Link href="/products" className="text-xs font-black text-[#fc2779] uppercase tracking-widest mt-2 inline-block">
                                            Start Shopping
                                        </Link>
                                    </div>
                                )}
                            </section>

                            {/* Gift Cards + Coupons */}
                            <div className="grid grid-cols-2 gap-6">
                                {/* Gift Cards */}
                                <section className="rounded-2xl border border-slate-100 bg-white shadow-sm overflow-hidden">
                                    <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
                                        <div className="flex items-center gap-2.5">
                                            <Gift className="w-4 h-4 text-slate-400" />
                                            <h2 className="text-base font-black tracking-tight text-slate-900">Gift Cards</h2>
                                        </div>
                                        <Link href="/gift-cards" className="text-xs font-black text-white bg-[#fc2779] rounded-lg px-3 py-1.5 uppercase tracking-widest hover:opacity-90">
                                            Buy Gift Card
                                        </Link>
                                    </div>
                                    {giftCards.length > 0 ? (
                                        <div className="divide-y divide-slate-50">
                                            {giftCards.map((gc: any) => {
                                                const now = new Date()
                                                const expiry = gc.expires_at ? new Date(gc.expires_at) : null
                                                const daysLeft = expiry ? Math.ceil((expiry.getTime() - now.getTime()) / 86400000) : null
                                                const expiryColor = !expiry ? "text-slate-400"
                                                    : daysLeft! < 0 ? "text-red-500"
                                                    : daysLeft! <= 30 ? "text-amber-600"
                                                    : "text-emerald-600"
                                                return (
                                                    <div key={gc.id} className="flex items-center gap-3 px-6 py-4">
                                                        <div className="w-9 h-9 rounded-lg bg-rose-50 flex items-center justify-center flex-shrink-0">
                                                            <Gift className="w-4 h-4 text-rose-400" />
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-mono text-sm font-bold text-slate-800 tracking-wider">{gc.code}</span>
                                                                <span className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                                                                    gc.status === "active" ? "bg-emerald-50 text-emerald-700"
                                                                    : gc.status === "redeemed" ? "bg-blue-50 text-blue-700"
                                                                    : gc.status === "expired" ? "bg-slate-100 text-slate-500"
                                                                    : "bg-red-50 text-red-700"
                                                                }`}>
                                                                    {gc.status}
                                                                </span>
                                                            </div>
                                                            <div className="flex items-center gap-2 mt-0.5">
                                                                <span className="text-sm font-semibold text-slate-900">{formatPrice(Number(gc.remaining_balance))}</span>
                                                                <span className="text-xs text-slate-400">/ {formatPrice(Number(gc.original_balance))}</span>
                                                                {expiry && (
                                                                    <span className={`text-xs ${expiryColor}`}>
                                                                        · {daysLeft! < 0 ? "Expired" : `${daysLeft} days left`}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    ) : (
                                        <div className="px-6 py-10 text-center">
                                            <Gift className="w-7 h-7 text-slate-200 mx-auto mb-2" />
                                            <p className="text-sm font-medium text-slate-400">No gift cards</p>
                                        </div>
                                    )}
                                </section>
                            </div>
                        </main>
                    </div>

                    {/* Footer */}
                    <div className="flex flex-col items-center gap-2 pt-16">
                        <div className="w-8 h-px bg-slate-200" />
                        <p className="text-[10px] font-black text-slate-300 uppercase tracking-[0.3em]">The Makeup Store Wangkhei</p>
                    </div>
                </div>
            </div>

            {/* ===== MOBILE LAYOUT (unchanged) ===== */}
            <div className="lg:hidden">
            <div className="max-w-lg mx-auto px-4 pt-12 pb-24">
                <div className="space-y-4">
                    {/* Profile Card */}
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-[#fc2779] flex items-center justify-center ring-2 ring-[#fc2779]/20 flex-shrink-0">
                            <span className="font-daciana text-lg text-white leading-none mt-0.5">{initial}</span>
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-base font-black tracking-tight text-slate-900 truncate">
                                {profile?.full_name || "Customer"}
                            </h1>
                            <p className="text-[11px] text-slate-400 truncate">{user?.email || ""}</p>
                        </div>
                        <Link
                            href="/profile/settings/edit"
                            className="ml-auto w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center flex-shrink-0 active:bg-slate-50 transition-colors"
                        >
                            <User className="w-3.5 h-3.5 text-slate-400" />
                        </Link>
                    </div>

                    {/* Summary Row */}
                    <div className="rounded-xl border border-slate-100 bg-white shadow-sm">
                        <div className="flex divide-x divide-slate-100">
                            <Link href="/profile/orders" className="flex-1 flex flex-col items-center py-3 gap-0.5 active:bg-slate-50 transition-colors">
                                <p className="text-lg font-black tracking-tight text-slate-900">{ordersCount}</p>
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Orders</p>
                            </Link>
                            <Link href="/profile/wishlist" className="flex-1 flex flex-col items-center py-3 gap-0.5 active:bg-slate-50 transition-colors">
                                <p className="text-lg font-black tracking-tight text-slate-900">{wishlistCount}</p>
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Wishlist</p>
                            </Link>
                            <div className="flex-1 flex flex-col items-center py-3 gap-0.5">
                                <p className="text-lg font-black tracking-tight text-slate-900">{formatPrice(totalSpent)}</p>
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Spent</p>
                            </div>
                        </div>
                        {memberSince && (
                            <div className="border-t border-slate-50 py-2 text-center">
                                <p className="text-[8px] font-bold text-slate-300 uppercase tracking-widest">Member since {memberSince}</p>
                            </div>
                        )}
                    </div>

                    {/* M Beauty Rewards */}
                    {loyaltyData?.points && (
                        <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
                            <Link href="/rewards" className="flex items-center gap-3 px-4 py-3.5 active:bg-slate-50 transition-colors">
                                <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center flex-shrink-0">
                                    <Award className="w-5 h-5 text-amber-500" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                        <p className="text-sm font-bold text-slate-800">M Beauty Rewards</p>
                                        <span className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                                            loyaltyData.points.tier === "gold" ? "bg-amber-50 text-amber-700"
                                            : loyaltyData.points.tier === "silver" ? "bg-slate-100 text-slate-600"
                                            : "bg-orange-50 text-orange-700"
                                        }`}>
                                            {loyaltyTierLabel(loyaltyData.points.tier)}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-3 mt-1">
                                        <div className="flex items-center gap-1">
                                            <Coins className="w-3 h-3 text-amber-500" />
                                            <span className="text-xs font-black text-amber-600">{loyaltyData.points.balance}</span>
                                            <span className="text-[9px] text-slate-400">coins</span>
                                        </div>
                                        <span className="text-[9px] text-slate-300">·</span>
                                        <span className="text-[9px] text-slate-400">
                                            ₹{loyaltyData.totalSpend.toLocaleString("en-IN")} spent
                                        </span>
                                    </div>
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                            </Link>
                            {loyaltyData.nextTier && (
                                <div className="px-4 pb-3.5">
                                    <div className="flex items-center justify-between mb-1">
                                        <span className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">
                                            Next: {loyaltyTierLabel(loyaltyData.nextTier.tier)}
                                        </span>
                                        <span className="text-[8px] font-bold text-slate-400">
                                            ₹{Math.max(0, loyaltyData.nextTier.minSpend - loyaltyData.totalSpend).toLocaleString("en-IN")} away
                                        </span>
                                    </div>
                                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-amber-400 transition-all"
                                            style={{
                                                width: `${Math.min(100, (loyaltyData.totalSpend / loyaltyData.nextTier.minSpend) * 100)}%`,
                                            }}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Invite & Earn */}
                    <BeautyProfileCard initialProfile={beautyProfile} variant="compact" />

                    <Link
                        href="/profile/invite"
                        className="flex items-center gap-3 rounded-xl border border-pink-100 bg-white px-4 py-3.5 shadow-sm active:scale-[0.99] transition-transform"
                    >
                        <div className="w-10 h-10 rounded-full bg-pink-50 flex items-center justify-center flex-shrink-0">
                            <UserPlus className="w-4 h-4 text-[#fc2779]" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-slate-800">Invite &amp; Earn</p>
                            <p className="text-[10px] text-slate-500 mt-0.5">Give ₹200 off, earn 100 M Coins</p>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                    </Link>

                    {/* Recent Orders */}
                    <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
                        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-50">
                            <div className="flex items-center gap-2">
                                <Package className="w-3.5 h-3.5 text-slate-400" />
                                <h2 className="text-xs font-black tracking-tight text-slate-800">Recent Orders</h2>
                            </div>
                            <Link href="/profile/orders" className="flex items-center gap-0.5 text-[9px] font-black text-[#fc2779] uppercase tracking-widest">
                                View All
                                <ChevronRight className="w-3 h-3" />
                            </Link>
                        </div>
                        {recentOrders.length > 0 ? (
                            <div className="divide-y divide-slate-50">
                                {recentOrders.map((order: any) => {
                                    const cfg = statusCfg[order.status] || statusCfg.pending
                                    const date = new Date(order.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })
                                    const firstItem = order.order_items?.[0]
                                    const thumbUrl = firstItem?.product_id ? thumbMap[firstItem.product_id] : null
                                    return (
                                        <Link key={order.id} href={`/profile/orders/${order.id}`}
                                            className="flex items-center gap-2.5 px-4 py-2.5 active:bg-slate-50 transition-colors"
                                        >
                                            <div className="w-8 h-8 rounded-lg bg-slate-50 flex-shrink-0 overflow-hidden">
                                                {thumbUrl ? (
                                                    <img src={thumbUrl} alt={order.order_items?.[0]?.product_name || "Order item"} className="w-full h-full object-cover" />
                                                ) : (
                                                    <div className="w-full h-full flex items-center justify-center">
                                                        <Package className="w-3.5 h-3.5 text-slate-300" />
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-xs font-semibold text-slate-800 truncate leading-tight">
                                                    {order.order_items?.map((i: any) => i.product_name).join(", ") || "Order"}
                                                </p>
                                                <div className="flex items-center gap-1.5 mt-0.5">
                                                    <span className="text-[10px] text-slate-400">{date}</span>
                                                    <span className="text-[9px] text-slate-200">·</span>
                                                    <span className="text-[10px] font-semibold text-slate-500">₹{Number(order.total).toLocaleString("en-IN")}</span>
                                                </div>
                                            </div>
                                            <span className={`text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${cfg.bg} ${cfg.color}`}>
                                                {cfg.label}
                                            </span>
                                        </Link>
                                    )
                                })}
                            </div>
                        ) : (
                            <div className="px-4 py-6 text-center">
                                <Package className="w-6 h-6 text-slate-200 mx-auto mb-1.5" />
                                <p className="text-xs font-medium text-slate-400">No orders yet</p>
                                <Link href="/products" className="text-[9px] font-black text-[#fc2779] uppercase tracking-widest mt-1.5 inline-block">
                                    Start Shopping
                                </Link>
                            </div>
                        )}
                    </div>

                    {/* Preview Cards */}
                    <Link href="/profile/wishlist"
                        className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white p-4 shadow-sm active:scale-[0.99] transition-transform"
                    >
                        <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center flex-shrink-0">
                            <Heart className="w-4 h-4 text-slate-400" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-slate-800">Wishlist</p>
                            <p className="text-[10px] text-slate-400 mt-0.5">Items you have saved</p>
                        </div>
                        <span className="text-xs font-black text-[#fc2779]">{wishlistCount}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                    </Link>

                    <Link href="/profile/addresses"
                        className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white p-4 shadow-sm active:scale-[0.99] transition-transform"
                    >
                        <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center flex-shrink-0">
                            <MapPin className="w-4 h-4 text-slate-400" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-slate-800">Saved Addresses</p>
                            <p className="text-[10px] text-slate-400 mt-0.5">Manage your delivery addresses</p>
                        </div>
                        <span className="text-xs font-black text-[#fc2779]">{addressesCount}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                    </Link>

                    {/* Gift Cards */}
                    <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
                        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-50">
                            <div className="flex items-center gap-2">
                                <Gift className="w-3.5 h-3.5 text-slate-400" />
                                <h2 className="text-xs font-black tracking-tight text-slate-800">Gift Cards</h2>
                            </div>
                            <div className="flex items-center gap-2">
                                {giftCards.length > 0 && (
                                    <span className="text-[9px] font-black text-[#fc2779]">{giftCards.length}</span>
                                )}
                                <Link href="/gift-cards"
                                    className="text-[9px] font-black text-white bg-[#fc2779] rounded-lg px-2.5 py-1.5 uppercase tracking-widest active:scale-95 transition-transform"
                                >
                                    Buy Gift Card
                                </Link>
                            </div>
                        </div>
                            <div className="divide-y divide-slate-50">
                                {giftCards.map((gc: any) => {
                                    const redemptions = gc.gift_card_redemptions || []
                                    const redeemedTotal = redemptions.reduce((s: number, r: any) => s + Number(r.amount), 0)
                                    const now = new Date()
                                    const expiry = gc.expires_at ? new Date(gc.expires_at) : null
                                    const daysLeft = expiry ? Math.ceil((expiry.getTime() - now.getTime()) / 86400000) : null
                                    const expiryColor = !expiry ? "text-slate-400"
                                        : daysLeft! < 0 ? "text-red-500"
                                        : daysLeft! <= 30 ? "text-amber-600"
                                        : "text-emerald-600"

                                    return (
                                        <details key={gc.id} className="group">
                                            <summary className="flex items-center gap-3 px-4 py-3 active:bg-slate-50 transition-colors cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                                                <div className="w-8 h-8 rounded-lg bg-rose-50 flex items-center justify-center flex-shrink-0">
                                                    <Gift className="w-4 h-4 text-rose-400" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-mono text-xs font-bold text-slate-800 tracking-wider">{gc.code}</span>
                                                        <span className={`text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                                                            gc.status === "active" ? "bg-emerald-50 text-emerald-700"
                                                            : gc.status === "redeemed" ? "bg-blue-50 text-blue-700"
                                                            : gc.status === "expired" ? "bg-slate-100 text-slate-500"
                                                            : "bg-red-50 text-red-700"
                                                        }`}>
                                                            {gc.status}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2 mt-0.5">
                                                        <span className="text-xs font-semibold text-slate-900">{formatPrice(Number(gc.remaining_balance))}</span>
                                                        <span className="text-[9px] text-slate-400">/ {formatPrice(Number(gc.original_balance))}</span>
                                                    </div>
                                                </div>
                                                <div className="text-right flex-shrink-0">
                                                    <p className={`text-[9px] font-bold ${expiryColor}`}>
                                                        {expiry ? `${daysLeft! < 0 ? "Overdue" : daysLeft === 0 ? "Today" : `${daysLeft}d`}` : "—"}
                                                    </p>
                                                    {redemptions.length > 0 && (
                                                        <p className="text-[8px] text-slate-400 mt-0.5">{redemptions.length} used</p>
                                                    )}
                                                </div>
                                                <ChevronRight className="w-3 h-3 text-slate-300 transition-transform group-open:rotate-90" />
                                            </summary>
                                            {redemptions.length > 0 && (
                                                <div className="px-4 pb-3 space-y-2">
                                                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1 pt-1">
                                                        <History className="w-3 h-3" />
                                                        Redemption History
                                                    </p>
                                                    {redemptions.map((r: any, i: number) => {
                                                        const order = r.orders
                                                        const user = order?.user
                                                        const date = order?.created_at
                                                            ? new Date(order.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })
                                                            : ""
                                                        const statusCfg_l = statusCfg[order?.status] || statusCfg.pending
                                                        return (
                                                            <div key={i} className="rounded-lg bg-slate-50 p-3 space-y-1.5">
                                                                <div className="flex items-center justify-between">
                                                                    <span className="text-xs font-bold text-slate-900">{formatPrice(Number(r.amount))}</span>
                                                                    <span className={`text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${statusCfg_l.bg} ${statusCfg_l.color}`}>
                                                                        {statusCfg_l.label}
                                                                    </span>
                                                                </div>
                                                                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
                                                                    <span className="text-slate-400">Order</span>
                                                                    <span className="font-semibold text-slate-800 text-right">
                                                                        #{order?.id ? order.id.toString().slice(-8).toUpperCase() : "—"}
                                                                    </span>
                                                                    <span className="text-slate-400">Used by</span>
                                                                    <span className="font-medium text-slate-800 text-right truncate">
                                                                        {user?.full_name || "—"}
                                                                    </span>
                                                                    <span className="text-slate-400">Date</span>
                                                                    <span className="text-slate-600 text-right">{r.redeemed_at ? new Date(r.redeemed_at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : date}</span>
                                                                    <span className="text-slate-400">Total</span>
                                                                    <span className="font-semibold text-slate-800 text-right">
                                                                        {order?.total != null ? formatPrice(Number(order.total)) : "—"}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        )
                                                    })}
                                                </div>
                                            )}
                                            {redemptions.length === 0 && (
                                                <div className="px-4 pb-3">
                                                    <p className="text-[10px] text-slate-400 italic">Not yet redeemed</p>
                                                </div>
                                            )}
                                        </details>
                                    )
                                })}
                            </div>
                        </div>

                    {/* Settings & Support */}
                    <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-50">
                            <p className="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em]">Settings & Support</p>
                        </div>
                        <div className="divide-y divide-slate-50">
                            <Link href="/profile/notifications"
                                className="flex items-center justify-between px-4 py-3 active:bg-slate-50 transition-colors"
                            >
                                <div className="flex items-center gap-3">
                                    <Bell className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-medium text-slate-700">Notifications</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    {unreadNotificationsCount > 0 && (
                                        <span className="px-1.5 py-0.5 rounded-full bg-[#fc2779] text-[10px] font-bold text-white leading-none">
                                            {unreadNotificationsCount}
                                        </span>
                                    )}
                                    <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                                </div>
                            </Link>
                            <Link href="/profile/settings"
                                className="flex items-center justify-between px-4 py-3 active:bg-slate-50 transition-colors"
                            >
                                <div className="flex items-center gap-3">
                                    <Settings className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-medium text-slate-700">Account Settings</span>
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                            </Link>
                            <Link href="/contact"
                                className="flex items-center justify-between px-4 py-3 active:bg-slate-50 transition-colors"
                            >
                                <div className="flex items-center gap-3">
                                    <MessageCircle className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-medium text-slate-700">Contact Us</span>
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                            </Link>
                            <Link href="/about-us"
                                className="flex items-center justify-between px-4 py-3 active:bg-slate-50 transition-colors"
                            >
                                <div className="flex items-center gap-3">
                                    <Info className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-medium text-slate-700">About Us</span>
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                            </Link>
                            <Link href="/legal/return_policy"
                                className="flex items-center justify-between px-4 py-3 active:bg-slate-50 transition-colors"
                            >
                                <div className="flex items-center gap-3">
                                    <RotateCcw className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-medium text-slate-700">Return Policy</span>
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                            </Link>
                            <Link href="/legal/privacy_policy"
                                className="flex items-center justify-between px-4 py-3 active:bg-slate-50 transition-colors"
                            >
                                <div className="flex items-center gap-3">
                                    <FileText className="w-4 h-4 text-slate-400" />
                                    <span className="text-sm font-medium text-slate-700">Privacy Policy</span>
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                            </Link>
                        </div>
                    </div>

                    {/* Admin + Sign Out */}
                    <div className="pt-2 space-y-2">
                        {profile?.is_admin && (
                            <Link href="/admin"
                                className="flex items-center justify-center gap-2 py-3 bg-slate-950 rounded-xl active:scale-[0.98] transition-transform"
                            >
                                <ShieldCheck className="w-3 h-3 text-white" />
                                <span className="text-[8px] font-black text-white uppercase tracking-widest">Admin Dashboard</span>
                            </Link>
                        )}
                        <motion.button
                            type="button"
                            whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                            onClick={() => setShowConfirm(true)}
                            className="w-full h-12 rounded-2xl bg-white border border-rose-200/70 shadow-xs text-rose-600 hover:bg-rose-50/50 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                        >
                            <LogOut className="w-4 h-4" />
                            <span>Sign Out</span>
                        </motion.button>
                    </div>

                    {/* Footer */}
                    <div className="flex flex-col items-center gap-1.5 pt-4 pb-4">
                        <div className="w-6 h-px bg-slate-200" />
                        <p className="text-[8px] font-black text-slate-300 uppercase tracking-[0.3em]">The Makeup Store Wangkhei</p>
                    </div>
                </div>
            </div>
            </div>

            {/* Sign Out Confirmation */}
            <Dialog open={showConfirm} onOpenChange={(open) => { if (!open && !signingOut) setShowConfirm(false) }}>
                <DialogContent
                    showCloseButton={false}
                    className="top-auto bottom-[calc(0.75rem+env(safe-area-inset-bottom))] translate-y-0 sm:top-[50%] sm:bottom-auto sm:translate-y-[-50%] w-[calc(100%-1.5rem)] max-w-[390px] border-0 bg-transparent p-0 shadow-none overflow-visible gap-0 data-[state=open]:animate-none data-[state=closed]:animate-none"
                >
                    <motion.div
                        initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 24 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 30, mass: 0.8 }}
                        className="rounded-3xl border border-pink-100/80 bg-white shadow-2xl overflow-hidden"
                    >
                        <div className="relative bg-gradient-to-b from-pink-50/80 via-pink-50/30 to-white px-5 pt-5 pb-4">
                            <button
                                type="button"
                                disabled={signingOut}
                                onClick={() => setShowConfirm(false)}
                                aria-label="Close sign out confirmation"
                                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/90 border border-slate-200/80 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-white transition-colors disabled:opacity-50"
                            >
                                <X className="w-4 h-4" />
                            </button>
                            <div className="flex items-center gap-3 pr-8">
                                <motion.div
                                    initial={reduceMotion ? false : { scale: 0.7, rotate: -14, opacity: 0 }}
                                    animate={{ scale: 1, rotate: reduceMotion ? 0 : [0, -10, 6, -3, 0], opacity: 1 }}
                                    transition={reduceMotion ? { duration: 0 } : { duration: 0.45, delay: 0.06, ease: "easeOut" }}
                                    className="w-10 h-10 rounded-2xl bg-[#fc2779]/10 border border-[#fc2779]/20 flex items-center justify-center shrink-0"
                                >
                                    <LogOut className="w-4 h-4 text-[#fc2779]" />
                                </motion.div>
                                <DialogHeader className="text-left gap-0.5">
                                    <DialogTitle className="text-base font-bold text-slate-900 tracking-tight">
                                        Sign out?
                                    </DialogTitle>
                                    <DialogDescription className="text-xs text-slate-500">
                                        Your bag and wishlist will stay saved for when you return.
                                    </DialogDescription>
                                </DialogHeader>
                            </div>
                        </div>

                        <div className="px-5 pb-5">
                            <motion.div
                                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={reduceMotion ? { duration: 0 } : { duration: 0.22, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
                                className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3"
                            >
                                <div className="w-10 h-10 rounded-full bg-[#fc2779] flex items-center justify-center text-white font-daciana text-lg shrink-0">
                                    {initial}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-slate-900 truncate">
                                        {profile?.full_name || "Signed in shopper"}
                                    </p>
                                    {user?.email && (
                                        <p className="text-xs text-slate-500 truncate">{user.email}</p>
                                    )}
                                </div>
                            </motion.div>

                            <div className="mt-4 grid grid-cols-2 gap-2.5">
                                <motion.button
                                    type="button"
                                    disabled={signingOut}
                                    whileTap={reduceMotion || signingOut ? undefined : { scale: 0.97 }}
                                    onClick={() => setShowConfirm(false)}
                                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-60"
                                >
                                    Stay Signed In
                                </motion.button>
                                <motion.button
                                    type="button"
                                    disabled={signingOut}
                                    whileTap={reduceMotion || signingOut ? undefined : { scale: 0.97 }}
                                    onClick={() => { void handleSignOut() }}
                                    className="h-11 rounded-xl bg-[#fc2779] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#e01e68] shadow-sm shadow-[#fc2779]/25 transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                                >
                                    {signingOut ? (
                                        <>
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            <span>Signing out...</span>
                                        </>
                                    ) : (
                                        <span>Sign Out</span>
                                    )}
                                </motion.button>
                            </div>
                        </div>
                    </motion.div>
                </DialogContent>
            </Dialog>
        </div>
    )
}
