"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { Bell, CheckCheck, Coins, Gift, Megaphone, Package, Sparkles } from "lucide-react"
import { markNotificationsRead } from "@/app/actions/notifications"

export interface UserNotificationItem {
    id: string
    title: string
    body: string
    type: string
    link_url: string | null
    image_url: string | null
    is_read: boolean
    created_at: string
}

function formatRelativeTime(iso: string): string {
    const diffMs = Date.now() - Date.parse(iso)
    if (!Number.isFinite(diffMs) || diffMs < 60_000) return "Just now"
    const mins = Math.floor(diffMs / 60_000)
    if (mins < 60) return `${mins}m ago`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24) return `${hrs}h ago`
    const days = Math.floor(hrs / 24)
    if (days < 7) return `${days}d ago`
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
}

function typeBadge(type: string) {
    switch (type) {
        case "order":
            return { label: "Order", Icon: Package, cls: "bg-blue-50 text-blue-700" }
        case "reward":
            return { label: "Rewards", Icon: Coins, cls: "bg-amber-50 text-amber-700" }
        case "promo":
            return { label: "Offer", Icon: Gift, cls: "bg-pink-50 text-[#fc2779]" }
        case "broadcast":
            return { label: "Store", Icon: Megaphone, cls: "bg-purple-50 text-purple-700" }
        default:
            return { label: "Update", Icon: Sparkles, cls: "bg-slate-100 text-slate-600" }
    }
}

export function NotificationsInbox({ initialNotifications }: { initialNotifications: UserNotificationItem[] }) {
    const [items, setItems] = useState<UserNotificationItem[]>(initialNotifications)
    const [isPending, startTransition] = useTransition()
    const [markError, setMarkError] = useState<string | null>(null)

    const unreadCount = items.filter((n) => !n.is_read).length

    const handleMarkAllRead = () => {
        if (unreadCount === 0 || isPending) return
        setMarkError(null)
        setItems((prev) => prev.map((n) => ({ ...n, is_read: true })))
        startTransition(async () => {
            const res = await markNotificationsRead()
            if (!res.ok) {
                setMarkError(res.error || "Could not mark notifications read")
            }
        })
    }

    const handleMarkOneRead = (id: string) => {
        const target = items.find((n) => n.id === id)
        if (!target || target.is_read) return
        setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
        startTransition(async () => {
            await markNotificationsRead([id])
        })
    }

    return (
        <section className="space-y-4">
            {markError && (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
                    {markError}
                </p>
            )}
            <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-zinc-900">
                        Recent Updates
                    </h2>
                    {unreadCount > 0 && (
                        <span className="rounded-full bg-[#fc2779] px-2 py-0.5 text-[10px] font-bold text-white">
                            {unreadCount} new
                        </span>
                    )}
                </div>
                {unreadCount > 0 && (
                    <button
                        type="button"
                        disabled={isPending}
                        onClick={handleMarkAllRead}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#fc2779] hover:text-[#e0226b] disabled:opacity-50"
                    >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Mark all read
                    </button>
                )}
            </div>

            {items.length === 0 ? (
                <div className="rounded-3xl border border-zinc-100 bg-zinc-50/50 p-8 text-center">
                    <div className="w-11 h-11 rounded-2xl bg-pink-50 flex items-center justify-center mx-auto mb-3">
                        <Bell className="w-5 h-5 text-[#fc2779]" />
                    </div>
                    <p className="text-sm font-semibold text-zinc-800">No updates yet</p>
                    <p className="text-xs text-zinc-400 mt-1">
                        Order status updates, M Coin bonuses, and offers will appear here.
                    </p>
                </div>
            ) : (
                <div className="space-y-2.5">
                    {items.map((item) => {
                        const badge = typeBadge(item.type)
                        const Icon = badge.Icon
                        const cardClass = `block rounded-2xl border p-4 transition-colors ${
                            item.is_read
                                ? "border-zinc-100 bg-white hover:bg-zinc-50/70"
                                : "border-pink-200/80 bg-pink-50/35 hover:bg-pink-50/60"
                        }`
                        const content = (
                            <div className="flex items-start gap-3">
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${badge.cls}`}>
                                    <Icon className="w-4 h-4" />
                                </div>
                                <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                            {badge.label}
                                        </span>
                                        <span className="text-[10px] text-zinc-400 shrink-0">
                                            {formatRelativeTime(item.created_at)}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        {!item.is_read && <span className="w-2 h-2 rounded-full bg-[#fc2779] shrink-0" />}
                                        <h3 className="text-sm font-bold text-zinc-900 leading-snug">{item.title}</h3>
                                    </div>
                                    <p className="text-xs text-zinc-600 leading-relaxed">{item.body}</p>
                                    {item.image_url && (
                                        <img
                                            src={item.image_url}
                                            alt=""
                                            className="mt-2 w-full max-h-36 object-cover rounded-xl border border-zinc-100"
                                        />
                                    )}
                                </div>
                            </div>
                        )

                        return item.link_url ? (
                            <Link
                                key={item.id}
                                href={item.link_url}
                                onClick={() => handleMarkOneRead(item.id)}
                                className={cardClass}
                            >
                                {content}
                            </Link>
                        ) : (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => handleMarkOneRead(item.id)}
                                className={`${cardClass} w-full text-left`}
                            >
                                {content}
                            </button>
                        )
                    })}
                </div>
            )}
        </section>
    )
}
