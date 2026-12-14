
"use client"

import { useEffect, useState, useRef } from "react"
import { useParams } from "next/navigation"
import { createClient } from "@/utils/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Printer, ArrowLeft, Globe, ShieldCheck, CheckCircle2, Clock, AlertCircle, Loader2, Truck, Ticket, Pencil, X, Calendar, ShoppingBag, PackageCheck, RotateCcw, Wallet, Tag } from "lucide-react"
import Link from "next/link"
import { QRCodeSVG } from "qrcode.react"
import { orderDiscounts } from "@/lib/order-discounts"
import { classifyOrderPromo, resolveOrderBxgyLabel, type OrderPromoMeta } from "@/lib/order-promo-label"
import { refundableLineAmount } from "@/lib/order-amounts"
import { getPendingOrderRefund, processPartialRefund, updateOrderDeliveryPartner, updateOrderTypeSecure } from "@/app/actions/orders"
import { getAdminOrderPromoMeta } from "./actions"
import { toast } from "sonner"
import { format } from "date-fns"

export default function OrderInvoicePage() {
    const { id } = useParams()
    const supabase = createClient()
    const [order, setOrder] = useState<any>(null)
    const [loading, setLoading] = useState(true)
    const [isThermal, setIsThermal] = useState(false)
    const [deliveryPartner, setDeliveryPartner] = useState<any>(null)
    const [deliveryPartners, setDeliveryPartners] = useState<any[]>([])
    const [editingPartner, setEditingPartner] = useState(false)
    const [selectedPartnerId, setSelectedPartnerId] = useState("")
    const [showRefundModal, setShowRefundModal] = useState(false)
    const [refundSelections, setRefundSelections] = useState<Record<string, number>>({})
    const [refundReason, setRefundReason] = useState("")
    const [refundMethod, setRefundMethod] = useState<"razorpay" | "gpay" | "wallet">("razorpay")
    const [refundTransactionId, setRefundTransactionId] = useState("")
    const [processingRefund, setProcessingRefund] = useState(false)
    const refundAttempt=useRef<{fingerprint:string;key:string}|null>(null)
    useEffect(()=>{
        if(!showRefundModal || !id)return
        let alive=true
        void getPendingOrderRefund(id as string).then(pending=>{
            if(!alive||!pending)return
            const selection=pending.items.selection as {itemId:string;quantity:number}[]
            setRefundSelections(Object.fromEntries(selection.map(i=>[i.itemId,i.quantity])))
            setRefundMethod(pending.method);setRefundReason(pending.reason || '')
            refundAttempt.current={fingerprint:JSON.stringify({selection,method:pending.method}),key:pending.request_key}
            toast.info('An earlier refund is waiting for confirmation. Retry it to finish without sending another refund.')
        }).catch(()=>{})
        return ()=>{alive=false}
    },[showRefundModal,id])

    // Helper to fetch actual catalog price and promo details if needed
    const [catalogPrices, setCatalogPrices] = useState<Record<string, number>>({})
    const [promoMeta, setPromoMeta] = useState<OrderPromoMeta | null>(null)

    useEffect(() => {
        async function fetchOrder() {
            const { data } = await supabase
                .from('orders')
                .select('*, order_items(*)')
                .eq('id', id)
                .single()
            setOrder(data)

            const variantIds = (data?.order_items || []).map((i: any) => i.product_variant_id).filter(Boolean)
            const [variantsRes, promoRes] = await Promise.all([
                variantIds.length > 0
                    ? supabase.from('product_variants').select('id, price').in('id', variantIds)
                    : Promise.resolve({ data: null }),
                data?.promo_code
                    ? getAdminOrderPromoMeta(String(data.promo_code)).catch(() => null)
                    : Promise.resolve(null),
            ])

            const prices: Record<string, number> = {}
            variantsRes?.data?.forEach((v: any) => { prices[v.id] = v.price })
            setCatalogPrices(prices)
            setPromoMeta(promoRes || null)

            setLoading(false)
        }
        fetchOrder()
    }, [id])

    useEffect(() => {
        async function fetchPartners() {
            const { data } = await supabase
                .from('delivery_partners')
                .select('*')
                .eq('is_active', true)
                .order('name', { ascending: true })
            const partners = data || []
            setDeliveryPartners(partners)
            if (order?.delivery_partner_id) {
                setDeliveryPartner(partners.find((p: any) => p.id === order.delivery_partner_id) || null)
            }
        }
        fetchPartners()
    }, [order?.delivery_partner_id])

    if (loading) return <div className="flex h-screen items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-slate-500 stroke-[1.5]" /></div>
    if (!order) return <div className="p-10 text-center text-slate-500 font-semibold tracking-normal">Order not found</div>

    const subtotalMRP = order.order_items.reduce((acc: number, item: any) => {
        const trueMrp = Math.max(Number(item.mrp || 0), catalogPrices[item.product_variant_id] || 0, Number(item.unit_price))
        return acc + (trueMrp * item.quantity)
    }, 0)

    const subtotalActual = order.order_items.reduce((acc: number, item: any) =>
        acc + (Number(item.unit_price) * item.quantity), 0)

    const productSavings = Math.max(0, subtotalMRP - subtotalActual)
    const discounts = orderDiscounts(order)
    const promoDiscount = discounts.coupon
    const promoDisplay = classifyOrderPromo(order.promo_code, promoMeta)
    const bxgyDiscount = Number(order.bxgy_discount_amount || 0)
    const bxgyLabel = resolveOrderBxgyLabel(order.offer_snapshot)
    const giftCardDiscount = Number(order.gift_card_discount || 0)
    const coinDiscount = Number(order.coin_discount_amount || 0)
    const totalOrderDiscounts = promoDiscount + discounts.manual + bxgyDiscount
    const totalSaved = productSavings + totalOrderDiscounts

    const TIMESTAMP_FIELDS: Record<string, string> = {
        confirmed_at: "Confirmed",
        ...(order.order_type === "delivery"
            ? {
                out_for_delivery_at: "Out for Delivery",
                failed_delivery_at: "Failed Delivery",
                delivered_at: "Delivered",
              }
            : {
                ready_for_pickup_at: "Ready for Pickup",
                no_show_at: "No Show",
                picked_up_at: "Picked Up",
              }),
    }

    async function toggleOrderType() {
        const newType = order.order_type === "delivery" ? "pickup" : "delivery"
        const result = await updateOrderTypeSecure(id as string, newType, true)
        if (!result.success) return toast.error("Failed to update order type")
        toast.success(`Order type changed to ${newType}, status reset to pending`)
        setOrder((o: any) => ({ ...o, order_type: newType, status: "pending" }))
    }

    const getStatusStyles = (status: string) => {
        const s = status?.toLowerCase()
        if (s === 'paid' || s === 'completed') return { bg: 'bg-emerald-50', text: 'text-emerald-600', border: 'border-emerald-100', icon: <CheckCircle2 className="w-4 h-4 stroke-[1.5]" /> }
        if (s === 'pending') return { bg: 'bg-amber-50', text: 'text-amber-600', border: 'border-amber-100', icon: <Clock className="w-4 h-4 stroke-[1.5]" /> }
        return { bg: 'bg-rose-50', text: 'text-rose-600', border: 'border-rose-100', icon: <AlertCircle className="w-4 h-4 stroke-[1.5]" /> }
    }

    const statusStyle = getStatusStyles(order.payment_status)

    return (
        <div className={`min-h-screen py-10 px-4 transition-colors duration-200 ${isThermal ? 'bg-zinc-200' : 'bg-white'}`}>
            <style jsx global>{`
    @media print {
        header, footer, nav, button, .no-print { display: none !important; }
        @page { size: ${isThermal ? '58mm auto' : 'A4'}; margin: 0; }
        body { background: white !important; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        #printable-invoice {
            border: none !important; box-shadow: none !important; position: absolute; top: 0; left: 0;
            width: ${isThermal ? '58mm' : '100%'} !important; padding: ${isThermal ? '1mm' : '12mm'} !important;
            border-radius: 0 !important; color: #000 !important; background: #fff !important;
        }
        #printable-invoice * { color: #000 !important; background: transparent !important; border-color: #000 !important; }
        #printable-invoice .bg-white { background: #fff !important; }
        svg { max-width: 100% !important; color: #000 !important; }
    }
`}</style>

            {/* TOP TOOLBAR */}
            <div className="max-w-4xl mx-auto mb-6 no-print">
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center justify-between gap-3">
                    <Button variant="ghost" asChild className="rounded-xl font-semibold text-sm w-full sm:w-auto">
                        <Link href={`/admin/orders`}><ArrowLeft className="w-4 h-4 mr-2 stroke-[1.5]" /> Back to Orders</Link>
                    </Button>
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                        <Button 
                            variant="outline" 
                            onClick={() => setIsThermal(!isThermal)} 
                            className={`rounded-xl px-3 sm:px-4 font-semibold text-xs sm:text-sm transition-colors flex-1 sm:flex-none ${isThermal ? 'bg-slate-900 text-white hover:bg-black' : 'text-slate-600 hover:bg-slate-50'}`}
                        >
                            <Ticket className="w-4 h-4 mr-1 sm:mr-2 stroke-[1.5]" /> <span className="hidden xs:inline">{isThermal ? 'A4 Format' : 'POS Mode'}</span><span className="xs:hidden">{isThermal ? 'A4' : 'POS'}</span>
                        </Button>
                        <Button onClick={() => window.print()} className="rounded-xl shadow-sm bg-slate-900 hover:bg-slate-800 transition-colors font-semibold text-white px-3 sm:px-5 text-xs sm:text-sm flex-1 sm:flex-none">
                            <Printer className="w-4 h-4 mr-1 sm:mr-2 stroke-[1.5]" /> Print
                        </Button>
                        <Button 
                            onClick={() => window.open(`/admin/orders/${id}/label`, '_blank')}
                            className="rounded-xl shadow-sm bg-emerald-600 hover:bg-emerald-700 transition-colors font-semibold text-white px-3 sm:px-5 text-xs sm:text-sm flex items-center gap-1 sm:gap-2 flex-1 sm:flex-none"
                        >
                            <Tag className="w-4 h-4 stroke-[1.5]" /> Label
                        </Button>
                        {(order.payment_status === "paid" || order.payment_status === "partially_refunded") && (
                            <Button 
                                onClick={() => {
                                    const initial: Record<string, number> = {}
                                    order.order_items?.forEach((oi: any) => {
                                        const remaining = oi.quantity - (oi.refunded_quantity || 0)
                                        if (remaining > 0) initial[oi.id] = remaining
                                    })
                                    setRefundSelections(initial)
                                    setRefundReason("")
                                    setRefundMethod("razorpay")
                                    setRefundTransactionId("")
                                    setShowRefundModal(true)
                                }}
                                className="rounded-xl border border-rose-200 text-rose-600 text-xs font-semibold tracking-normal hover:bg-rose-50 transition-colors px-3 sm:px-4 py-2 sm:py-2.5 flex items-center gap-1 sm:gap-2 bg-white shadow-sm flex-1 sm:flex-none"
                            >
                                <RotateCcw className="w-4 h-4 stroke-[1.5]" /> Refund
                            </Button>
                        )}
                        {(['pending','confirmed','packed'].includes(order.status) || Number(order.edit_version)>0) && (
                            <Button asChild className="rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold tracking-normal hover:bg-slate-50 hover:text-slate-900 transition-colors px-3 sm:px-4 py-2 sm:py-2.5 flex items-center gap-1 sm:gap-2 bg-white shadow-sm flex-1 sm:flex-none">
                                <Link href={`/admin/orders/${id}/edit`}><Pencil className="w-4 h-4 stroke-[1.5]" /> Edit order</Link>
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            {Number(order.edit_version)>0 && <div className="max-w-4xl mx-auto mb-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm no-print">
                <p className="font-semibold">Order amended · revision {order.edit_version}</p>
                <p className="mt-1">Received: ₹{Number(order.edit_paid_amount || 0).toLocaleString('en-IN')} · To collect: ₹{Number(order.edit_balance_due || 0).toLocaleString('en-IN')} · Refund due: ₹{Number(order.edit_refund_due || 0).toLocaleString('en-IN')}</p>
                <Link href={`/admin/orders/${id}/edit`} className="mt-2 inline-block font-semibold underline">View changes and settle balance</Link>
            </div>}

            <div id="printable-invoice" className={`mx-auto bg-white transition-all duration-500 overflow-hidden ${isThermal ? 'w-[58mm] p-2 rounded-none border-t border-black' : 'max-w-3xl p-4 sm:p-8 md:p-12 rounded-2xl sm:rounded-[2.5rem] border-2 border-slate-50 shadow-sm relative'}`}>
                {/* BRANDING */}
                <div className={`${isThermal ? 'text-center mb-4' : 'flex flex-col sm:flex-row justify-between items-start mb-6 sm:mb-8 gap-4'} relative z-10`}>
                    <div>
                        <div className={`flex flex-col ${isThermal ? 'items-center' : ''}`}>
                            <span className={`${isThermal ? 'text-[14px] font-daciana' : 'text-2xl sm:text-3xl font-daciana'} font-black leading-none text-slate-900 uppercase`}>THE MAKEUP STORE</span>
                            <span className="text-[10px] font-light tracking-[0.2em] uppercase text-slate-400">WANGKHEI</span>
                        </div>
                        <div className={`text-[9px] text-slate-500 font-medium mt-2 leading-tight ${isThermal ? 'text-center' : ''}`}>
                            <p>Wangkhei Angom Leikai</p>
                            <p>Manipur 795005</p>
                        </div>
                    </div>
                    {!isThermal && (
                        <div className="sm:text-right">
                            <h1 className="text-4xl sm:text-6xl font-black uppercase text-slate-100 leading-none italic select-none">Invoice</h1>
                            <p className="text-slate-400 font-mono text-[10px] mt-2 uppercase tracking-tighter">Ref: {order.id.slice(0, 8).toUpperCase()}</p>
                        </div>
                    )}
                </div>

                {!isThermal && (
                    <div className="mb-6 rounded-2xl border border-slate-100 bg-slate-50/50 p-4 space-y-3">
                        {/* Primary Badges */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/60">
                            <div className="flex flex-wrap items-center gap-2">
                                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border ${statusStyle.bg} ${statusStyle.text} ${statusStyle.border} text-xs font-bold uppercase tracking-wider`}>
                                    {statusStyle.icon} Payment: {order.payment_status}
                                </div>
                                <button
                                    onClick={toggleOrderType}
                                    className={`no-print inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-bold uppercase tracking-wider transition-all hover:opacity-80 cursor-pointer ${
                                        order.order_type === "delivery"
                                            ? "bg-sky-50 text-sky-700 border-sky-200/60"
                                            : "bg-teal-50 text-teal-700 border-teal-200/60"
                                    }`}
                                    title={`Click to switch to ${order.order_type === "delivery" ? "pickup" : "delivery"}`}
                                >
                                    {order.order_type === "delivery" ? <ShoppingBag className="w-3.5 h-3.5" /> : <PackageCheck className="w-3.5 h-3.5" />}
                                    {order.order_type}
                                </button>
                                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-bold uppercase tracking-wider ${
                                    order.status === "cancelled" ? "bg-red-50 text-red-600 border-red-200/60" :
                                    order.status === "delivered" || order.status === "picked_up" ? "bg-emerald-50 text-emerald-600 border-emerald-200/60" :
                                    "bg-indigo-50 text-indigo-600 border-indigo-200/60"
                                }`}>
                                    {order.status}
                                </div>
                            </div>
                        </div>

                        {/* Order Timeline Stepper */}
                        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-slate-500">
                            {Object.entries(TIMESTAMP_FIELDS).map(([field, label], idx) => {
                                const val = order[field]
                                if (!val) return null
                                const isFinal = field === "delivered_at" || field === "picked_up_at"
                                const isFail = field === "failed_delivery_at" || field === "no_show_at"
                                
                                return (
                                    <div key={field} className="flex items-center gap-2 shrink-0">
                                        {idx > 0 && <div className="w-4 h-0.5 bg-slate-200 shrink-0" />}
                                        <div className={`flex items-center gap-2 px-3 py-1 rounded-lg border text-[11px] font-semibold ${
                                            isFinal ? "bg-emerald-50 text-emerald-700 border-emerald-200/60" :
                                            isFail ? "bg-red-50 text-red-700 border-red-200/60" :
                                            "bg-white text-slate-600 border-slate-200/60"
                                        }`}>
                                            <Calendar className="w-3 h-3 text-slate-400" />
                                            <span>{label}</span>
                                            <span className="text-slate-400 font-normal">({format(new Date(val), 'MMM d, h:mm a')})</span>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                )}

                {/* INFO */}
                {!isThermal && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-6">
                        <div className="rounded-2xl border border-slate-100 bg-slate-50/30 p-4 space-y-1">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Customer Details</span>
                            <p className="text-sm font-bold text-slate-900">{order.shipping_address?.full_name}</p>
                            {order.shipping_address?.phone && (
                                <p className="text-xs text-slate-600 font-medium">{order.shipping_address.phone}</p>
                            )}
                        </div>
                        <div className="rounded-2xl border border-slate-100 bg-slate-50/30 p-4 space-y-1">
                            <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Shipping Details</span>
                                <button onClick={() => { setSelectedPartnerId(order.delivery_partner_id || ""); setEditingPartner(true) }} className="text-[10px] font-bold text-pink-600 hover:underline flex items-center gap-1">
                                    <Pencil className="w-2.5 h-2.5" /> Edit Partner
                                </button>
                            </div>
                            <p className="text-xs text-slate-700 font-medium leading-relaxed">
                                {order.shipping_address?.street}{order.shipping_address?.landmark ? `, ${order.shipping_address.landmark}` : ''}, PIN: {order.shipping_address?.pincode}
                            </p>
                            <div className="pt-1 flex items-center gap-2 text-xs font-bold text-slate-900">
                                <Truck className="w-3.5 h-3.5 text-slate-400" />
                                {editingPartner ? (
                                    <span className="flex items-center gap-2">
                                        <select
                                            value={selectedPartnerId}
                                            onChange={(e) => setSelectedPartnerId(e.target.value)}
                                            className="text-xs border border-slate-200 rounded-lg px-2 py-1 uppercase font-bold bg-white"
                                        >
                                            <option value="">Standard</option>
                                            {deliveryPartners.map((p: any) => (
                                                <option key={p.id} value={p.id}>{p.name}</option>
                                            ))}
                                        </select>
                                        <button
                                            onClick={async () => {
                                                const res = await updateOrderDeliveryPartner(id as string, selectedPartnerId || null)
                                                if (res.success) {
                                                    const dp = selectedPartnerId ? deliveryPartners.find((p: any) => p.id === selectedPartnerId) : null
                                                    setDeliveryPartner(dp || null)
                                                    setEditingPartner(false)
                                                    toast.success("Delivery partner updated")
                                                } else {
                                                    toast.error(res.message || "Failed to update")
                                                }
                                            }}
                                            className="text-[10px] font-bold text-emerald-600 hover:text-emerald-700 uppercase"
                                        >
                                            Save
                                        </button>
                                        <button
                                            onClick={() => {
                                                setEditingPartner(false)
                                                setSelectedPartnerId(order.delivery_partner_id || "")
                                            }}
                                            className="text-[10px] font-bold text-slate-400 hover:text-slate-600 uppercase"
                                        >
                                            Cancel
                                        </button>
                                    </span>
                                ) : (
                                    <span>{deliveryPartner?.name || order.shipping_label || "Standard"}</span>
                                )}
                            </div>
                            {order.tracking_number && (
                                <p className="text-[10px] font-mono text-slate-500 pt-0.5">Tracking: {order.tracking_number}</p>
                            )}
                        </div>
                    </div>
                )}

                {order.status === 'cancelled' && (
                    <div className="mb-4 space-y-2">
                        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-red-100 bg-red-50 text-red-600 text-[10px] font-black uppercase tracking-widest">
                            <AlertCircle className="w-3 h-3" /> Cancelled by {order.cancelled_by === 'admin' ? 'Store' : 'Customer'}
                        </div>
                        {order.cancellation_reason && (
                            <div className="px-3 py-2 rounded-xl bg-red-50/50 border border-red-100">
                                <p className="text-[11px] font-medium text-red-700 leading-relaxed">{order.cancellation_reason}</p>
                            </div>
                        )}
                    </div>
                )}

                {/* TIMESTAMP BADGES (removed duplicate block since timeline stepper above covers it) */}

                {/* ITEMS LIST */}
                <div className="space-y-3 sm:space-y-4 mb-8">
                    {!isThermal && (
                        <div className="hidden sm:grid grid-cols-12 gap-4 px-4 py-2 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                            <div className="col-span-6">Product Item</div>
                            <div className="col-span-2 text-right">Price Info</div>
                            <div className="col-span-2 text-center">Quantity</div>
                            <div className="col-span-2 text-right">Subtotal</div>
                        </div>
                    )}

                    {order.order_items.map((item: any) => {
                        const itemMrp = Math.max(Number(item.mrp || 0), catalogPrices[item.product_variant_id] || 0, Number(item.unit_price))
                        const rate = Number(item.unit_price)
                        const discPercent = itemMrp > rate ? Math.round(((itemMrp - rate) / itemMrp) * 100) : 0

                        return (
                            <div key={item.id} className={`${isThermal ? 'pb-2 border-b border-dotted border-slate-100' : `p-3 sm:p-4 rounded-2xl border border-slate-50 bg-white hover:bg-slate-50/50 transition-colors`}`}>
                                {/* Mobile layout */}
                                <div className="sm:hidden">
                                    <div className="flex items-start gap-3">
                                        <div className="flex-1 min-w-0">
                                            <p className="font-black text-slate-900 uppercase text-xs sm:text-sm break-words">{item.product_name}</p>
                                            <div className="flex items-center gap-2 mt-1">
                                                <span className="text-[10px] text-slate-400 font-bold uppercase">{item.variant_title}</span>
                                                {discPercent > 0 && (
                                                    <span className="text-[9px] font-black text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100 uppercase">{discPercent}% OFF</span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center justify-between mt-3 pt-3 border-t border-slate-100">
                                        <div className="flex items-center gap-3">
                                            <span className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-black bg-slate-50 text-slate-700">x{item.quantity}</span>
                                            <span className="text-xs font-bold text-slate-500">₹{rate.toLocaleString()} each</span>
                                        </div>
                                        <div className="text-right">
                                            <span className="text-sm font-black text-slate-900">₹{(rate * item.quantity).toLocaleString()}</span>
                                            {itemMrp > rate && (
                                                <span className="block text-[10px] text-slate-400 line-through">₹{itemMrp.toLocaleString()}</span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Desktop layout */}
                                <div className="hidden sm:grid grid-cols-12 gap-4 items-center">
                                    <div className={`col-span-6 `}>
                                        <div className="min-w-0">
                                            <p className="font-black text-slate-900 uppercase text-xs sm:text-sm break-words">{item.product_name}</p>
                                            <div className="flex items-center gap-2 mt-1">
                                                <span className="text-[10px] text-slate-400 font-bold uppercase">{item.variant_title}</span>
                                                {discPercent > 0 && (
                                                    <span className="text-[9px] font-black text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100 uppercase">{discPercent}% OFF</span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    
                                    <div className="col-span-2 text-right flex flex-col items-end">
                                        <span className="text-xs font-bold text-slate-900">₹{rate.toLocaleString()}</span>
                                        {itemMrp > rate && (
                                            <span className="text-[10px] text-slate-400 line-through">₹{itemMrp.toLocaleString()}</span>
                                        )}
                                    </div>

                                    <div className="col-span-2 text-center">
                                        <span className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-black bg-slate-50 text-slate-700">x{item.quantity}</span>
                                    </div>

                                    <div className="col-span-2 text-right">
                                        <span className="text-sm font-black text-slate-900">₹{(rate * item.quantity).toLocaleString()}</span>
                                    </div>
                                </div>
                            </div>
                        )
                    })}
                </div>

                {/* TOTALS & DISCOUNTS */}
                {isThermal ? (
                    <div className="pt-4 border-t-2 border-slate-900 border-dashed space-y-1">
                        <div className="flex justify-between text-xs font-semibold text-slate-500 uppercase">
                            <span>Items Total</span>
                            <span className="text-slate-900 font-bold">₹{subtotalMRP.toLocaleString('en-IN')}</span>
                        </div>
                        {productSavings > 0 && (
                            <div className="flex justify-between text-xs font-medium text-emerald-700 uppercase">
                                <span>Item Savings</span>
                                <span>-₹{productSavings.toLocaleString('en-IN')}</span>
                            </div>
                        )}
                        <div className="flex justify-between border-y border-dotted border-slate-200 py-1 text-xs font-bold text-slate-900 uppercase">
                            <span>Subtotal</span>
                            <span>₹{subtotalActual.toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex justify-between text-xs font-medium text-slate-500 uppercase">
                            <span>Shipping</span>
                            <span className="text-slate-900 font-bold">₹{Number(order.shipping_price || 0).toLocaleString('en-IN')}</span>
                        </div>
                        {Number(order.additional_charges) > 0 && (
                            <div className="flex justify-between text-xs font-semibold text-slate-600 uppercase">
                                <span>{order.additional_charges_label || 'Extra charges'}</span>
                                <span>₹{Number(order.additional_charges).toLocaleString('en-IN')}</span>
                            </div>
                        )}
                        {promoDiscount > 0 && (
                            <div className="flex justify-between text-xs font-bold text-emerald-700 uppercase">
                                <span>{promoDisplay?.kind === 'app_welcome' ? 'App Welcome' : promoDisplay?.kind === 'referral_welcome' ? 'Ref Welcome' : 'Promo'} ({order.promo_code})</span>
                                <span>-₹{promoDiscount.toLocaleString('en-IN')}</span>
                            </div>
                        )}
                        {discounts.manual > 0 && (
                            <div>
                                <div className="flex justify-between text-xs font-bold text-emerald-700 uppercase">
                                    <span>Manual Disc</span>
                                    <span>-₹{discounts.manual.toLocaleString('en-IN')}</span>
                                </div>
                                {discounts.reason && <p className="text-[10px] text-slate-500 break-words">{discounts.reason}</p>}
                            </div>
                        )}
                        {bxgyDiscount > 0 && (
                            <div className="flex justify-between text-xs font-bold text-pink-600 uppercase">
                                <span className="truncate pr-2">{bxgyLabel}</span>
                                <span>-₹{bxgyDiscount.toLocaleString('en-IN')}</span>
                            </div>
                        )}
                        {giftCardDiscount > 0 && (
                            <div className="flex justify-between text-xs font-bold text-slate-700 uppercase">
                                <span>Gift Card</span>
                                <span>-₹{giftCardDiscount.toLocaleString('en-IN')}</span>
                            </div>
                        )}
                        {coinDiscount > 0 && (
                            <div className="flex justify-between text-xs font-bold text-amber-700 uppercase">
                                <span>M Coins</span>
                                <span>-₹{coinDiscount.toLocaleString('en-IN')}</span>
                            </div>
                        )}
                        <div className="flex justify-between pt-2 border-t border-slate-900 border-dotted">
                            <div>
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Net Payable</p>
                                <p className="text-xs font-black text-slate-900 uppercase leading-none mt-1">{order.payment_method}</p>
                            </div>
                            <p className="text-[18px] font-black tracking-tight text-slate-900">₹{Number(order.total).toLocaleString('en-IN')}</p>
                        </div>
                    </div>
                ) : (
                    <div className="pt-6 border-t border-slate-200 break-inside-avoid">
                        <div data-order-totals-panel className="max-w-sm ml-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-2.5">
                            <div className="flex justify-between text-xs text-slate-500">
                                <span>Items Total (MRP)</span>
                                <span className="font-semibold text-slate-900 tabular-nums">₹{subtotalMRP.toLocaleString('en-IN')}</span>
                            </div>
                            {productSavings > 0 && (
                                <div className="flex justify-between text-xs text-emerald-700">
                                    <span>Item Discounts</span>
                                    <span className="font-semibold tabular-nums">-₹{productSavings.toLocaleString('en-IN')}</span>
                                </div>
                            )}
                            <div className="flex justify-between text-xs font-bold text-slate-900 border-y border-slate-100 py-2">
                                <span>Merchandise Subtotal</span>
                                <span className="tabular-nums">₹{subtotalActual.toLocaleString('en-IN')}</span>
                            </div>
                            <div className="flex justify-between text-xs text-slate-500">
                                <span>Shipping</span>
                                <span className="font-semibold text-slate-900 tabular-nums">
                                    {Number(order.shipping_price || 0) === 0 ? 'Free (₹0)' : `₹${Number(order.shipping_price).toLocaleString('en-IN')}`}
                                </span>
                            </div>
                            {Number(order.additional_charges) > 0 && (
                                <div className="flex justify-between text-xs text-slate-600">
                                    <span>{order.additional_charges_label || 'Extra charges'}</span>
                                    <span className="font-semibold tabular-nums">₹{Number(order.additional_charges).toLocaleString('en-IN')}</span>
                                </div>
                            )}
                            {promoDiscount > 0 && (
                                <div className="flex items-start justify-between gap-3 text-xs text-emerald-700">
                                    <div className="min-w-0 space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                                            <span>{promoDisplay?.title || 'Promo Coupon'}</span>
                                            {promoDisplay?.badge && (
                                                <span className="inline-flex items-center rounded bg-pink-50 border border-pink-200 px-1.5 py-0.5 text-[10px] font-bold text-[#fc2779]">
                                                    {promoDisplay.badge}
                                                </span>
                                            )}
                                        </div>
                                        {(promoDisplay?.code || order.promo_code) && (
                                            <p className="font-mono text-[10px] font-semibold text-slate-500">
                                                {promoDisplay?.code || order.promo_code}
                                            </p>
                                        )}
                                    </div>
                                    <span className="font-semibold tabular-nums shrink-0">-₹{promoDiscount.toLocaleString('en-IN')}</span>
                                </div>
                            )}
                            {bxgyDiscount > 0 && (
                                <div className="flex justify-between gap-3 text-xs text-pink-600 font-semibold">
                                    <span className="truncate">{bxgyLabel}</span>
                                    <span className="tabular-nums shrink-0">-₹{bxgyDiscount.toLocaleString('en-IN')}</span>
                                </div>
                            )}
                            {discounts.manual > 0 && (
                                <div className="flex items-start justify-between gap-3 text-xs text-emerald-700">
                                    <div className="min-w-0">
                                        <p className="font-semibold">Manual Discount</p>
                                        {discounts.reason && (
                                            <p className="text-[10px] text-slate-500 break-words">{discounts.reason}</p>
                                        )}
                                    </div>
                                    <span className="font-semibold tabular-nums shrink-0">-₹{discounts.manual.toLocaleString('en-IN')}</span>
                                </div>
                            )}
                            {giftCardDiscount > 0 && (
                                <div className="flex justify-between text-xs text-slate-700 font-semibold">
                                    <span>Gift Card</span>
                                    <span className="tabular-nums">-₹{giftCardDiscount.toLocaleString('en-IN')}</span>
                                </div>
                            )}
                            {coinDiscount > 0 && (
                                <div className="flex justify-between text-xs text-amber-700 font-semibold">
                                    <span>M Coins</span>
                                    <span className="tabular-nums">-₹{coinDiscount.toLocaleString('en-IN')}</span>
                                </div>
                            )}

                            <div className="pt-3 border-t-2 border-slate-900 flex items-end justify-between gap-3">
                                <div>
                                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Net Payable</p>
                                    <p className="text-xs font-black text-slate-900 uppercase mt-0.5">{order.payment_method}</p>
                                    {order.razorpay_payment_id && (
                                        <p className="text-[10px] font-mono text-slate-400 mt-0.5 break-all">ID: {order.razorpay_payment_id}</p>
                                    )}
                                </div>
                                <div className="text-right">
                                    {totalSaved > 0 && (
                                        <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700 tabular-nums mb-1">
                                            Saved ₹{totalSaved.toLocaleString('en-IN')}
                                        </span>
                                    )}
                                    <p className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 tabular-nums">
                                        ₹{Number(order.total).toLocaleString('en-IN')}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* QR & FOOTER */}
                <div className={`mt-6 flex flex-col items-center gap-3 ${isThermal ? 'border-t border-dotted pt-4' : 'mt-8 pt-8 border-t border-slate-50 gap-4'}`}>
                    <QRCodeSVG value={`https://themakeupstorewangkhei.com/track/${id}`} size={isThermal ? 50 : 80} />
                    <div className="text-center">
                        <p className="text-[8px] font-black text-slate-900 uppercase tracking-widest leading-none">Live Tracking Available</p>
                        {!isThermal && <p className="text-[7px] text-slate-400 mt-2 uppercase font-bold">Authorized computer generated invoice</p>}
                    </div>
                </div>

                {!isThermal && (
                    <div className="mt-8 flex justify-between items-center text-[7px] font-black text-slate-300 uppercase tracking-[0.3em] pt-4 border-t border-slate-50">
                        <div className="flex items-center gap-2"><ShieldCheck className="w-3 h-3" /> Secure Record</div>
                        <div className="flex items-center gap-2"><Globe className="w-3 h-3" /> makeupstorewangkhei.com</div>
                    </div>
                )}
            </div>

            {/* REFUND MODAL */}
            {showRefundModal && (
                <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm">
                    <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-sm w-full max-w-lg mx-0 sm:mx-4 p-4 sm:p-6 space-y-4 sm:space-y-5 max-h-[90vh] overflow-y-auto">
                        <div className="flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-slate-900">Refund Items</h3>
                            <button onClick={() => setShowRefundModal(false)} className="h-8 w-8 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 transition-colors">
                                <X className="w-4 h-4 text-slate-500 stroke-[1.5]" />
                            </button>
                        </div>

                        <p className="text-xs text-slate-500">Refund amounts use the discounted amount paid. Free gifts have no cash refund. Check that any required gift is returned when accepting qualifying product returns.</p>
                        <div className="space-y-3">
                            {order.order_items?.map((item: any) => {
                                const remaining = item.quantity - (item.refunded_quantity || 0)
                                if (remaining <= 0) return null
                                return (
                                    <div key={item.id} className="flex items-center gap-3 p-3 rounded-xl border border-slate-100">
                                        <input
                                            type="checkbox"
                                            checked={(refundSelections[item.id] || 0) > 0}
                                            onChange={(e) => {
                                                setRefundSelections(prev => ({
                                                    ...prev,
                                                    [item.id]: e.target.checked ? remaining : 0,
                                                }))
                                            }}
                                            className="w-4 h-4 rounded border-slate-300 text-rose-500 focus:ring-rose-200"
                                        />
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-semibold text-slate-900 truncate">{item.product_name}</p>
                                            <p className="text-xs text-slate-500">{item.variant_title} — ₹{Number(item.unit_price).toLocaleString()} each</p>
                                            {(item.refunded_quantity || 0) > 0 && (
                                                <p className="text-xs text-amber-600 font-medium">Already refunded: {item.refunded_quantity} of {item.quantity}</p>
                                            )}
                                        </div>
                                        {(refundSelections[item.id] || 0) > 0 && (
                                            <div className="flex items-center gap-1">
                                                <button
                                                    onClick={() => setRefundSelections(prev => ({ ...prev, [item.id]: Math.max(0, (prev[item.id] || 0) - 1) }))}
                                                    className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-50 text-sm font-semibold"
                                                >−</button>
                                                <span className="w-8 text-center text-sm font-semibold text-slate-900">{refundSelections[item.id]}</span>
                                                <button
                                                    onClick={() => setRefundSelections(prev => ({ ...prev, [item.id]: Math.min(remaining, (prev[item.id] || 0) + 1) }))}
                                                    className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-50 text-sm font-semibold"
                                                >+</button>
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-slate-500 tracking-normal">Refund Method</label>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => setRefundMethod("razorpay")}
                                    className={`flex-1 h-10 rounded-xl border text-xs font-semibold tracking-normal transition-colors ${
                                        refundMethod === "razorpay"
                                            ? "bg-rose-50 text-rose-700 border-rose-200"
                                            : "bg-white text-slate-500 border-slate-200 hover:border-slate-300"
                                    }`}
                                >Razorpay</button>
                                <button
                                    onClick={() => setRefundMethod("gpay")}
                                    className={`flex-1 h-10 rounded-xl border text-xs font-semibold tracking-normal transition-colors ${
                                        refundMethod === "gpay"
                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                            : "bg-white text-slate-500 border-slate-200 hover:border-slate-300"
                                    }`}
                                ><Wallet className="w-4 h-4 inline mr-1 stroke-[1.5]" /> GPay</button>
                                <button
                                    onClick={() => setRefundMethod("wallet")}
                                    className={`flex-1 h-10 rounded-xl border text-xs font-semibold tracking-normal transition-colors ${
                                        refundMethod === "wallet"
                                            ? "bg-pink-50 text-pink-700 border-pink-200"
                                            : "bg-white text-slate-500 border-slate-200 hover:border-slate-300"
                                    }`}
                                ><Wallet className="w-4 h-4 inline mr-1 stroke-[1.5]" /> M Wallet</button>
                            </div>
                        </div>

                        {refundMethod === "wallet" && (
                            <p className="rounded-xl border border-pink-200 bg-pink-50/70 px-3 py-2 text-xs text-pink-800">
                                Credits the refund instantly to the customer&apos;s M Wallet balance (M Cash `₹`) and restores item inventory.
                            </p>
                        )}

                        {refundMethod === "gpay" && (
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-slate-500 tracking-normal">Transaction ID</label>
                                <Input
                                    placeholder="Enter GPay transaction ID..."
                                    value={refundTransactionId}
                                    onChange={(e) => setRefundTransactionId(e.target.value)}
                                    className="h-11 rounded-xl border-slate-200 bg-slate-50 text-sm"
                                />
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-slate-500 tracking-normal">Reason (optional)</label>
                            <textarea
                                placeholder="e.g. Customer requested partial refund for damaged item"
                                value={refundReason}
                                onChange={(e) => setRefundReason(e.target.value)}
                                rows={2}
                                className="w-full h-20 rounded-xl border border-slate-200 bg-slate-50 text-sm p-3 focus:outline-none focus:ring-2 focus:ring-slate-200 resize-none"
                            />
                        </div>

                        {(() => {
                            const total = order.order_items?.reduce((acc: number, item: any) => {
                                const qty = refundSelections[item.id] || 0
                                if(!qty)return acc
                                try{return acc+refundableLineAmount(item,qty)}catch{return acc}
                            }, 0) || 0
                            return total > 0 ? (
                                <div className="flex items-center justify-between p-3 rounded-xl bg-rose-50 border border-rose-200">
                                    <span className="text-xs font-semibold text-rose-700 tracking-normal">Refund Amount</span>
                                    <span className="text-lg font-semibold text-rose-700">₹{total.toLocaleString()}</span>
                                </div>
                            ) : null
                        })()}

                        <div className="flex gap-3 justify-end">
                            <Button variant="outline" onClick={() => setShowRefundModal(false)} className="rounded-xl h-10 px-6 text-xs font-semibold">
                                Cancel
                            </Button>
                            <Button
                                onClick={async () => {
                                    const selectedItems = Object.entries(refundSelections)
                                        .filter(([_, qty]) => qty > 0)
                                        .map(([itemId, quantity]) => ({ itemId, quantity })).sort((a,b)=>a.itemId.localeCompare(b.itemId))

                                    if (selectedItems.length === 0) {
                                        toast.error("Select at least one item to refund")
                                        return
                                    }
                                    if (refundMethod === "gpay" && !refundTransactionId.trim()) {
                                        toast.error("Enter the GPay transaction ID")
                                        return
                                    }

                                    const fingerprint=JSON.stringify({selection:selectedItems,method:refundMethod})
                                    if(refundAttempt.current?.fingerprint!==fingerprint)refundAttempt.current={fingerprint,key:crypto.randomUUID()}
                                    setProcessingRefund(true)
                                    const res = await processPartialRefund(
                                        id as string,
                                        selectedItems,
                                        refundReason,
                                        refundMethod,
                                        refundMethod === "gpay" ? refundTransactionId.trim() : undefined,
                                        refundAttempt.current.key
                                    )
                                    setProcessingRefund(false)

                                    if (res.success) {
                                        toast.success(`Refund of ₹${res.amount?.toLocaleString()} processed`)
                                        setShowRefundModal(false)
                                        const { data } = await supabase
                                            .from('orders')
                                            .select('*, order_items(*)')
                                            .eq('id', id)
                                            .single()
                                        if (data) setOrder(data)
                                    } else {
                                        toast.error(res.message || "Refund failed")
                                    }
                                }}
                                disabled={processingRefund}
                                className="rounded-xl h-10 px-6 bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white disabled:opacity-50"
                            >
                                {processingRefund ? <Loader2 className="w-4 h-4 animate-spin stroke-[1.5]" /> : "Process Refund"}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
