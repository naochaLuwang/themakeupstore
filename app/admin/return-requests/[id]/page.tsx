import { createClient } from "@/utils/supabase/server"
import { notFound } from "next/navigation"
import Image from "next/image"
import Link from "next/link"
import {
    ArrowLeft,
    CheckCircle,
    XCircle,
    AlertTriangle,
    Banknote,
    ExternalLink,
    Clock,
    Wallet,
} from "lucide-react"
import { updateReturnStatus, markRefunded } from "../actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

const STATUS_COLORS: Record<string, string> = {
    pending: "bg-amber-100 text-amber-800 border-amber-200",
    approved: "bg-emerald-100 text-emerald-800 border-emerald-200",
    rejected: "bg-red-100 text-red-800 border-red-200",
    refunded: "bg-blue-100 text-blue-800 border-blue-200",
}

const STATUS_ICONS: Record<string, React.ReactNode> = {
    pending: <AlertTriangle className="w-4 h-4 stroke-[1.5]" />,
    approved: <CheckCircle className="w-4 h-4 stroke-[1.5]" />,
    rejected: <XCircle className="w-4 h-4 stroke-[1.5]" />,
    refunded: <Banknote className="w-4 h-4 stroke-[1.5]" />,
}

export default async function ReturnRequestDetailPage({
    params,
}: {
    params: Promise<{ id: string }>
}) {
    const { id } = await params
    const supabase = await createClient()

    const { data: req } = await supabase
        .from("return_requests")
        .select(`
            *,
            return_status_logs(id, status, note, created_at),
            orders(
                id, status, total, shipping_price, shipping_address, payment_method, razorpay_payment_id, created_at
            ),
            products(name, thumbnail_url)
        `)
        .eq("id", id)
        .single()

    if (!req) notFound()

    const { data: exchangeVariant } = req.exchange_variant_id
        ? await supabase
            .from("product_variants")
            .select("title, sku, image_url, stock")
            .eq("id", req.exchange_variant_id)
            .maybeSingle()
        : { data: null }

    const addr = (req.orders?.shipping_address as any) || {}
    const images: string[] = req.images || []
    const isExchange = req.request_type === "exchange"
    const replacementStock = exchangeVariant?.stock ?? null

    return (
        <div className="p-8 space-y-8 bg-slate-50/50 min-h-screen">
            {/* Back + Header */}
            <div className="flex items-center justify-between">
                <Link
                    href="/admin/return-requests"
                    className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900 transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 stroke-[1.5]" />
                    Back to Return Requests
                </Link>
                <div className="flex items-center gap-3">
                    <Badge
                        variant="outline"
                        className={`gap-1.5 px-3 py-1 text-xs font-semibold tracking-normal ${STATUS_COLORS[req.status] || "bg-slate-100 text-slate-600"}`}
                    >
                        {STATUS_ICONS[req.status]}
                        {req.status}
                    </Badge>
                </div>
            </div>

            <div className="grid grid-cols-3 gap-8">
                {/* Left column: Product + Customer + Images */}
                <div className="col-span-2 space-y-6">
                    {/* Replacement Shade (exchanges only) */}
                    {isExchange && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-6 shadow-sm">
                            <div className="flex items-center justify-between gap-3 mb-4">
                                <h2 className="text-xs font-semibold tracking-normal text-amber-800">Replacement Shade Requested</h2>
                                {req.status === "approved" && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                                        <CheckCircle className="w-3.5 h-3.5 stroke-[1.5]" />
                                        Stock reserved
                                    </span>
                                )}
                            </div>
                            <div className="flex gap-4">
                                {exchangeVariant?.image_url ? (
                                    <Image
                                        src={exchangeVariant.image_url}
                                        alt={exchangeVariant.title || "Replacement shade"}
                                        width={72}
                                        height={72}
                                        className="rounded-xl object-cover bg-white border border-amber-100"
                                    />
                                ) : (
                                    <div className="w-[72px] h-[72px] rounded-xl bg-white border border-amber-100 shrink-0" />
                                )}
                                <div className="min-w-0">
                                    <p className="text-base font-black tracking-tight text-slate-900">
                                        {exchangeVariant?.title || (req.exchange_variant_id ? "Unknown shade" : "No shade selected")}
                                    </p>
                                    {exchangeVariant?.sku && (
                                        <p className="text-xs font-mono text-slate-500 mt-0.5">{exchangeVariant.sku}</p>
                                    )}
                                    {exchangeVariant ? (
                                        replacementStock !== null && replacementStock > 0 ? (
                                            <p className="mt-2 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                                                In stock: {replacementStock}
                                            </p>
                                        ) : (
                                            <p className="mt-2 inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">
                                                Out of stock
                                            </p>
                                        )
                                    ) : (
                                        <p className="mt-2 text-sm text-red-600">
                                            This shade is no longer available. Reject the exchange or pick a new shade with the customer.
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Product Info */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                        <h2 className="text-xs font-semibold tracking-normal text-slate-500 mb-4">Product</h2>
                        <div className="flex gap-4">
                            {req.products?.thumbnail_url && (
                                <Image
                                    src={req.products.thumbnail_url}
                                    alt={req.products.name || ""}
                                    width={80}
                                    height={80}
                                    className="rounded-lg object-cover bg-slate-100"
                                />
                            )}
                            <div>
                                <p className="font-semibold text-slate-900">{req.products?.name || "Unknown"}</p>
                                {req.product_variant_id && (
                                    <p className="text-sm text-slate-500 mt-1">Variant ID: {req.product_variant_id.split("-")[0]}</p>
                                )}
                                <p className="text-xs text-slate-500 font-mono mt-1">ID: {req.id}</p>
                                <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">
                                    <span className={`rounded-full border px-2 py-0.5 ${
                                        req.request_type === "exchange"
                                            ? "border-amber-200 bg-amber-50 text-amber-700"
                                            : "border-slate-200 bg-slate-50 text-slate-600"
                                    }`}>
                                        {req.request_type === "exchange" ? "Exchange" : "Return"}
                                    </span>
                                    <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-slate-600">
                                        {req.return_method === "store" ? "Drop at store" : "Home pickup"}
                                    </span>
                                    {!isExchange && (
                                        <span className={`rounded-full border px-2 py-0.5 ${
                                            req.preferred_refund_method === "wallet"
                                                ? "border-pink-200 bg-pink-50 text-pink-700"
                                                : "border-slate-200 bg-white text-slate-600"
                                        }`}>
                                            {req.preferred_refund_method === "wallet"
                                                ? "Refund to: M Wallet"
                                                : "Refund to: Original method"}
                                        </span>
                                    )}
                                </div>
                                {isExchange && (
                                    <p className="mt-2 text-sm text-slate-600">
                                        Wants instead: <span className="font-semibold text-slate-900">{exchangeVariant?.title || req.exchange_variant_id || "—"}</span>
                                        {exchangeVariant?.sku ? ` · ${exchangeVariant.sku}` : ""}
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Customer Info */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                        <h2 className="text-xs font-semibold tracking-normal text-slate-500 mb-4">Customer</h2>
                        <div className="grid grid-cols-2 gap-4 text-sm">
                            <div>
                                <p className="text-xs font-semibold tracking-normal text-slate-500">Name</p>
                                <p className="font-medium text-slate-900">{addr.full_name || "—"}</p>
                            </div>
                            <div>
                                <p className="text-xs font-semibold tracking-normal text-slate-500">Phone</p>
                                <p className="font-medium text-slate-900">{addr.phone || "—"}</p>
                            </div>
                            <div className="col-span-2">
                                <p className="text-xs font-semibold tracking-normal text-slate-500">Address</p>
                                <p className="font-medium text-slate-900">
                                    {[addr.street, addr.city, addr.state, addr.pincode].filter(Boolean).join(", ") || "—"}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Reason */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                        <h2 className="text-xs font-semibold tracking-normal text-slate-500 mb-4">
                            {req.request_type === "exchange" ? "Exchange Reason" : "Return Reason"}
                        </h2>
                        <p className="text-sm text-slate-700 leading-relaxed">{req.reason}</p>
                    </div>

                    {/* Images */}
                    {images.length > 0 && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                            <h2 className="text-xs font-semibold tracking-normal text-slate-500 mb-4">
                                Proof Images ({images.length})
                            </h2>
                            <div className="grid grid-cols-3 gap-3">
                                {images.map((url, i) => (
                                    <a
                                        key={i}
                                        href={url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="group relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-50"
                                    >
                                        <Image
                                            src={url}
                                            alt={`Proof image ${i + 1}`}
                                            fill
                                            className="object-cover transition-transform duration-300"
                                        />
                                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                                            <ExternalLink className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-lg stroke-[1.5]" />
                                        </div>
                                    </a>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Timeline */}
                    {req.return_status_logs?.length > 0 && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                            <h2 className="text-xs font-semibold tracking-normal text-slate-500 mb-4">Activity Timeline</h2>
                            <div className="space-y-4">
                                {req.return_status_logs
                                    .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
                                    .map((log: any, i: number) => (
                                        <div key={log.id} className="flex gap-3">
                                            <div className="flex flex-col items-center">
                                                <div
                                                    className={`w-3 h-3 rounded-full border-2 ${
                                                        STATUS_COLORS[log.status]
                                                            ? "border-emerald-500 bg-emerald-100"
                                                            : "border-slate-300 bg-slate-100"
                                                    }`}
                                                />
                                                {i < req.return_status_logs.length - 1 && (
                                                    <div className="w-0.5 flex-1 bg-slate-200 mt-1" />
                                                )}
                                            </div>
                                            <div className="pb-4">
                                                <div className="flex items-center gap-2">
                                                    <Badge
                                                        variant="outline"
                                                        className={`gap-1 px-2 py-0.5 text-xs font-semibold tracking-normal ${STATUS_COLORS[log.status] || "bg-slate-100 text-slate-600"}`}
                                                    >
                                                        {log.status}
                                                    </Badge>
                                                    <span className="text-xs text-slate-500 flex items-center gap-1">
                                                        <Clock className="w-4 h-4 stroke-[1.5]" />
                                                        {new Date(log.created_at).toLocaleString("en-IN", {
                                                            day: "numeric",
                                                            month: "short",
                                                            year: "numeric",
                                                            hour: "2-digit",
                                                            minute: "2-digit",
                                                        })}
                                                    </span>
                                                </div>
                                                {log.note && (
                                                    <p className="text-sm text-slate-600 mt-1 ml-0.5">{log.note}</p>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Right column: Actions + Order Info */}
                <div className="space-y-6">
                    {/* Actions Card */}
                    {req.status === "pending" && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                            <h2 className="text-xs font-semibold tracking-normal text-slate-500 mb-4">Actions</h2>
                            <div className="space-y-3">
                                <form action={updateReturnStatus}>
                                    <input type="hidden" name="id" value={req.id} />
                                    <input type="hidden" name="status" value="approved" />
                                    <Button type="submit" variant="default" className="w-full bg-emerald-600 hover:bg-emerald-700 text-white gap-2">
                                        <CheckCircle className="w-4 h-4 stroke-[1.5]" />
                                        {isExchange ? "Approve Exchange" : "Approve Return"}
                                    </Button>
                                </form>
                                <form action={updateReturnStatus}>
                                    <input type="hidden" name="id" value={req.id} />
                                    <input type="hidden" name="status" value="rejected" />
                                    <Button type="submit" variant="outline" className="w-full text-red-600 border-red-200 hover:bg-red-50 gap-2">
                                        <XCircle className="w-4 h-4 stroke-[1.5]" />
                                        {isExchange ? "Reject Exchange" : "Reject Return"}
                                    </Button>
                                </form>
                            </div>
                        </div>
                    )}

                    {req.status === "approved" && isExchange && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                            <h2 className="text-xs font-semibold tracking-normal text-slate-500 mb-4">Exchange Approved</h2>
                            <p className="text-sm text-slate-600 leading-relaxed">
                                Replacement stock is reserved. No refund is started for an exchange.
                            </p>
                            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                                <p className="text-xs font-semibold tracking-normal text-slate-500">Replacement shade</p>
                                <p className="font-semibold text-slate-900 mt-0.5">{exchangeVariant?.title || "—"}</p>
                                {exchangeVariant?.sku && <p className="text-xs font-mono text-slate-500">{exchangeVariant.sku}</p>}
                            </div>
                            <p className="mt-4 text-xs text-slate-500">
                                Send the replacement shade when the returned item arrives.
                            </p>
                        </div>
                    )}

                    {req.status === "approved" && !isExchange && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
                            <div>
                                <h2 className="text-xs font-semibold tracking-normal text-slate-500 mb-1">Initiate Refund</h2>
                                {req.preferred_refund_method === "wallet" && (
                                    <p className="text-xs font-medium text-pink-700">
                                        Customer requested an instant M Wallet refund.
                                    </p>
                                )}
                            </div>
                            <form action={markRefunded} className="space-y-2">
                                <input type="hidden" name="id" value={req.id} />
                                <input type="hidden" name="refund_to" value="wallet" />
                                <Button
                                    type="submit"
                                    variant="default"
                                    className="w-full bg-[#FC2779] hover:bg-[#e11d6b] text-white gap-2"
                                >
                                    <Wallet className="w-4 h-4 stroke-[1.5]" />
                                    Refund to M Wallet (Instant)
                                </Button>
                                <p className="text-[11px] text-slate-500">
                                    Credits net item amount to customer&apos;s M Wallet and restores stock automatically.
                                </p>
                            </form>
                            <div className="relative py-1">
                                <div className="absolute inset-0 flex items-center">
                                    <span className="w-full border-t border-slate-200" />
                                </div>
                                <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
                                    <span className="bg-white px-2 text-slate-400 font-semibold">or record external refund</span>
                                </div>
                            </div>
                            <form action={markRefunded} className="space-y-4">
                                <input type="hidden" name="id" value={req.id} />
                                <input type="hidden" name="refund_to" value="original" />
                                <div>
                                    <label className="text-xs font-medium text-slate-500 mb-1.5 block">
                                        Transaction ID <span className="text-rose-400">*</span>
                                    </label>
                                    <input
                                        name="transaction_id"
                                        placeholder="e.g. TXN123456789"
                                        required
                                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-200 focus:border-rose-300 transition-colors"
                                    />
                                </div>
                                <Button type="submit" variant="outline" className="w-full border-slate-200 text-slate-800 hover:bg-slate-50 gap-2">
                                    <Banknote className="w-4 h-4 stroke-[1.5]" />
                                    Mark as Refunded
                                </Button>
                            </form>
                        </div>
                    )}

                    {/* Order Info */}
                    {req.orders && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                            <h2 className="text-xs font-semibold tracking-normal text-slate-500 mb-4">Order Info</h2>
                            <div className="space-y-2 text-sm">
                                <div className="flex justify-between">
                                    <span className="text-slate-500">Order ID</span>
                                    <span className="font-mono text-xs text-slate-900">{req.orders.id?.split("-")[0]}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-500">Total</span>
                                    <span className="font-semibold text-slate-900">₹{Math.round(req.orders.total || 0)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-500">Shipping</span>
                                    <span className="text-slate-900">{req.orders.shipping_price ? `₹${req.orders.shipping_price}` : "FREE"}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-500">Payment</span>
                                    <span className="text-slate-900">{req.orders.payment_method || "—"}</span>
                                </div>
                                {req.orders.razorpay_payment_id && (
                                    <div className="flex justify-between">
                                        <span className="text-slate-500">Payment ID</span>
                                        <code className="text-xs font-mono text-slate-800 bg-slate-50 px-1.5 py-0.5 rounded">{req.orders.razorpay_payment_id}</code>
                                    </div>
                                )}
                                <div className="flex justify-between">
                                    <span className="text-slate-500">Items</span>
                                    <span className="text-slate-900">—</span>
                                </div>
                                {req.transaction_id && (
                                    <div className="flex justify-between pt-2 border-t border-slate-100">
                                        <span className="text-slate-500">Transaction ID</span>
                                        <code className="text-xs font-mono text-slate-800 bg-slate-50 px-1.5 py-0.5 rounded">
                                            {req.transaction_id}
                                        </code>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Submitted Date */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                        <h2 className="text-xs font-semibold tracking-normal text-slate-500 mb-4">Submitted</h2>
                        <p className="text-sm font-medium text-slate-900">
                            {new Date(req.created_at).toLocaleDateString("en-IN", {
                                day: "numeric",
                                month: "long",
                                year: "numeric",
                            })}
                        </p>
                        <p className="text-xs text-slate-500">
                            {new Date(req.created_at).toLocaleTimeString("en-IN", {
                                hour: "2-digit",
                                minute: "2-digit",
                            })}
                        </p>
                    </div>
                </div>
            </div>
        </div>
    )
}
