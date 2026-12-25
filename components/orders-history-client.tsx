"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { createClient } from "@/utils/supabase/client"
import { ChevronLeft, ShoppingBag, ImageIcon, RotateCw, Loader2, Store, FileText } from "lucide-react"
import { motion } from "framer-motion"
import { useCart } from "@/components/store/use-cart"
import { getReorderCartItems } from "@/app/actions/reorder"

const statusVariant: Record<string, { label: string; color: string }> = {
    pending:          { label: "PENDING",           color: "bg-amber-50 text-amber-600 border-amber-200" },
    confirmed:        { label: "CONFIRMED",         color: "bg-blue-50 text-blue-600 border-blue-200" },
    packed:           { label: "PACKED",           color: "bg-indigo-50 text-indigo-600 border-indigo-200" },
    shipped:          { label: "SHIPPED",           color: "bg-sky-50 text-sky-600 border-sky-200" },
    out_for_delivery: { label: "OUT FOR DELIVERY",  color: "bg-purple-50 text-purple-600 border-purple-200" },
    failed_delivery:  { label: "FAILED DELIVERY",   color: "bg-red-50 text-red-500 border-red-200" },
    ready_for_pickup: { label: "READY FOR PICKUP",  color: "bg-teal-50 text-teal-600 border-teal-200" },
    no_show:          { label: "NO SHOW",           color: "bg-orange-50 text-orange-600 border-orange-200" },
    delivered:        { label: "DELIVERED",         color: "bg-emerald-50 text-emerald-600 border-emerald-200" },
    picked_up:        { label: "PICKED UP",         color: "bg-green-50 text-green-600 border-green-200" },
    cancelled:        { label: "CANCELLED",         color: "bg-red-50 text-red-500 border-red-200" },
    return_requested: { label: "RETURN REQUESTED",  color: "bg-purple-50 text-purple-600 border-purple-200" },
    return_approved:  { label: "RETURN APPROVED",   color: "bg-sky-50 text-sky-600 border-sky-200" },
    return_refunded:  { label: "REFUNDED",          color: "bg-blue-50 text-blue-600 border-blue-200" },
    return_rejected:  { label: "RETURN REJECTED",   color: "bg-orange-50 text-orange-600 border-orange-200" },
}

function getDeliveryLine(order: any, fallbackMap: Record<string, string>): string | null {
    if (order.status === 'ready_for_pickup') return 'Ready for pickup at Wangkhei Store (9 AM – 6 PM)'
    if (order.status === 'picked_up') return 'Picked up at Wangkhei Store'
    if (order.order_type === 'pickup' && ['pending', 'confirmed', 'packed'].includes(order.status)) {
        return 'Store Pickup · Preparing at Wangkhei Store (~2 hrs)'
    }
    if (['shipped', 'out_for_delivery'].includes(order.status)) return 'Out for delivery'
    if (order.status === 'delivered') {
        if (order.delivered_at) {
            const d = new Date(order.delivered_at)
            return `Delivered on ${d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}`
        }
        return 'Delivered'
    }
    const addr = order.shipping_address as any
    if (!addr) return null
    const deliveryLabel = addr.delivery_label || fallbackMap[order.id] || ""
    if (!deliveryLabel) return null
    const baseDate = order.shipped_at ? new Date(order.shipped_at) : new Date(order.created_at)
    const prefix = 'Arriving by'
    if (/FRI\/SAT/i.test(deliveryLabel)) {
        const d = new Date(baseDate)
        const currentDay = d.getDay()
        let diff = 6 - currentDay
        if (diff <= 0) diff += 7
        d.setDate(d.getDate() + diff)
        return `${prefix} ${d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}`
    }
    if (/same\s*day/i.test(deliveryLabel)) {
        const d = new Date(baseDate)
        return `${prefix} ${d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}`
    }
    const match = deliveryLabel.match(/(\d+)\s*-\s*(\d+)/)
    if (match) {
        const days = parseInt(match[2], 10)
        const d = new Date(baseDate)
        d.setDate(d.getDate() + days)
        return `${prefix} ${d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}`
    }
    return `${prefix} — ${deliveryLabel}`
}

function formatDate(dateStr: string) {
    const d = new Date(dateStr)
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export interface StorePurchaseRow {
    id: string
    sale_no: string
    location_name: string
    status: string
    grand_total: number
    paid_total: number
    due_total: number
    returned_total: number
    discount_total?: number
    bill_discount_amount?: number
    extra_charge_amount?: number
    extra_charge_label?: string | null
    gst_total?: number
    coins_earned?: number
    tenders: Array<{ method: string; amount: number }>
    items: Array<{
        sku?: string | null
        barcode?: string | null
        product_name: string
        variant_name?: string | null
        qty: number
        unit_price: number
        discount_amount?: number
        line_total: number
        image_url?: string | null
    }>
    purchased_at: string
}

function StorePurchaseCard({ sale, idx }: { sale: StorePurchaseRow; idx: number }) {
    const items = Array.isArray(sale.items) ? sale.items : []
    const previewItems = items.slice(0, 3)
    const remainder = Math.max(0, items.length - 3)
    const isVoided = sale.status === "voided"
    const grossSubtotal = items.reduce(
        (sum, item) => sum + Number(item.unit_price || 0) * Number(item.qty || 0),
        0,
    )
    const effectiveDiscountTotal =
        Number(sale.discount_total || 0) > 0
            ? Number(sale.discount_total)
            : Math.max(
                  0,
                  grossSubtotal + Number(sale.extra_charge_amount || 0) - Number(sale.grand_total || 0),
              )
    const paymentLabel =
        (sale.tenders || []).length > 0
            ? sale.tenders.map((t) => `${t.method} ₹${Math.round(Number(t.amount))}`).join(" • ")
            : "IN-STORE"

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.03 }}
        >
            <div className="flex items-center justify-between mb-2 px-1">
                <p className="text-[10px] font-semibold text-slate-400 tracking-wider">
                    Bill No: {sale.sale_no}
                </p>
                <p className="text-[10px] font-semibold text-slate-400">
                    {formatDate(sale.purchased_at)}
                </p>
            </div>

            <Link
                href={`/profile/orders/store/${sale.id}`}
                className="block bg-white rounded-[1.25rem] border border-slate-100 hover:border-pink-100 hover:shadow-sm transition-all overflow-hidden"
            >
                <div className="p-4">
                    <div className="flex items-center justify-between mb-3 gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span
                                className={`text-[8px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full border ${
                                    isVoided
                                        ? "bg-red-50 text-red-500 border-red-200"
                                        : "bg-emerald-50 text-emerald-600 border-emerald-200"
                                }`}
                            >
                                {isVoided ? "VOIDED" : "COMPLETED"}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-pink-50 text-[#fc2779] border border-pink-100">
                                <Store className="w-2.5 h-2.5" /> {sale.location_name}
                            </span>
                            {effectiveDiscountTotal > 0 && !isVoided && (
                                <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-100">
                                    Saved ₹{Math.round(effectiveDiscountTotal)}
                                </span>
                            )}
                            {Number(sale.coins_earned || 0) > 0 && !isVoided && (
                                <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/70">
                                    +{sale.coins_earned} mCoins
                                </span>
                            )}
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700">
                            <FileText className="w-3 h-3 text-[#fc2779]" />
                            Invoice
                        </span>
                    </div>

                    <div className="space-y-2 mb-3">
                        {previewItems.map((item, i) => (
                            <div key={i} className="flex items-center gap-2.5">
                                {item.image_url ? (
                                    <img
                                        src={item.image_url}
                                        alt={item.product_name || "Store item"}
                                        className="w-10 h-10 rounded-lg object-cover bg-slate-50"
                                    />
                                ) : (
                                    <div className="w-10 h-10 rounded-lg bg-pink-50/70 flex items-center justify-center shrink-0">
                                        <ShoppingBag className="w-4 h-4 text-[#fc2779]/70" />
                                    </div>
                                )}
                                <div className="flex-1 min-w-0">
                                    <p className="text-xs font-medium text-slate-800 truncate">
                                        {item.product_name}
                                        {item.variant_name && item.variant_name !== item.product_name
                                            ? ` · ${item.variant_name}`
                                            : ""}
                                    </p>
                                    <p className="text-[10px] font-semibold text-slate-400">
                                        ×{item.qty}
                                        {item.barcode ? ` · ${item.barcode}` : item.sku ? ` · ${item.sku}` : ""}
                                        {(() => {
                                            const disc =
                                                Number(item.discount_amount || 0) > 0
                                                    ? Number(item.discount_amount)
                                                    : Math.max(
                                                          0,
                                                          Number(item.unit_price || 0) * Number(item.qty || 0) -
                                                              Number(item.line_total || 0),
                                                      )
                                            return disc > 0 ? (
                                                <span className="ml-1.5 text-emerald-600">
                                                    · −₹{Math.round(disc)} off
                                                </span>
                                            ) : null
                                        })()}
                                    </p>
                                </div>
                                <span className="text-xs font-semibold text-slate-700 tabular-nums shrink-0">
                                    ₹{Math.round(Number(item.line_total))}
                                </span>
                            </div>
                        ))}
                        {remainder > 0 && (
                            <p className="text-xs font-semibold text-slate-400 ml-12">
                                +{remainder} more item{remainder > 1 ? "s" : ""}
                            </p>
                        )}
                    </div>

                    <div className="flex items-center justify-between pt-2.5 border-t border-slate-50 gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider min-w-0">
                            <span className="truncate">{paymentLabel}</span>
                            <span className="text-slate-200">•</span>
                            {Number(sale.due_total) > 0 ? (
                                <span className="text-amber-600">
                                    ₹{Math.round(Number(sale.due_total))} due
                                </span>
                            ) : Number(sale.returned_total) > 0 ? (
                                <span className="text-sky-600">
                                    ₹{Math.round(Number(sale.returned_total))} returned
                                </span>
                            ) : (
                                <span className="text-emerald-600">paid</span>
                            )}
                        </div>
                        <span className="text-base font-black text-slate-900 shrink-0 tabular-nums">
                            ₹{Math.round(Number(sale.grand_total))}
                        </span>
                    </div>
                </div>
            </Link>
        </motion.div>
    )
}

export default function OrdersHistoryClient({
    initialOrders,
    initialStorePurchases = [],
}: {
    initialOrders: any[]
    initialStorePurchases?: StorePurchaseRow[]
}) {
    const [orders, setOrders] = useState(() => {
        const priority = ["pending", "approved", "refunded", "rejected"]
        return initialOrders.map(o => {
            const returns: any[] = (o as any).return_requests || []
            const best = returns.filter(r => r.status).sort(
                (a: any, b: any) => priority.indexOf(a.status) - priority.indexOf(b.status)
            )[0]
            return { ...o, return_status: best?.status || null }
        })
    })
    const [fallbackLabels, setFallbackLabels] = useState<Record<string, string>>({})
    const [activeFilter, setActiveFilter] = useState<"all" | "active" | "pickup" | "delivered" | "returns" | "store">("all")
    const [reorderingId, setReorderingId] = useState<string | null>(null)
    const [orderNotice, setOrderNotice] = useState<{ type: "error" | "info" | "success"; text: string } | null>(null)
    const router = useRouter()
    const supabase = createClient()

    // Refresh orders when user returns to the tab (admin may have updated status)
    const fetchLatestOrders = useCallback(async () => {
        const supabase = createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return
        const { data } = await supabase
            .from("orders")
            .select(`
                id, created_at, status, order_type, total, payment_status, payment_method,
                shipping_address, delivered_at,
                return_requests (status),
                order_items (id, product_id, product_name, variant_title, quantity, unit_price)
            `)
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
        if (data) {
            const priority = ["pending", "approved", "refunded", "rejected"]
            setOrders(data.map((o: any) => {
                const returns: any[] = (o as any).return_requests || []
                const best = returns.filter(r => r.status).sort(
                    (a: any, b: any) => priority.indexOf(a.status) - priority.indexOf(b.status)
                )[0]
                return { ...o, return_status: best?.status || null }
            }))
        }
    }, [])

    useEffect(() => {
        const onVisible = () => { if (document.visibilityState === 'visible') fetchLatestOrders() }
        const onFocus = () => fetchLatestOrders()
        document.addEventListener('visibilitychange', onVisible)
        window.addEventListener('focus', onFocus)
        return () => {
            document.removeEventListener('visibilitychange', onVisible)
            window.removeEventListener('focus', onFocus)
        }
    }, [fetchLatestOrders])

    // Realtime subscription for live order status updates
    useEffect(() => {
        const channel = supabase
            .channel('orders-live')
            .on('postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'orders' },
                () => fetchLatestOrders()
            )
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    }, [fetchLatestOrders])

    // Fallback delivery labels
    useEffect(() => {
        const missing = orders.filter(o => {
            const addr = o.shipping_address as any
            return addr?.pincode && !addr?.delivery_label
        })
        if (missing.length === 0) return
        ;(async () => {
            const map: Record<string, string> = {}
            for (const o of missing) {
                const pincode = (o.shipping_address as any).pincode
                if (!pincode) continue
                const { data: zone } = await supabase
                    .from("shipping_zones")
                    .select("id")
                    .eq("pincode", pincode)
                    .maybeSingle()
                if (zone) {
                    const { data: methods } = await supabase
                        .from("shipping_methods")
                        .select("delivery_time_label")
                        .eq("zone_id", zone.id)
                        .eq("is_active", true)
                        .order("price", { ascending: true })
                        .limit(1)
                    if (methods?.length) map[o.id] = methods[0].delivery_time_label
                }
            }
            setFallbackLabels(map)
        })()
    }, [])

    function getStatusConfig(order: any) {
        if (order.status === "delivered" && order.return_status) {
            const key = `return_${order.return_status}` as keyof typeof statusVariant
            return statusVariant[key] || statusVariant.delivered
        }
        return statusVariant[order.status] || statusVariant.pending
    }

    const filteredOrders = useMemo(() => {
        if (activeFilter === "all") return orders
        if (activeFilter === "pickup") {
            return orders.filter((o) => o.order_type === "pickup" || o.status === "ready_for_pickup" || o.status === "picked_up")
        }
        if (activeFilter === "active") {
            return orders.filter((o) => ["pending", "confirmed", "packed", "shipped", "out_for_delivery", "ready_for_pickup"].includes(o.status))
        }
        if (activeFilter === "delivered") {
            return orders.filter((o) => ["delivered", "picked_up"].includes(o.status))
        }
        return orders.filter((o) => Boolean(o.return_status) || String(o.status || "").startsWith("return_"))
    }, [orders, activeFilter])

    const handleReorder = async (e: React.MouseEvent, orderId: string) => {
        e.preventDefault()
        e.stopPropagation()
        if (reorderingId) return
        setOrderNotice(null)
        setReorderingId(orderId)
        try {
            const res = await getReorderCartItems(orderId)
            if (!res.ok) {
                setOrderNotice({ type: "error", text: res.error })
                return
            }
            if (res.items.length === 0) {
                setOrderNotice({ type: "info", text: "Items from this order are currently out of stock" })
                return
            }
            const addItem = useCart.getState().addItem
            for (const cartPayload of res.items) {
                addItem(cartPayload)
            }
            if (res.skippedNames.length > 0) {
                setOrderNotice({ type: "info", text: `Added ${res.items.length} item(s) to bag (${res.skippedNames.length} unavailable skipped)` })
            }
            useCart.getState().openDrawer()
        } catch {
            setOrderNotice({ type: "error", text: "Could not reorder right now" })
        } finally {
            setReorderingId(null)
        }
    }

    return (
        <div className="min-h-screen bg-[#F8F8F8] pb-12">
            {/* HEADER */}
            <div className="bg-white border-b border-slate-100">
                <div className="max-w-3xl mx-auto px-6 h-16 flex items-center gap-4">
                    <button
                        onClick={() => router.push('/profile')}
                        className="w-10 h-10 rounded-full bg-[#F8F8F8] flex items-center justify-center hover:bg-slate-200 transition-all"
                    >
                        <ChevronLeft className="w-5 h-5 text-slate-700" />
                    </button>
                    <h1 className="text-xl font-black tracking-tight text-slate-900">
                        My Orders
                    </h1>
                </div>
                {(orders.length > 0 || initialStorePurchases.length > 0) && (
                    <div className="max-w-3xl mx-auto px-6 pb-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
                        {([
                            { id: "all", label: "All" },
                            { id: "active", label: "Active" },
                            { id: "pickup", label: "Store Pickup" },
                            { id: "delivered", label: "Delivered" },
                            { id: "returns", label: "Returns" },
                            { id: "store", label: `Store Purchases (${initialStorePurchases.length})` },
                        ] as const).map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveFilter(tab.id)}
                                className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 border transition-colors ${
                                    activeFilter === tab.id
                                        ? "bg-slate-900 text-white border-slate-900"
                                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* LIST */}
            <div className="max-w-3xl mx-auto px-6 pt-6">
                {orderNotice && (
                    <div
                        role="status"
                        className={`mb-4 rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
                            orderNotice.type === "error"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                    >
                        <span>{orderNotice.text}</span>
                        <button type="button" onClick={() => setOrderNotice(null)} aria-label="Dismiss notice" className="opacity-60 hover:opacity-100">×</button>
                    </div>
                )}
                {activeFilter === "store" ? (
                    initialStorePurchases.length > 0 ? (
                        <div className="space-y-4">
                            {initialStorePurchases.map((sale, idx) => (
                                <StorePurchaseCard key={sale.id} sale={sale} idx={idx} />
                            ))}
                        </div>
                    ) : (
                        <div className="rounded-2xl border border-slate-100 bg-white p-10 text-center">
                            <Store className="mx-auto h-8 w-8 text-slate-300" />
                            <p className="mt-3 text-sm font-bold text-slate-900">No in-store purchases yet</p>
                            <p className="mt-1 text-xs text-slate-500">
                                Bills linked to your phone or MWallet at our store will appear here.
                            </p>
                        </div>
                    )
                ) : activeFilter === "all" && (filteredOrders.length > 0 || initialStorePurchases.length > 0) ? (
                    <div className="space-y-4">
                        {[
                            ...filteredOrders.map((o) => ({
                                kind: "online" as const,
                                at: String(o.created_at),
                                order: o,
                            })),
                            ...initialStorePurchases.map((s) => ({
                                kind: "store" as const,
                                at: String(s.purchased_at),
                                sale: s,
                            })),
                        ]
                            .sort((a, b) => b.at.localeCompare(a.at))
                            .map((entry, idx) => {
                                if (entry.kind === "store") {
                                    return (
                                        <StorePurchaseCard
                                            key={`store-${entry.sale.id}`}
                                            sale={entry.sale}
                                            idx={idx}
                                        />
                                    )
                                }
                                const order = entry.order
                                const config = getStatusConfig(order)
                                const deliveryLine =
                                    order.status !== "cancelled"
                                        ? getDeliveryLine(order, fallbackLabels)
                                        : null
                                const items = order.order_items || []
                                const previewItems = items.slice(0, 3)
                                const remainder = items.length - 3

                                return (
                                    <motion.div
                                        key={`online-${order.id}`}
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: idx * 0.03 }}
                                    >
                                        {deliveryLine && (
                                            <p className="text-sm font-semibold text-emerald-600 mb-1.5 ml-1">
                                                {deliveryLine}
                                            </p>
                                        )}
                                        <div className="flex items-center justify-between mb-2 px-1">
                                            <p className="text-[10px] font-semibold text-slate-400 tracking-wider">
                                                Order No: MUS-{order.id.toUpperCase()}
                                            </p>
                                            <p className="text-[10px] font-semibold text-slate-400">
                                                {formatDate(order.created_at)}
                                            </p>
                                        </div>
                                        <Link
                                            href={`/profile/orders/${order.id}`}
                                            className="block bg-white rounded-[1.25rem] border border-slate-100 hover:border-pink-100 hover:shadow-sm transition-all overflow-hidden"
                                        >
                                            <div className="p-4">
                                                <div className="flex items-center justify-between mb-3 gap-2">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className={`text-[8px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full border ${config.color}`}>
                                                            {config.label}
                                                        </span>
                                                        {order.order_type === "pickup" && (
                                                            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md bg-stone-100 text-slate-700 border border-stone-200">
                                                                <Store className="w-2.5 h-2.5" /> Store Pickup
                                                            </span>
                                                        )}
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={reorderingId === order.id}
                                                        onClick={(e) => { void handleReorder(e, order.id) }}
                                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-[#fc2779] hover:text-[#fc2779] transition-colors disabled:opacity-50"
                                                    >
                                                        {reorderingId === order.id ? (
                                                            <Loader2 className="w-3 h-3 animate-spin" />
                                                        ) : (
                                                            <RotateCw className="w-3 h-3" />
                                                        )}
                                                        Buy Again
                                                    </button>
                                                </div>
                                                <div className="space-y-2 mb-3">
                                                    {previewItems.map((oi: any) => (
                                                        <div key={oi.id} className="flex items-center gap-2.5">
                                                            {oi.image_url ? (
                                                                <img
                                                                    src={oi.image_url}
                                                                    alt={oi.product_name || "Order item"}
                                                                    className="w-10 h-10 rounded-lg object-cover bg-slate-50"
                                                                />
                                                            ) : (
                                                                <div className="w-10 h-10 rounded-lg bg-slate-50 flex items-center justify-center">
                                                                    <ImageIcon className="w-4 h-4 text-slate-300" />
                                                                </div>
                                                            )}
                                                            <div className="flex-1 min-w-0">
                                                                <p className="text-xs font-medium text-slate-800 truncate">
                                                                    {oi.product_name}
                                                                </p>
                                                                <p className="text-[10px] font-semibold text-slate-400">
                                                                    ×{oi.quantity}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    ))}
                                                    {remainder > 0 && (
                                                        <p className="text-xs font-semibold text-slate-400 ml-12">
                                                            +{remainder} more item{remainder > 1 ? "s" : ""}
                                                        </p>
                                                    )}
                                                </div>
                                                <div className="flex items-center justify-between pt-2.5 border-t border-slate-50">
                                                    <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                                                        <span>{order.payment_method}</span>
                                                        <span className="text-slate-200">•</span>
                                                        <span className={order.payment_status === "paid" ? "text-emerald-600" : "text-amber-600"}>
                                                            {order.payment_status}
                                                        </span>
                                                    </div>
                                                    <span className="text-base font-black text-slate-900">
                                                        ₹{Math.round(Number(order.total))}
                                                    </span>
                                                </div>
                                            </div>
                                        </Link>
                                    </motion.div>
                                )
                            })}
                    </div>
                ) : filteredOrders.length > 0 ? (
                    <div className="space-y-4">
                        {filteredOrders.map((order, idx) => {
                            const config = getStatusConfig(order)
                            const deliveryLine = order.status !== 'cancelled' ? getDeliveryLine(order, fallbackLabels) : null
                            const items = order.order_items || []
                            const previewItems = items.slice(0, 3)
                            const remainder = items.length - 3

                            return (
                                <motion.div
                                    key={order.id}
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: idx * 0.03 }}
                                >
                                    {/* DELIVERY LINE */}
                                    {deliveryLine && (
                                        <p className="text-sm font-semibold text-emerald-600 mb-1.5 ml-1">
                                            {deliveryLine}
                                        </p>
                                    )}

                                    {/* ORDER NO + DATE */}
                                    <div className="flex items-center justify-between mb-2 px-1">
                                        <p className="text-[10px] font-semibold text-slate-400 tracking-wider">
                                            Order No: MUS-{order.id.toUpperCase()}
                                        </p>
                                        <p className="text-[10px] font-semibold text-slate-400">
                                            {formatDate(order.created_at)}
                                        </p>
                                    </div>

                                    {/* ORDER CARD */}
                                    <Link
                                        href={`/profile/orders/${order.id}`}
                                        className="block bg-white rounded-[1.25rem] border border-slate-100 hover:border-pink-100 hover:shadow-sm transition-all overflow-hidden"
                                    >
                                        <div className="p-4">
                                            {/* STATUS TOP */}
                                            <div className="flex items-center justify-between mb-3 gap-2">
                                                <div className="flex items-center gap-1.5">
                                                    <span className={`text-[8px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full border ${config.color}`}>
                                                        {config.label}
                                                    </span>
                                                    {order.order_type === "pickup" && (
                                                        <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md bg-stone-100 text-slate-700 border border-stone-200">
                                                            <Store className="w-2.5 h-2.5" /> Store Pickup
                                                        </span>
                                                    )}
                                                </div>
                                                <button
                                                    type="button"
                                                    disabled={reorderingId === order.id}
                                                    onClick={(e) => { void handleReorder(e, order.id) }}
                                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-[#fc2779] hover:text-[#fc2779] transition-colors disabled:opacity-50"
                                                >
                                                    {reorderingId === order.id ? (
                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                    ) : (
                                                        <RotateCw className="w-3 h-3" />
                                                    )}
                                                    Buy Again
                                                </button>
                                            </div>

                                            {/* ITEMS PREVIEW */}
                                            <div className="space-y-2 mb-3">
                                                {previewItems.map((oi: any) => (
                                                    <div key={oi.id} className="flex items-center gap-2.5">
                                                        {oi.image_url ? (
                                                            <img
                                                                src={oi.image_url}
alt={oi.product_name || "Order item"}
                                                            className="w-10 h-10 rounded-lg object-cover bg-slate-50"
                                                        />
                                                        ) : (
                                                            <div className="w-10 h-10 rounded-lg bg-slate-50 flex items-center justify-center">
                                                                <ImageIcon className="w-4 h-4 text-slate-300" />
                                                            </div>
                                                        )}
                                                        <div className="flex-1 min-w-0">
                                                            <p className="text-xs font-medium text-slate-800 truncate">
                                                                {oi.product_name}
                                                            </p>
                                                            <p className="text-[10px] font-semibold text-slate-400">
                                                                ×{oi.quantity}
                                                            </p>
                                                        </div>
                                                    </div>
                                                ))}
                                                {remainder > 0 && (
                                                    <p className="text-xs font-semibold text-slate-400 ml-12">
                                                        +{remainder} more item{remainder > 1 ? 's' : ''}
                                                    </p>
                                                )}
                                            </div>

                                            {/* FOOTER */}
                                            <div className="flex items-center justify-between pt-2.5 border-t border-slate-50">
                                                <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                                                    <span>{order.payment_method}</span>
                                                    <span className="text-slate-200">•</span>
                                                    <span className={order.payment_status === 'paid' ? 'text-emerald-600' : 'text-amber-600'}>
                                                        {order.payment_status}
                                                    </span>
                                                </div>
                                                <span className="text-base font-black text-slate-900">
                                                    ₹{Math.round(Number(order.total))}
                                                </span>
                                            </div>
                                        </div>
                                    </Link>
                                </motion.div>
                            )
                        })}
                    </div>
                ) : (
                    /* EMPTY STATE */
                    <div className="flex flex-col items-center justify-center py-28">
                        <div className="w-20 h-20 rounded-full bg-white flex items-center justify-center mb-6 shadow-sm border border-slate-100">
                            <ShoppingBag className="w-9 h-9 text-slate-200" />
                        </div>
                        <h1 className="text-2xl font-black tracking-tight text-slate-900 text-center mb-2">
                            {orders.length > 0 ? "No matching orders" : "No orders yet"}
                        </h1>
                        <p className="text-sm text-slate-400 text-center max-w-[280px] leading-relaxed">
                            {orders.length > 0 ? "Try switching to a different status filter." : "Your order history will appear here"}
                        </p>
                    </div>
                )}
            </div>
        </div>
    )
}
