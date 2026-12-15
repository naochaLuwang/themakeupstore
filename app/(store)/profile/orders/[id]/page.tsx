"use client"

import { useEffect, useState, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import Link from "next/link"
import { createClient } from "@/utils/supabase/client"
import { ArrowLeft, Package, Clock, Truck, CheckCircle2, RefreshCw, XCircle, Store, MapPin, Star, CreditCard, Sparkles } from "lucide-react"
import { useCart } from "@/components/store/use-cart"
import { orderDiscounts } from "@/lib/order-discounts"
import { classifyOrderPromo, resolveOrderBxgyLabel, type OrderPromoMeta } from "@/lib/order-promo-label"
import { cancelOrderAndRestoreStock } from "@/app/actions/orders"
import { getCustomerOrderPromoMeta } from "@/app/actions/order-promo"
import { STORE_DIRECTIONS_URL } from "@/lib/store-info"
import { loadRazorpayCheckout } from "@/lib/razorpay-checkout"
import { COD_PREPAID_BONUS_COINS, isEligibleForCodPrepaid } from "@/lib/cod-prepaid"

const STEP_MAP: Record<string, number> = {
  pending: 0, confirmed: 0,
  packed: 1,
  shipped: 2, out_for_delivery: 2, failed_delivery: 2,
  delivered: 3, picked_up: 3,
}

const PICKUP_STEP_MAP: Record<string, number> = {
  pending: 0, confirmed: 0,
  packed: 1,
  ready_for_pickup: 2, no_show: 2,
  picked_up: 3,
}

const deliverySteps = [
    { id: "placed", label: "Placed", icon: Clock },
    { id: "packed", label: "Packed", icon: Package },
    { id: "transit", label: "In Transit", icon: Truck },
    { id: "delivered", label: "Delivered", icon: CheckCircle2 },
]

const pickupSteps = [
    { id: "placed", label: "Placed", icon: Clock },
    { id: "packed", label: "Packed", icon: Package },
    { id: "ready", label: "Ready", icon: Store },
    { id: "picked_up", label: "Picked Up", icon: CheckCircle2 },
]

export default function OrderDetailPage() {
    const { id } = useParams<{ id: string }>()
    const router = useRouter()
    const supabase = createClient()

    const [order, setOrder] = useState<any>(null)
    const [loading, setLoading] = useState(true)
    const [orderNotice, setOrderNotice] = useState<{ type: "error" | "success"; text: string } | null>(null)
    const [cancelling, setCancelling] = useState(false)
    const [reordering, setReordering] = useState(false)
    const [payingOnline, setPayingOnline] = useState(false)
    const [fallbackLabel, setFallbackLabel] = useState("")
    const [returnRequests, setReturnRequests] = useState<any[]>([])
    const [reviewedProductIds, setReviewedProductIds] = useState<Set<string>>(new Set())
    const [rewardPoints, setRewardPoints] = useState<any>(null)
    const [promoMeta, setPromoMeta] = useState<OrderPromoMeta | null>(null)
    const { addItem } = useCart()

    useEffect(() => {
        if (id) fetchOrder()
    }, [id])

    // Re-fetch when tab becomes visible again (e.g. after admin updates order)
    useEffect(() => {
        const onVisible = () => { if (document.visibilityState === 'visible' && id) fetchOrder() }
        const onFocus = () => { if (id) fetchOrder() }
        document.addEventListener('visibilitychange', onVisible)
        window.addEventListener('focus', onFocus)
        return () => {
            document.removeEventListener('visibilitychange', onVisible)
            window.removeEventListener('focus', onFocus)
        }
    }, [id])

    // Realtime subscription for live status updates
    useEffect(() => {
        if (!id) return
        const channel = supabase
            .channel(`order-${id}`)
            .on('postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` },
                () => fetchOrder()
            )
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    }, [id])

    useEffect(() => {
        if (order?.shipping_address?.pincode && !order?.shipping_address?.delivery_label) {
            ;(async () => {
                const { data: zone } = await supabase
                    .from("shipping_zones")
                    .select("id")
                    .eq("pincode", order.shipping_address.pincode)
                    .maybeSingle()
                if (zone) {
                    const { data: methods } = await supabase
                        .from("shipping_methods")
                        .select("delivery_time_label")
                        .eq("zone_id", zone.id)
                        .eq("is_active", true)
                        .order("price", { ascending: true })
                        .limit(1)
                    if (methods?.length) setFallbackLabel(methods[0].delivery_time_label)
                }
            })()
        }
    }, [order?.shipping_address?.pincode])

    const fetchOrder = async () => {
        const { data: orderData } = await supabase
            .from("orders")
            .select(`
                *,
                order_items (
                    id, product_id, product_variant_id, product_name, variant_title, sku,
                    quantity, unit_price, mrp, is_gift, line_discount_amount,
                    products:product_id (thumbnail_url, slug)
                )
            `)
            .eq("id", id)
            .single()

        if (orderData) {
            setOrder(orderData)
            const reviewableProductIds = Array.from(
                new Set(
                    (orderData.order_items || [])
                        .filter((item: any) => !item.is_gift && item.product_id)
                        .map((item: any) => item.product_id as string)
                )
            )
            const isFulfilled = ["delivered", "picked_up"].includes(orderData.status?.toLowerCase())
            const [{ data: returns }, { data: rewardPts }, fetchedPromoMeta, reviewsRes] = await Promise.all([
                supabase
                    .from("return_requests")
                    .select(`
                        id, product_id, product_variant_id, status, reason, admin_note, created_at, request_type, return_method, exchange_variant_id,
                        return_status_logs(id, status, note, created_at)
                    `)
                    .eq("order_id", id),
                supabase
                    .from("loyalty_transactions")
                    .select("points:amount, status, created_at")
                    .eq("reference_id", id)
                    .eq("type", "earn")
                    .in("status", ["pending", "available"])
                    .order("created_at", { ascending: false })
                    .limit(1)
                    .maybeSingle(),
                orderData.promo_code
                    ? getCustomerOrderPromoMeta(id).catch(() => null)
                    : Promise.resolve(null),
                isFulfilled && orderData.user_id && reviewableProductIds.length > 0
                    ? supabase
                        .from("product_reviews")
                        .select("product_id")
                        .eq("user_id", orderData.user_id)
                        .in("product_id", reviewableProductIds)
                    : Promise.resolve({ data: [] }),
            ])
            if (returns) setReturnRequests(returns)
            if (rewardPts) setRewardPoints(rewardPts)
            setPromoMeta(fetchedPromoMeta)
            setReviewedProductIds(new Set(((reviewsRes as { data?: Array<{ product_id?: string | null }> })?.data || []).map((r) => r.product_id).filter(Boolean) as string[]))
        }
        setLoading(false)
    }

    const handleCancelOrder = async () => {
        if (!confirm("Are you sure you want to cancel this order?")) return
        setOrderNotice(null)
        setCancelling(true)
        try {
            const result = await cancelOrderAndRestoreStock(id)
            if (!result.success) throw new Error(result.message)
            setOrder((prev: any) => ({ ...prev, status: "cancelled" }))
            await fetchOrder()
            setOrderNotice({ type: "success", text: result.message || "Order cancelled" })
        } catch (e: any) {
            setOrderNotice({ type: "error", text: e.message || "Failed to cancel order" })
        } finally {
            setCancelling(false)
        }
    }

    const handleReorder = async () => {
        setReordering(true)
        try {
            const variantIds = order.order_items
                .map((i: any) => i.product_variant_id)
                .filter(Boolean)

            const { data: variants } = await supabase
                .from("product_variants")
                .select("id, stock, product_id, products!inner(category_id,brand,product_categories(category_id))")
                .in("id", variantIds)

            const stockMap: Record<string, number> = {}
            const catMap: Record<string, string> = {}
            const metaMap = new Map<string, { brand: string; categoryIds: string[] }>()
            if (variants) {
                for (const v of variants) {
                    stockMap[v.id] = v.stock
                    const product = v.products as unknown as { category_id: string | null; brand: string | null; product_categories: { category_id: string }[] }
                    catMap[v.product_id] = product.category_id || ''
                    metaMap.set(v.product_id, { brand: product.brand || '', categoryIds: [...new Set([product.category_id, ...(product.product_categories || []).map(c=>c.category_id)].filter((id): id is string => !!id))] })
                }
            }

            for (const item of order.order_items) {
                if (item.is_gift || !item.product_variant_id) continue
                addItem({
                    id: item.product_variant_id,
                    productId: item.product_id,
                    categoryId: catMap[item.product_id] || "",
                    ...metaMap.get(item.product_id),
                    variantId: item.product_variant_id,
                    name: item.product_name,
                    variantTitle: item.variant_title || "",
                    price: Number(item.unit_price),
                    mrp: Number(item.mrp || item.unit_price),
                    originalPrice: Number(item.mrp || item.unit_price),
                    image: item.products?.thumbnail_url || "",
                    quantity: item.quantity,
                    stock: stockMap[item.product_variant_id] ?? 999,
                })
            }
            router.push("/cart")
        } catch {
            setOrderNotice({ type: "error", text: "Could not reorder items" })
        } finally {
            setReordering(false)
        }
    }

    const handlePayOnline = async () => {
        if (!order || payingOnline) return
        setOrderNotice(null)
        setPayingOnline(true)
        try {
            const createRes = await fetch(`/api/orders/${id}/create-prepaid-order`, { method: "POST" })
            const createData = await createRes.json().catch(() => null)
            if (!createRes.ok || !createData?.order_id) {
                throw new Error(createData?.error || "Unable to start online payment")
            }

            const key = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID
            if (!key) {
                throw new Error("Online payment is currently unavailable")
            }

            const Razorpay = await loadRazorpayCheckout()
            const isNative = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.())

            await new Promise<void>((resolve, reject) => {
                const rzp = new Razorpay({
                    key,
                    order_id: createData.order_id,
                    amount: createData.amount,
                    currency: createData.currency || "INR",
                    name: "The Makeup Store",
                    description: `Pay online for Order MUS-${order.id.slice(0, 8).toUpperCase()}`,
                    ...(isNative ? { webview_intent: true } : {}),
                    handler: async (response) => {
                        try {
                            const completeRes = await fetch(`/api/orders/${id}/complete-prepaid`, {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify(response),
                            })
                            const completeData = await completeRes.json().catch(() => null)
                            if (!completeRes.ok || !completeData?.ok) {
                                throw new Error(completeData?.error || "Payment verification failed")
                            }
                            await fetchOrder()
                            const bonus = Number(completeData.bonusCoins || 0)
                            setOrderNotice({
                                type: "success",
                                text: bonus > 0
                                    ? `Paid online! Switched to prepaid and added +${bonus} bonus M Coins.`
                                    : "Paid online! Your order is now prepaid.",
                            })
                            resolve()
                        } catch (err) {
                            reject(err)
                        }
                    },
                    modal: {
                        ondismiss: () => resolve(),
                    },
                })
                rzp.open()
            })
        } catch (err: unknown) {
            setOrderNotice({
                type: "error",
                text: err instanceof Error ? err.message : "Could not complete online payment",
            })
        } finally {
            setPayingOnline(false)
        }
    }

    const formatDate = (dateStr: string) => {
        const d = new Date(dateStr)
        return d.toLocaleDateString("en-IN", {
            day: "numeric", month: "short", year: "numeric",
            hour: "2-digit", minute: "2-digit",
        })
    }

    const getDeliveryLine = () => {
        if (["shipped", "out_for_delivery"].includes(order.status)) return "Out for delivery"
        if (["delivered", "picked_up"].includes(order.status)) {
            if (order.delivered_at) {
                const d = new Date(order.delivered_at)
                return `Delivered on ${d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}`
            }
            return "Delivered"
        }
        const label = order?.shipping_address?.delivery_label || fallbackLabel
        if (!label || !order?.shipping_address?.pincode) return null
        const baseDate = order.shipped_at ? new Date(order.shipped_at) : new Date(order.created_at)
        const prefix = "Arriving by"
        if (/FRI\/SAT/i.test(label)) {
            const d = new Date(baseDate)
            const currentDay = d.getDay()
            let diff = 6 - currentDay
            if (diff <= 0) diff += 7
            d.setDate(d.getDate() + diff)
            return `${prefix} ${d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}`
        }
        if (/same\s*day/i.test(label)) {
            const d = new Date(baseDate)
            return `${prefix} ${d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}`
        }
        const match = label.match(/(\d+)\s*-\s*(\d+)/)
        if (match) {
            const days = parseInt(match[2], 10)
            const d = new Date(baseDate)
            d.setDate(d.getDate() + days)
            return `${prefix} ${d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}`
        }
        return `${prefix} — ${label}`
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-white">
                <div className="flex items-center px-5 pt-14 pb-3">
                    <button onClick={() => router.back()} className="w-10 h-10 flex items-center justify-center">
                        <ArrowLeft className="w-5 h-5 text-gray-800" />
                    </button>
                </div>
                <div className="px-5 space-y-4 mt-4">
                    <div className="h-5 bg-gray-100 rounded w-1/3 animate-pulse" />
                    <div className="h-32 bg-gray-100 rounded-xl animate-pulse" />
                    <div className="h-20 bg-gray-100 rounded-xl animate-pulse" />
                </div>
            </div>
        )
    }

    if (!order) {
        return (
            <div className="min-h-screen bg-white flex items-center justify-center">
                <p className="text-gray-500">Order not found</p>
            </div>
        )
    }

    const isPickup = order.order_type === "pickup"
    const currentStep = isPickup
      ? PICKUP_STEP_MAP[order.status?.toLowerCase()] ?? -1
      : STEP_MAP[order.status?.toLowerCase()] ?? -1
    const isCancelled = order.status === "cancelled"
    const isActive = ["pending", "confirmed", "packed"].includes(order.status?.toLowerCase())
    const isDelivered = ["delivered", "picked_up"].includes(order.status?.toLowerCase())
    const address = order.shipping_address as any
    const discounts = orderDiscounts(order)
    const discount = discounts.coupon
    const promoDisplay = classifyOrderPromo(order.promo_code, promoMeta)
    const bxgyLabel = resolveOrderBxgyLabel(order.offer_snapshot)
    const bxgyDiscount = Number(order.bxgy_discount_amount) || 0
    const giftCardDiscount = Number(order.gift_card_discount) || 0
    const coinDiscount = Number(order.coin_discount_amount) || 0
    const shipping = Number(order.shipping_price) || 0
    const additionalCharges = Number(order.additional_charges || 0)
    const subtotal = Number(order.total) + discount + discounts.manual + bxgyDiscount + giftCardDiscount + coinDiscount - shipping - additionalCharges

    const statusColors: Record<string, string> = {
        pending: "#F59E0B",
        approved: "#22C55E",
        rejected: "#DC2626",
        refunded: "#3B82F6",
    }

    return (
        <div className="min-h-screen bg-white">
            {/* Header */}
            <div className="flex items-center px-5 pt-3 pb-3">
                <button onClick={() => router.back()} className="w-10 h-10 flex items-center justify-center -ml-2">
                    <ArrowLeft className="w-5 h-5 text-gray-800" />
                </button>
            </div>

            <div className="px-3.5 pb-24">
                {orderNotice && (
                    <p
                        role="status"
                        className={`mb-3 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                            orderNotice.type === "error"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        }`}
                    >
                        {orderNotice.text}
                    </p>
                )}
                {/* Receipt Card */}
                <div className="border border-gray-200 rounded-xl p-5">
                    {/* Header */}
                    <div className="flex flex-col items-center mb-5">
                        {isCancelled && (
                            <div className="flex flex-col items-center mb-3">
                                <div className="flex items-center gap-1.5 bg-red-50 px-3 py-1 rounded-full">
                                    <XCircle className="w-3.5 h-3.5 text-red-500" />
                                    <span className="text-[10px] font-extrabold tracking-wider text-red-500">CANCELLED</span>
                                </div>
                                {order.cancellation_reason && (
                                    <p className="text-[10px] font-medium text-red-500 mt-1.5 text-center max-w-xs">{order.cancellation_reason}</p>
                                )}
                            </div>
                        )}
                        <h2 className="text-[22px] font-extrabold tracking-widest text-gray-900">THE MAKEUP STORE</h2>
                        <p className="text-[9px] tracking-[0.25em] text-[#FC2779] mt-0.5">WANGKHEI</p>
                        <p className="text-[10px] tracking-wider text-gray-300 my-2.5">- - - - - - - - - - - - - - - -</p>
                        <p className="text-[10px] font-bold tracking-widest text-gray-400">ORDER RECEIPT</p>
                        <p className="text-[10px] tracking-wider text-gray-300 my-2.5">- - - - - - - - - - - - - - - -</p>
                    </div>

                    {/* Tracker */}
                    <div className="relative mb-5 mt-1">
                        <div className="absolute top-3.5 left-4 right-4 h-0.5 bg-gray-200" />
                        <div className="flex justify-between">
                            {(isPickup ? pickupSteps : deliverySteps).map((step, idx) => {
                                if (isCancelled && idx > 0) return null
                                const active = idx <= currentStep && !isCancelled
                                const current = idx === currentStep && !isCancelled
                                const Icon = step.icon
                                return (
                                    <div key={step.id} className="flex flex-col items-center gap-1.5 z-10">
                                        <div
                                            className={`w-7 h-7 rounded-full flex items-center justify-center border-2 transition-all ${
                                                active
                                                    ? "bg-[#FC2779] border-[#FC2779] text-white"
                                                    : "bg-white border-gray-200 text-gray-400"
                                            } ${current ? "animate-pulse" : ""}`}
                                        >
                                            <Icon className="w-3.5 h-3.5" />
                                        </div>
                                        <p className={`text-[8px] font-bold tracking-wider ${active ? "text-gray-900" : "text-gray-400"}`}>
                                            {step.label}
                                        </p>
                                        {current && (
                                            <p className="text-[6.5px] font-extrabold tracking-wider text-[#FC2779] uppercase">Current</p>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </div>

                    {/* Status Badge */}
                    {!isCancelled && (() => {
                        const badge: Record<string, { label: string; color: string; bg: string; icon: any }> = {
                            pending:          { label: "PENDING",          color: "text-amber-600", bg: "bg-amber-50", icon: Clock },
                            confirmed:        { label: "CONFIRMED",        color: "text-blue-600", bg: "bg-blue-50", icon: CheckCircle2 },
                            processing:       { label: "PROCESSING",       color: "text-indigo-600", bg: "bg-indigo-50", icon: Package },
                            shipped:          { label: "SHIPPED",          color: "text-sky-600", bg: "bg-sky-50", icon: Truck },
                            out_for_delivery: { label: "OUT FOR DELIVERY", color: "text-purple-600", bg: "bg-purple-50", icon: Truck },
                            failed_delivery:  { label: "FAILED DELIVERY",  color: "text-red-500", bg: "bg-red-50", icon: XCircle },
                            ready_for_pickup: { label: "READY FOR PICKUP", color: "text-teal-600", bg: "bg-teal-50", icon: Package },
                            no_show:          { label: "NO SHOW",          color: "text-orange-600", bg: "bg-orange-50", icon: XCircle },
                            delivered:        { label: "DELIVERED",        color: "text-emerald-600", bg: "bg-emerald-50", icon: CheckCircle2 },
                            picked_up:        { label: "PICKED UP",        color: "text-green-600", bg: "bg-green-50", icon: CheckCircle2 },
                        }
                        const cfg = badge[order.status?.toLowerCase()] || badge.pending
                        const Icon = cfg.icon
                        return (
                            <div className="flex justify-center mb-4">
                                <div className={`flex items-center gap-1.5 ${cfg.bg} px-3 py-1 rounded-full`}>
                                    <Icon className={`w-3.5 h-3.5 ${cfg.color}`} />
                                    <span className={`text-[10px] font-extrabold tracking-wider ${cfg.color}`}>{cfg.label}</span>
                                </div>
                            </div>
                        )
                    })()}

                    {/* Order Info */}
                    <div className="text-center mb-1">
                        <p className="text-[13px] text-gray-900">Order No: MUS-{order.id.toUpperCase()}</p>
                        <p className="text-[13px] text-gray-400">{formatDate(order.created_at)}</p>
                    </div>

                    {isPickup && (
                        <div className="my-3 rounded-xl bg-[#FDFBF7] border border-stone-200 px-4 py-3 text-center space-y-1.5">
                            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                                Pickup Code · MUS-{order.id.slice(0, 6).toUpperCase()}
                            </p>
                            <p className="text-xs font-semibold text-gray-900">
                                The Makeup Store — Michael Plaza 1st Floor
                            </p>
                            <p className="text-[11px] text-gray-600">
                                Wangkhei Angom Leikai, Imphal East · 9:00 AM – 6:00 PM
                            </p>
                            <p className="text-[11px] font-medium text-emerald-700">
                                {order.status === "ready_for_pickup"
                                    ? "Ready at the store counter now — show your pickup code."
                                    : order.status === "picked_up"
                                    ? "Order collected from Wangkhei store."
                                    : "Preparing for pickup (~2 hrs during store hours)."}
                            </p>
                            <a
                                href={STORE_DIRECTIONS_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold text-slate-900 underline underline-offset-2 hover:text-[#fc2779]"
                            >
                                <MapPin className="w-3 h-3" /> Get Directions (Google Maps)
                            </a>
                        </div>
                    )}

                    <p className="text-[10px] tracking-wider text-gray-300 my-2.5 text-center">- - - - - - - - - - - - - - - -</p>

                    {/* Items */}
                    <div className="mb-1">
                        <p className="text-[10px] font-bold tracking-widest text-gray-400 mb-3">ITEMS</p>
                        {isDelivered && (order.order_items || []).some((item: any) => !item.is_gift && item.product_id && !reviewedProductIds.has(item.product_id)) && (
                            <div className="mb-3 rounded-xl border border-pink-100 bg-pink-50/70 px-3 py-2 flex items-center gap-2">
                                <Star className="w-3.5 h-3.5 text-[#FC2779] fill-[#FC2779] shrink-0" />
                                <p className="text-[11px] font-semibold text-gray-800">
                                    Loved your order? Share a quick review and earn <span className="text-[#FC2779] font-bold">20 M Coins</span> per product.
                                </p>
                            </div>
                        )}
                        {order.order_items?.map((item: any) => {
                            const hasReturn = returnRequests.some(
                                r => r.product_id === item.product_id && (!item.product_variant_id || r.product_variant_id === item.product_variant_id)
                            )
                            const returnReq = returnRequests.find(
                                r => r.product_id === item.product_id && (!item.product_variant_id || r.product_variant_id === item.product_variant_id)
                            )

                            return (
                                <div key={item.id}>
                                    <div className="flex items-center gap-3 py-2.5 border-b border-gray-50">
                                        {item.product_id ? (
                                            <Link href={`/products/${item.product_id}`} className="shrink-0">
                                                {item.products?.thumbnail_url ? (
                                                    <img
                                                        src={item.products.thumbnail_url}
                                                        alt={item.product_name || "Order item"}
                                                        className="w-11 h-11 rounded object-cover bg-gray-50"
                                                    />
                                                ) : (
                                                    <div className="w-11 h-11 rounded bg-gray-50 flex items-center justify-center">
                                                        <Package className="w-4 h-4 text-gray-300" />
                                                    </div>
                                                )}
                                            </Link>
                                        ) : item.products?.thumbnail_url ? (
                                            <img
                                                src={item.products.thumbnail_url}
                                                alt={item.product_name || "Order item"}
                                                className="w-11 h-11 rounded object-cover bg-gray-50"
                                            />
                                        ) : (
                                            <div className="w-11 h-11 rounded bg-gray-50 flex items-center justify-center">
                                                <Package className="w-4 h-4 text-gray-300" />
                                            </div>
                                        )}
                                        <div className="flex-1 min-w-0">
                                            {item.product_id ? (
                                                <Link href={`/products/${item.product_id}`} className="text-[13px] font-medium text-gray-900 truncate block hover:underline">
                                                    {item.product_name}
                                                </Link>
                                            ) : (
                                                <p className="text-[13px] font-medium text-gray-900 truncate">{item.product_name}</p>
                                            )}
                                            {item.variant_title && (
                                                <p className="text-[11px] text-gray-400">{item.variant_title}</p>
                                            )}
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="text-[11px] text-gray-500">×{item.quantity}</p>
                                            {Number(item.mrp) > Number(item.unit_price) && (
                                                <>
                                                    <p className="text-[11px] text-gray-400 line-through">₹{Math.round(Number(item.mrp) * item.quantity)}</p>
                                                    <p className="text-[11px] text-green-600">−₹{Math.round((Number(item.mrp) - Number(item.unit_price)) * item.quantity)}</p>
                                                </>
                                            )}
                                            <p className="text-[13px] font-semibold text-gray-900">₹{Math.max(0,Number(item.unit_price)*item.quantity-Number(item.line_discount_amount || 0)).toLocaleString('en-IN',{maximumFractionDigits:2})}</p>
                                        </div>
                                    </div>
                                    {isDelivered && (
                                        <div className="flex flex-wrap items-center gap-2 my-1">
                                            {!item.is_gift && item.product_id && (
                                                reviewedProductIds.has(item.product_id) ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                                        Reviewed · +20 M Coins
                                                    </span>
                                                ) : (
                                                    <Link
                                                        href={`/products/${item.product_id}?review=1${item.variant_title ? `&shade=${encodeURIComponent(item.variant_title)}` : ""}`}
                                                        className="flex-1 min-w-[145px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#FC2779]/10 border border-[#FC2779]/25 text-[#FC2779] text-xs font-bold hover:bg-[#FC2779]/15 transition-colors"
                                                    >
                                                        <Star className="w-3.5 h-3.5 fill-[#FC2779]" />
                                                        Rate &amp; Earn 20 M Coins
                                                    </Link>
                                                )
                                            )}
                                            {!hasReturn && (
                                                <Link
                                                    href={`/profile/orders/${order.id}/return?item=${item.id}`}
                                                    className="flex-1 min-w-[130px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-gray-200 text-gray-700 hover:text-[#FC2779] hover:border-gray-300 text-xs font-bold transition-colors"
                                                >
                                                    <RefreshCw className="w-3.5 h-3.5" />
                                                    Return or Exchange
                                                </Link>
                                            )}
                                        </div>
                                    )}
                                    {isDelivered && returnReq && (
                                        <div className="flex items-center gap-1.5 py-1.5 mb-1">
                                            <div
                                                className="w-2 h-2 rounded-full"
                                                style={{ backgroundColor: statusColors[returnReq.status] || "#999" }}
                                            />
                                            <p className="text-xs font-semibold text-gray-400 capitalize">
                                                {returnReq.request_type === "exchange" ? "Exchange" : "Return"} {returnReq.status}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )
                        })}
                    </div>

                    <p className="text-[10px] tracking-wider text-gray-300 my-2.5 text-center">- - - - - - - - - - - - - - - -</p>

                    {/* Summary */}
                    <div className="mb-1">
                        <div className="flex justify-between mb-1.5">
                            <span className="text-[13px] text-gray-500">Subtotal</span>
                            <span className="text-[13px] font-medium text-gray-900">₹{Math.round(subtotal)}</span>
                        </div>
                        <div className="flex justify-between mb-1.5">
                            <span className="text-[13px] text-gray-500">{isPickup ? "Store Pickup" : "Shipping"}</span>
                            <span className="text-[13px] font-medium text-gray-900">
                                {shipping ? `₹${shipping}` : "FREE"}
                            </span>
                        </div>
                        {additionalCharges > 0 && <div className="flex justify-between mb-1.5"><span className="text-[13px] text-gray-500">{order.additional_charges_label || 'Extra charges'}</span><span className="text-[13px] font-medium text-gray-900">₹{additionalCharges.toLocaleString('en-IN')}</span></div>}
                        {discount > 0 && (
                            <div className="flex justify-between mb-1.5">
                                <span className="text-[13px] text-green-600">
                                    {promoDisplay?.title || "Promo"} ({promoDisplay?.code || order.promo_code})
                                </span>
                                <span className="text-[13px] font-medium text-green-600">-₹{discount}</span>
                            </div>
                        )}
                        {discounts.manual > 0 && <div className="flex justify-between mb-1.5"><span className="text-[13px] text-green-600">Manual discount</span><span className="text-[13px] font-medium text-green-600">-₹{discounts.manual.toLocaleString('en-IN')}</span></div>}
                        {bxgyDiscount > 0 && <div className="flex justify-between mb-1.5"><span className="text-[13px] text-green-600">{bxgyLabel}</span><span className="text-[13px] font-medium text-green-600">-₹{bxgyDiscount.toLocaleString('en-IN')}</span></div>}
                        {giftCardDiscount > 0 && (
                            <div className="flex justify-between mb-1.5">
                                <span className="text-[13px] text-emerald-500">Gift Card</span>
                                <span className="text-[13px] font-medium text-emerald-500">-₹{Math.round(giftCardDiscount)}</span>
                            </div>
                        )}
                        {coinDiscount > 0 && (
                            <div className="flex justify-between mb-1.5">
                                <span className="text-[13px] text-amber-500">M Coins</span>
                                <span className="text-[13px] font-medium text-amber-500">-₹{Math.round(coinDiscount)}</span>
                            </div>
                        )}
                        <p className="text-[10px] tracking-wider text-gray-300 my-2 text-center">- - - - - - - - - - - - - - - -</p>
                        <div className="flex justify-between items-center mt-1 mb-2">
                            <span className="text-[17px] font-extrabold text-gray-900">TOTAL</span>
                            <span className="text-xl font-extrabold text-[#FC2779]">₹{Math.round(Number(order.total))}</span>
                        </div>
                        {Number(order.edit_version)>0 && <div className="mt-3 rounded-lg border border-gray-200 p-3 text-[13px]">
                            <p className="font-semibold text-gray-900">Order updated by the store</p>
                            <p className="mt-1 text-gray-500">Received: ₹{Number(order.edit_paid_amount || 0).toLocaleString('en-IN')}</p>
                            {Number(order.edit_balance_due)>0 && <p className="mt-1 font-semibold text-amber-700">Remaining to pay: ₹{Number(order.edit_balance_due).toLocaleString('en-IN')}</p>}
                            {Number(order.edit_refund_due)>0 && <p className="mt-1 font-semibold text-rose-700">Refund due: ₹{Number(order.edit_refund_due).toLocaleString('en-IN')}</p>}
                        </div>}
                        {rewardPoints && (
                            <div className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-green-50 mt-1">
                                <svg className="w-3.5 h-3.5 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                                </svg>
                                <span className="text-[11px] font-bold text-gray-500">
                                    +{rewardPoints.points} M Coins {rewardPoints.status === "available" ? "earned" : "pending (available on delivery)"}
                                </span>
                            </div>
                        )}
                        <div className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-gray-50 mt-1">
                            <svg className="w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                            </svg>
                            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                                {order.payment_method} • {order.payment_status}
                            </span>
                            {order.razorpay_payment_id && (
                                <span className="text-[9px] font-mono text-gray-300 ml-1">#{order.razorpay_payment_id.slice(-8)}</span>
                            )}
                        </div>
                        {isEligibleForCodPrepaid(order) && (
                            <div className="mt-3 rounded-xl border border-pink-100 bg-gradient-to-br from-pink-50/80 via-white to-amber-50/70 p-3.5 text-left space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                    <div>
                                        <p className="text-xs font-extrabold text-gray-900">
                                            Switch to UPI / Pay Online Now
                                        </p>
                                        <p className="text-[11px] text-gray-600 mt-0.5 leading-snug">
                                            Not home or prefer contactless delivery? Pay now to skip cash handling.
                                        </p>
                                    </div>
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold shrink-0">
                                        <Sparkles className="w-3 h-3" /> +{COD_PREPAID_BONUS_COINS} M Coins
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={handlePayOnline}
                                    disabled={payingOnline}
                                    className="w-full py-2.5 px-4 rounded-xl bg-[#FC2779] text-white text-xs font-bold flex items-center justify-center gap-2 hover:bg-[#e41e6b] active:scale-[0.99] transition-all disabled:opacity-60"
                                >
                                    {payingOnline ? (
                                        <>
                                            <svg className="w-4 h-4 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                            </svg>
                                            <span>Starting Razorpay...</span>
                                        </>
                                    ) : (
                                        <>
                                            <CreditCard className="w-4 h-4" />
                                            <span>Pay ₹{Math.round(Number(order.total)).toLocaleString("en-IN")} Online (+{COD_PREPAID_BONUS_COINS} M Coins)</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        )}
                    </div>

                    <p className="text-[10px] tracking-wider text-gray-300 my-2.5 text-center">- - - - - - - - - - - - - - - -</p>

                    {/* Address */}
                    {address && (
                        <div className="mb-1">
                            <p className="text-[10px] font-bold tracking-widest text-gray-400 mb-3">DELIVER TO</p>
                            <div className="space-y-0.5">
                                <p className="text-[13px] font-semibold text-gray-900">{address.full_name}</p>
                                <p className="text-[13px] text-gray-500 leading-relaxed">
                                    {address.street}
                                    {address.area_name ? `, ${address.area_name}` : ""}, {address.city}, {address.state} - {address.pincode}
                                </p>
                                <p className="text-[13px] text-gray-400">{address.phone}</p>
                                {!isCancelled && getDeliveryLine() && (
                                    <p className="text-xs font-semibold text-green-600 mt-1.5">
                                        {getDeliveryLine()}
                                    </p>
                                )}
                            </div>
                        </div>
                    )}

                    <p className="text-[10px] tracking-wider text-gray-300 my-2.5 text-center">- - - - - - - - - - - - - - - -</p>

                    {/* Footer */}
                    <div className="flex flex-col items-center gap-1">
                        <p className="text-[13px] font-semibold text-gray-400">Thank you for your order!</p>
                        <p className="text-[11px] text-gray-400">Need help? Contact our support team</p>
                    </div>
                </div>

                {/* Cancel Order */}
                {isActive && (
                    <button
                        onClick={handleCancelOrder}
                        disabled={cancelling}
                        className="w-full mt-6 py-3.5 rounded-xl border-2 border-red-500 flex items-center justify-center gap-2"
                    >
                        {cancelling ? (
                            <svg className="w-4 h-4 animate-spin text-red-500" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                            </svg>
                        ) : (
                            <>
                                <XCircle className="w-4.5 h-4.5 text-red-500" />
                                <span className="text-[15px] font-bold text-red-500">Cancel Order</span>
                            </>
                        )}
                    </button>
                )}

                {/* Reorder */}
                {isDelivered && (
                    <button
                        onClick={handleReorder}
                        disabled={reordering}
                        className="w-full mt-4 py-3.5 rounded-xl bg-[#FC2779] flex items-center justify-center gap-2"
                    >
                        {reordering ? (
                            <svg className="w-4 h-4 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                            </svg>
                        ) : (
                            <>
                                <RefreshCw className="w-4.5 h-4.5 text-white" />
                                <span className="text-[15px] font-bold text-white">Reorder All</span>
                            </>
                        )}
                    </button>
                )}
            </div>
        </div>
    )
}
