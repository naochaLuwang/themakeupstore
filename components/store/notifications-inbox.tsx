"use client"

import { useRef, useState, useTransition, type PointerEvent as ReactPointerEvent, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Bell, Coins, Gift, Megaphone, Package, Trash2, X } from "lucide-react"
import { dismissNotification, markNotificationsRead } from "@/app/actions/notifications"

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

function typeMeta(type: string) {
    switch (type) {
        case "order":
            return { label: "Order", Icon: Package }
        case "reward":
            return { label: "Rewards", Icon: Coins }
        case "promo":
            return { label: "Offer", Icon: Gift }
        case "broadcast":
            return { label: "Store", Icon: Megaphone }
        default:
            return { label: "Update", Icon: Bell }
    }
}

function SwipeRow({
    label,
    disabled,
    onDismiss,
    children,
}: {
    label: string
    disabled?: boolean
    onDismiss: () => void
    children: ReactNode
}) {
    const [offset, setOffset] = useState(0)
    const [isDragging, setIsDragging] = useState(false)
    const offsetRef = useRef(0)
    const startX = useRef(0)
    const startY = useRef(0)
    const dragging = useRef(false)
    const moved = useRef(false)

    const setDrag = (value: number) => {
        offsetRef.current = value
        setOffset(value)
    }

    const resetDrag = () => {
        dragging.current = false
        setIsDragging(false)
        setDrag(0)
    }

    const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (disabled || (event.pointerType === "mouse" && event.button !== 0)) return
        startX.current = event.clientX
        startY.current = event.clientY
        dragging.current = true
        setIsDragging(true)
        moved.current = false
    }

    const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (!dragging.current) return
        const dx = event.clientX - startX.current
        const dy = event.clientY - startY.current
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
            resetDrag()
            return
        }
        if (dx >= 0) {
            setDrag(0)
            return
        }
        moved.current = Math.abs(dx) > 6
        setDrag(Math.max(-96, dx))
    }

    const handlePointerEnd = () => {
        if (!dragging.current) return
        const shouldDismiss = offsetRef.current <= -64
        resetDrag()
        window.setTimeout(() => { moved.current = false }, 0)
        if (shouldDismiss) onDismiss()
    }

    return (
        <div className="group relative overflow-hidden bg-rose-600">
            <div className="absolute inset-y-0 right-0 flex w-24 flex-col items-center justify-center gap-1 text-white">
                <Trash2 className="h-4 w-4" />
                <span className="text-[11px] font-medium">Dismiss</span>
            </div>

            <div
                className="relative touch-pan-y bg-white will-change-transform"
                style={{
                    transform: `translateX(${offset}px)`,
                    transition: isDragging ? "none" : "transform 180ms ease",
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd}
                onPointerCancel={resetDrag}
                onClickCapture={(event) => {
                    if (!moved.current) return
                    event.preventDefault()
                    event.stopPropagation()
                    moved.current = false
                }}
            >
                {children}
                <button
                    type="button"
                    disabled={disabled}
                    onClick={onDismiss}
                    aria-label={`Dismiss ${label}`}
                    className="pointer-events-none absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white text-slate-400 opacity-0 shadow-sm ring-1 ring-slate-200 transition-all hover:text-rose-600 focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 disabled:opacity-40"
                >
                    <X className="h-3.5 w-3.5" />
                </button>
            </div>
        </div>
    )
}

export function NotificationsInbox({ initialNotifications }: { initialNotifications: UserNotificationItem[] }) {
    const [items, setItems] = useState<UserNotificationItem[]>(initialNotifications)
    const [view, setView] = useState<"all" | "unread">("all")
    const [isPending, startTransition] = useTransition()
    const [dismissingId, setDismissingId] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const router = useRouter()

    const unreadCount = items.filter((n) => !n.is_read).length
    const visibleItems = view === "unread" ? items.filter((n) => !n.is_read) : items

    const handleMarkAllRead = () => {
        if (unreadCount === 0 || isPending) return
        const previous = items
        setError(null)
        setItems((prev) => prev.map((n) => ({ ...n, is_read: true })))
        startTransition(async () => {
            const res = await markNotificationsRead()
            if (!res.ok) {
                setItems(previous)
                setError(res.error || "Could not mark notifications read")
                return
            }
            router.refresh()
        })
    }

    const handleMarkOneRead = (id: string) => {
        const target = items.find((n) => n.id === id)
        if (!target || target.is_read) return
        setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
        startTransition(async () => {
            await markNotificationsRead([id])
            router.refresh()
        })
    }

    const handleDismiss = (id: string) => {
        if (dismissingId || isPending) return
        const previous = items
        setError(null)
        setDismissingId(id)
        setItems((prev) => prev.filter((n) => n.id !== id))
        startTransition(async () => {
            const res = await dismissNotification(id)
            setDismissingId(null)
            if (!res.ok) {
                setItems(previous)
                setError(res.error || "Could not dismiss notification")
                return
            }
            router.refresh()
        })
    }

    return (
        <section className="flex h-[45vh] min-h-[40vh] max-h-[50vh] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="Notifications inbox">
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-4">
                <div className="flex gap-5">
                    {(["all", "unread"] as const).map((option) => (
                        <button
                            key={option}
                            type="button"
                            onClick={() => setView(option)}
                            className={`-mb-px border-b-2 py-3 text-sm font-medium transition-colors ${
                                view === option
                                    ? "border-[#fc2779] text-slate-900"
                                    : "border-transparent text-slate-500 hover:text-slate-900"
                            }`}
                        >
                            {option === "all" ? "All" : `Unread${unreadCount > 0 ? ` ${unreadCount}` : ""}`}
                        </button>
                    ))}
                </div>
                <div className="flex items-center gap-3">
                    <span className="hidden text-[11px] text-slate-400 sm:inline">Swipe left to dismiss</span>
                    {unreadCount > 0 && (
                        <button
                            type="button"
                            disabled={isPending}
                            onClick={handleMarkAllRead}
                            className="text-xs font-medium text-[#fc2779] transition-colors hover:text-[#d81f68] disabled:opacity-50"
                        >
                            Mark all read
                        </button>
                    )}
                </div>
            </div>

            {error && (
                <p role="alert" className="mx-4 mt-3 shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {error}
                </p>
            )}

            {visibleItems.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                    <Bell className="h-5 w-5 text-slate-300" />
                    <p className="mt-3 text-sm font-medium text-slate-700">
                        {items.length === 0 ? "No notifications yet" : "You're all caught up"}
                    </p>
                    <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                        {items.length === 0
                            ? "Order updates, M Coin bonuses, offers and store announcements will appear here."
                            : "There are no unread notifications right now."}
                    </p>
                </div>
            ) : (
                <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto overscroll-contain">
                    {visibleItems.map((item) => {
                        const { label, Icon } = typeMeta(item.type)
                        const rowClass = "block w-full px-4 py-4 text-left transition-colors hover:bg-slate-50"
                        const content = (
                            <div className="flex gap-3 pr-8">
                                <span
                                    aria-hidden
                                    className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${item.is_read ? "bg-transparent" : "bg-[#fc2779]"}`}
                                />
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-start justify-between gap-4">
                                        <h3 className={`text-sm leading-5 ${item.is_read ? "font-medium text-slate-700" : "font-semibold text-slate-900"}`}>
                                            {item.title}
                                        </h3>
                                        <span className="shrink-0 text-xs text-slate-400">
                                            {formatRelativeTime(item.created_at)}
                                        </span>
                                    </div>
                                    <p className={`mt-1 line-clamp-2 text-sm leading-5 ${item.is_read ? "text-slate-500" : "text-slate-600"}`}>
                                        {item.body}
                                    </p>
                                    <div className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-400">
                                        <Icon className="h-3 w-3" />
                                        <span>{label}</span>
                                    </div>
                                    {item.image_url && (
                                        <img
                                            src={item.image_url}
                                            alt=""
                                            className="mt-3 max-h-40 w-full rounded-lg border border-slate-100 object-cover"
                                        />
                                    )}
                                </div>
                            </div>
                        )

                        return (
                            <SwipeRow
                                key={item.id}
                                label={item.title}
                                disabled={isPending || dismissingId === item.id}
                                onDismiss={() => handleDismiss(item.id)}
                            >
                                {item.link_url ? (
                                    <Link
                                        href={item.link_url}
                                        onClick={() => handleMarkOneRead(item.id)}
                                        className={rowClass}
                                    >
                                        {content}
                                    </Link>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => handleMarkOneRead(item.id)}
                                        className={rowClass}
                                    >
                                        {content}
                                    </button>
                                )}
                            </SwipeRow>
                        )
                    })}
                </div>
            )}
        </section>
    )
}
