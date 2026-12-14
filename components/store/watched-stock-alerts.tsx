"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { BellRing, Check, ShoppingBag, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { useCart } from "@/components/store/use-cart"
import { removeMyStockAlert, type WatchedStockAlert } from "@/app/actions/stock-alerts"

export function WatchedStockAlerts({
    initialAlerts,
    manageHref,
    variant = "default",
}: {
    initialAlerts: WatchedStockAlert[]
    manageHref?: string
    variant?: "default" | "compact"
}) {
    const [alerts, setAlerts] = useState<WatchedStockAlert[]>(initialAlerts)
    const [pendingId, setPendingId] = useState<string | null>(null)
    const [addedMessage, setAddedMessage] = useState<string | null>(null)
    const [, startTransition] = useTransition()
    const addItem = useCart((state) => state.addItem)
    const cartItems = useCart((state) => state.items)

    const handleAdd = (alert: WatchedStockAlert) => {
        if (alert.stock <= 0) return
        addItem({
            id: alert.variantId,
            productId: alert.productId,
            variantId: alert.variantId,
            name: alert.productName,
            variantTitle: alert.variantTitle,
            price: alert.price,
            mrp: alert.price,
            originalPrice: alert.price,
            image: alert.imageUrl || "/placeholder.png",
            quantity: 1,
            stock: alert.stock,
            brand: alert.brand,
            categoryId: alert.categoryId || "",
            categoryIds: alert.categoryIds,
        })
        const msg = `Added ${alert.productName} (${alert.variantTitle}) to bag`
        setAddedMessage(msg)
        toast.success(msg)
    }

    const handleRemove = (alert: WatchedStockAlert) => {
        if (pendingId === alert.id) return
        const prev = alerts
        setPendingId(alert.id)
        setAlerts((list) => list.filter((row) => row.id !== alert.id))

        startTransition(async () => {
            const res = await removeMyStockAlert(alert.id)
            setPendingId(null)
            if (!res.ok) {
                setAlerts(prev)
                toast.error(res.error || "Could not remove restock alert")
                return
            }
            toast.success("Restock alert removed")
        })
    }

    return (
        <section
            aria-label="Restock watchlist"
            className={
                variant === "compact"
                    ? "min-w-0 overflow-hidden rounded-xl border border-slate-100 bg-white p-4 shadow-sm space-y-3"
                    : "min-w-0 overflow-hidden rounded-2xl border border-slate-100 bg-white p-6 shadow-sm space-y-4"
            }
        >
            <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-pink-50 text-[#fc2779] flex items-center justify-center shrink-0">
                        <BellRing className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                        <h2 className="truncate text-sm font-bold text-zinc-900">Restock Watchlist</h2>
                        <p className="truncate text-xs text-zinc-500">
                            {alerts.length > 0
                                ? `${alerts.length} watched shade${alerts.length === 1 ? "" : "s"}`
                                : "Alerts from Notify Me on sold-out shades"}
                        </p>
                    </div>
                </div>
                {manageHref && (
                    <Link
                        href={manageHref}
                        className="text-[11px] font-black text-[#fc2779] uppercase tracking-widest hover:opacity-80 shrink-0"
                    >
                        Manage
                    </Link>
                )}
            </div>

            {addedMessage && (
                <div
                    role="status"
                    className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"
                >
                    <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                        <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                        <span className="truncate">{addedMessage}</span>
                    </span>
                    <Link href="/cart" className="shrink-0 font-bold underline hover:text-emerald-950">
                        View bag
                    </Link>
                </div>
            )}

            {alerts.length === 0 ? (
                <p className="rounded-2xl bg-zinc-50 px-4 py-5 text-xs text-zinc-500 text-center">
                    No active restock alerts. Tap <span className="font-semibold text-zinc-700">Notify Me</span> on any sold-out item to track it here.
                </p>
            ) : (
                <div className="divide-y divide-zinc-100">
                    {alerts.map((alert) => {
                        const inStock = alert.stock > 0
                        const inBag = cartItems.some(
                            (item) =>
                                !item.is_gift &&
                                !item.is_bxgy_free &&
                                (item.variantId || item.id) === alert.variantId
                        )
                        return (
                            <div key={alert.id} className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                                <Link href={`/products/${alert.productId}`} className="flex items-center gap-3 min-w-0 flex-1 group">
                                    <div className="w-12 h-12 rounded-xl border border-zinc-100 bg-zinc-50 overflow-hidden shrink-0 flex items-center justify-center">
                                        {alert.imageUrl ? (
                                            <img
                                                src={alert.imageUrl}
                                                alt={alert.productName}
                                                className="w-full h-full object-cover"
                                            />
                                        ) : (
                                            <span className="text-xs font-bold text-zinc-400">
                                                {alert.productName.charAt(0).toUpperCase()}
                                            </span>
                                        )}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-zinc-900 truncate group-hover:text-[#fc2779]">
                                            {alert.productName}
                                        </p>
                                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-zinc-500">
                                            {alert.hexCode && (
                                                <span
                                                    className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                                                    style={{ backgroundColor: alert.hexCode }}
                                                />
                                            )}
                                            <span className="truncate">{alert.variantTitle}</span>
                                        </div>
                                        <span
                                            className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                                inStock
                                                    ? "bg-emerald-50 text-emerald-700"
                                                    : "bg-zinc-100 text-zinc-600"
                                            }`}
                                        >
                                            {inStock
                                                ? `In stock (${alert.stock})`
                                                : alert.isNotified
                                                ? "Notified · Sold out again"
                                                : "Waiting for restock"}
                                        </span>
                                    </div>
                                </Link>

                                <div className="flex items-center gap-1.5 shrink-0">
                                    {inBag ? (
                                        <Link
                                            href="/cart"
                                            className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                                        >
                                            <Check className="w-3 h-3" />
                                            In bag
                                        </Link>
                                    ) : (
                                        inStock && (
                                            <button
                                                type="button"
                                                onClick={() => handleAdd(alert)}
                                                className="inline-flex items-center gap-1 rounded-full bg-[#fc2779] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#e0226b]"
                                            >
                                                <ShoppingBag className="w-3 h-3" />
                                                Add
                                            </button>
                                        )
                                    )}
                                    <button
                                        type="button"
                                        disabled={pendingId === alert.id}
                                        onClick={() => handleRemove(alert)}
                                        aria-label={`Remove restock alert for ${alert.productName}`}
                                        className="w-8 h-8 rounded-full border border-zinc-200 flex items-center justify-center text-zinc-400 hover:text-red-600 hover:border-red-200 disabled:opacity-40"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}
        </section>
    )
}
