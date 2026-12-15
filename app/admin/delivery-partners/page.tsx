"use client"

import { useState, useEffect, useMemo, useCallback } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
    Search,
    Plus,
    Trash2,
    Pencil,
    Check,
    X,
    Truck,
    Copy,
    Printer,
    Banknote,
    CheckCircle2,
    Phone,
    RefreshCw,
    ExternalLink,
    AlertCircle,
} from "lucide-react"
import { toast } from "sonner"
import {
    getDeliveryPartners,
    createDeliveryPartner,
    updateDeliveryPartner,
    deleteDeliveryPartner,
    getRiderManifestData,
    assignOrderToRider,
    settleRiderCodOrder,
    type ManifestWindow,
} from "@/app/actions/delivery-partners"
import {
    computeManifestSummary,
    formatOrderAddressLine,
    formatWhatsAppRunSheet,
    isCodOrder,
    type ManifestOrderRow,
} from "@/lib/rider-manifest"

type TabMode = "manifest" | "partners"

interface DeliveryPartnerRow {
    id: string
    name: string
    is_active: boolean
    created_at?: string
}

const WINDOW_OPTIONS: Array<{ id: ManifestWindow; label: string }> = [
    { id: "today", label: "Today" },
    { id: "yesterday", label: "Yesterday" },
    { id: "7d", label: "Last 7 Days" },
    { id: "unsettled", label: "Pending COD" },
]

export default function DeliveryPartnersPage() {
    const [tab, setTab] = useState<TabMode>("manifest")
    const [partners, setPartners] = useState<DeliveryPartnerRow[]>([])
    const [assignedOrders, setAssignedOrders] = useState<ManifestOrderRow[]>([])
    const [unassignedOrders, setUnassignedOrders] = useState<ManifestOrderRow[]>([])
    const [manifestWindow, setManifestWindow] = useState<ManifestWindow>("today")
    const [selectedPartnerId, setSelectedPartnerId] = useState<string>("all")
    const [loading, setLoading] = useState(true)
    const [assigningId, setAssigningId] = useState<string | null>(null)
    const [settlingOrder, setSettlingOrder] = useState<ManifestOrderRow | null>(null)
    const [searchQuery, setSearchQuery] = useState("")
    const [newName, setNewName] = useState("")
    const [copiedSheet, setCopiedSheet] = useState(false)

    const loadAll = useCallback(async () => {
        setLoading(true)
        try {
            if (tab === "manifest") {
                const data = await getRiderManifestData({
                    window: manifestWindow,
                    partnerId: selectedPartnerId === "all" ? null : selectedPartnerId,
                })
                setPartners(data.partners || [])
                setAssignedOrders(data.assignedOrders || [])
                setUnassignedOrders(data.unassignedOrders || [])
            } else {
                const data = await getDeliveryPartners()
                setPartners(data || [])
            }
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to load delivery data")
        } finally {
            setLoading(false)
        }
    }, [tab, manifestWindow, selectedPartnerId])

    useEffect(() => {
        void loadAll()
    }, [loadAll])

    const activePartners = useMemo(() => partners.filter((p) => p.is_active), [partners])
    const filteredPartners = useMemo(
        () => partners.filter((p) => p.name.toLowerCase().includes(searchQuery.toLowerCase())),
        [partners, searchQuery],
    )
    const manifestSummary = useMemo(() => computeManifestSummary(assignedOrders), [assignedOrders])

    const selectedPartnerName = useMemo(() => {
        if (selectedPartnerId === "all") return "All Riders"
        return partners.find((p) => p.id === selectedPartnerId)?.name || "Rider"
    }, [partners, selectedPartnerId])

    async function handleAddPartner() {
        if (!newName.trim()) return toast.error("Name is required")
        try {
            await createDeliveryPartner({ name: newName.trim() })
            toast.success("Delivery partner added")
            setNewName("")
            await loadAll()
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to add partner")
        }
    }

    async function handleAssign(orderId: string, partnerId: string) {
        if (!partnerId) return
        setAssigningId(orderId)
        try {
            await assignOrderToRider(orderId, partnerId)
            toast.success("Order assigned to rider")
            await loadAll()
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Could not assign rider")
        } finally {
            setAssigningId(null)
        }
    }

    async function handleCopyRunSheet() {
        if (assignedOrders.length === 0) {
            toast.error("No orders in the current run sheet")
            return
        }
        const label = WINDOW_OPTIONS.find((w) => w.id === manifestWindow)?.label || "Today"
        const text = formatWhatsAppRunSheet(selectedPartnerName, assignedOrders, label)
        try {
            await navigator.clipboard.writeText(text)
            setCopiedSheet(true)
            toast.success("WhatsApp run sheet copied")
            setTimeout(() => setCopiedSheet(false), 2000)
        } catch {
            toast.error("Could not copy to clipboard")
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
                <div className="space-y-1">
                    <h1 className="text-slate-900 text-2xl font-black tracking-tight">Delivery Partners &amp; Run Sheets</h1>
                    <p className="text-sm text-slate-500">
                        Assign local dispatches, share rider drop lists, and reconcile COD cash collection
                    </p>
                </div>

                <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm w-fit">
                    <button
                        type="button"
                        onClick={() => setTab("manifest")}
                        className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                            tab === "manifest" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                        Run Sheet &amp; COD
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab("partners")}
                        className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                            tab === "partners" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                        Manage Partners ({partners.length})
                    </button>
                </div>
            </div>

            {tab === "manifest" ? (
                <div className="space-y-6">
                    {/* Filters & Actions */}
                    <div className="rounded-2xl border bg-white p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
                        <div className="flex flex-wrap items-center gap-2">
                            {WINDOW_OPTIONS.map((w) => (
                                <button
                                    key={w.id}
                                    type="button"
                                    onClick={() => setManifestWindow(w.id)}
                                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                                        manifestWindow === w.id
                                            ? "border-slate-900 bg-slate-900 text-white"
                                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                    }`}
                                >
                                    {w.label}
                                </button>
                            ))}

                            <select
                                aria-label="Filter by delivery partner"
                                value={selectedPartnerId}
                                onChange={(e) => setSelectedPartnerId(e.target.value)}
                                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800"
                            >
                                <option value="all">All Riders / Partners</option>
                                {partners.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.name}{p.is_active ? "" : " (Inactive)"}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => void loadAll()}
                                disabled={loading}
                                className="h-9 rounded-lg border-slate-200 text-xs font-semibold"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
                                Refresh
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleCopyRunSheet}
                                disabled={assignedOrders.length === 0}
                                className="h-9 rounded-lg border-slate-200 text-xs font-semibold"
                            >
                                {copiedSheet ? <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 mr-1.5" />}
                                Copy WhatsApp Sheet
                            </Button>
                            <Button
                                type="button"
                                onClick={() => window.print()}
                                disabled={assignedOrders.length === 0}
                                className="h-9 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                            >
                                <Printer className="w-3.5 h-3.5 mr-1.5" />
                                Print Manifest
                            </Button>
                        </div>
                    </div>

                    {/* Summary Stats */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="rounded-2xl border bg-white p-5 shadow-sm">
                            <p className="text-xs font-semibold text-slate-500">Assigned Stops</p>
                            <p className="mt-1 text-2xl font-black tracking-tight text-slate-900 tabular-nums">
                                {manifestSummary.totalStops}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-400">
                                {manifestSummary.codOrders} COD · {manifestSummary.prepaidOrders} Prepaid
                            </p>
                        </div>
                        <div className="rounded-2xl border bg-white p-5 shadow-sm">
                            <p className="text-xs font-semibold text-slate-500">COD Expected</p>
                            <p className="mt-1 text-2xl font-black tracking-tight text-slate-900 tabular-nums">
                                ₹{manifestSummary.codExpected.toLocaleString("en-IN")}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-400">{manifestSummary.codOrders} COD orders</p>
                        </div>
                        <div className="rounded-2xl border bg-white p-5 shadow-sm">
                            <p className="text-xs font-semibold text-slate-500">Cash Settled</p>
                            <p className="mt-1 text-2xl font-black tracking-tight text-emerald-600 tabular-nums">
                                ₹{manifestSummary.codSettled.toLocaleString("en-IN")}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-400">Reconciled with store</p>
                        </div>
                        <div className="rounded-2xl border bg-white p-5 shadow-sm">
                            <p className="text-xs font-semibold text-slate-500">Pending Cash</p>
                            <p className={`mt-1 text-2xl font-black tracking-tight tabular-nums ${manifestSummary.codPending > 0 ? "text-amber-600" : "text-slate-900"}`}>
                                ₹{manifestSummary.codPending.toLocaleString("en-IN")}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-400">Outstanding with rider</p>
                        </div>
                    </div>

                    {/* Print Heading */}
                    <div className="hidden print:block border-b pb-3">
                        <h2 className="text-lg font-bold text-slate-900">
                            The Makeup Store — Rider Manifest ({selectedPartnerName})
                        </h2>
                        <p className="text-xs text-slate-600">
                            Stops: {manifestSummary.totalStops} | COD Expected: ₹{manifestSummary.codExpected.toLocaleString("en-IN")} | Pending COD: ₹{manifestSummary.codPending.toLocaleString("en-IN")}
                        </p>
                    </div>

                    {/* Unassigned Ready Orders */}
                    {unassignedOrders.length > 0 && (
                        <div className="rounded-2xl border bg-white overflow-hidden shadow-sm print:hidden">
                            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-amber-50/50">
                                <div className="flex items-center gap-2">
                                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                                    <div>
                                        <h2 className="text-sm font-bold text-slate-900">
                                            Ready for Dispatch — Unassigned ({unassignedOrders.length})
                                        </h2>
                                        <p className="text-xs text-slate-500">
                                            Confirmed, packed, or active delivery orders without a rider assigned yet
                                        </p>
                                    </div>
                                </div>
                            </div>
                            <div className="divide-y divide-slate-100">
                                {unassignedOrders.slice(0, 12).map((order) => {
                                    const name = order.shipping_address?.full_name || order.profiles?.full_name || "Customer"
                                    const phone = order.shipping_address?.phone || order.profiles?.phone || ""
                                    return (
                                        <div key={order.id} className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <Link
                                                        href={`/admin/orders/${order.id}`}
                                                        className="text-xs font-bold text-slate-900 hover:text-pink-600 inline-flex items-center gap-1"
                                                    >
                                                        MUS-{order.id.slice(0, 8).toUpperCase()}
                                                        <ExternalLink className="w-3 h-3" />
                                                    </Link>
                                                    <span className="text-xs font-semibold text-slate-700">{name}</span>
                                                    {phone && <span className="text-xs text-slate-400">{phone}</span>}
                                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                                                        {order.status.replace(/_/g, " ")}
                                                    </span>
                                                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${isCodOrder(order) ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>
                                                        {isCodOrder(order) ? `COD ₹${Math.round(order.total)}` : `Prepaid ₹${Math.round(order.total)}`}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-slate-500 truncate mt-0.5">
                                                    {formatOrderAddressLine(order)}
                                                </p>
                                            </div>
                                            <div className="shrink-0">
                                                <select
                                                    aria-label={`Assign rider for order ${order.id.slice(0, 8)}`}
                                                    defaultValue=""
                                                    disabled={assigningId === order.id}
                                                    onChange={(e) => void handleAssign(order.id, e.target.value)}
                                                    className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                                                >
                                                    <option value="" disabled>
                                                        {assigningId === order.id ? "Assigning..." : "Assign to rider..."}
                                                    </option>
                                                    {activePartners.map((p) => (
                                                        <option key={p.id} value={p.id}>
                                                            {p.name}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}

                    {/* Rider Run Sheet Table */}
                    <div className="rounded-2xl border bg-white overflow-x-auto shadow-sm min-w-0 max-w-full">
                        <table className="w-full">
                            <thead className="bg-slate-50/50">
                                <tr className="border-b border-slate-100">
                                    <th className="py-4 px-6 text-left text-xs font-semibold text-slate-500">Order &amp; Rider</th>
                                    <th className="py-4 px-6 text-left text-xs font-semibold text-slate-500">Customer &amp; Drop Address</th>
                                    <th className="py-4 px-6 text-left text-xs font-semibold text-slate-500">Status</th>
                                    <th className="py-4 px-6 text-left text-xs font-semibold text-slate-500">Payment / Cash</th>
                                    <th className="py-4 px-6 text-right text-xs font-semibold text-slate-500 print:hidden">Settlement</th>
                                </tr>
                            </thead>
                            <tbody>
                                {assignedOrders.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} className="py-16 text-center text-sm text-slate-500">
                                            {loading ? "Loading run sheet..." : "No assigned delivery orders in this view"}
                                        </td>
                                    </tr>
                                ) : (
                                    assignedOrders.map((order) => {
                                        const name = order.shipping_address?.full_name || order.profiles?.full_name || "Customer"
                                        const phone = order.shipping_address?.phone || order.profiles?.phone || ""
                                        const cod = isCodOrder(order)
                                        const settled = order.settlement
                                        const isPaid = order.payment_status === "paid"
                                        return (
                                            <tr key={order.id} className="border-b border-slate-50 hover:bg-slate-50/40 transition-colors">
                                                <td className="py-4 px-6 align-top">
                                                    <Link
                                                        href={`/admin/orders/${order.id}`}
                                                        className="text-sm font-bold text-slate-900 hover:text-pink-600"
                                                    >
                                                        MUS-{order.id.slice(0, 8).toUpperCase()}
                                                    </Link>
                                                    <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                                                        <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                        <span className="font-medium text-slate-700">
                                                            {order.delivery_partners?.name || "Unassigned"}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="py-4 px-6 align-top max-w-xs">
                                                    <p className="text-sm font-semibold text-slate-900">{name}</p>
                                                    {phone && (
                                                        <a
                                                            href={`tel:${phone}`}
                                                            className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-pink-600 mt-0.5"
                                                        >
                                                            <Phone className="w-3 h-3" /> {phone}
                                                        </a>
                                                    )}
                                                    <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                                                        {formatOrderAddressLine(order)}
                                                    </p>
                                                </td>
                                                <td className="py-4 px-6 align-top">
                                                    <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-slate-700">
                                                        {order.status.replace(/_/g, " ")}
                                                    </span>
                                                </td>
                                                <td className="py-4 px-6 align-top tabular-nums">
                                                    <p className="text-sm font-bold text-slate-900">
                                                        ₹{Math.round(Number(order.total || 0)).toLocaleString("en-IN")}
                                                    </p>
                                                    {cod ? (
                                                        settled ? (
                                                            <div className="mt-1 space-y-0.5">
                                                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                                                    <CheckCircle2 className="w-3 h-3" />
                                                                    Settled ₹{Math.round(settled.collected_amount).toLocaleString("en-IN")} ({settled.collection_mode.replace(/_/g, " ")})
                                                                </span>
                                                                {settled.note && (
                                                                    <p className="text-[11px] text-slate-500">{settled.note}</p>
                                                                )}
                                                            </div>
                                                        ) : isPaid ? (
                                                            <span className="mt-1 inline-flex rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                                                COD Paid
                                                            </span>
                                                        ) : (
                                                            <span className="mt-1 inline-flex rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                                                                Unsettled COD
                                                            </span>
                                                        )
                                                    ) : (
                                                        <span className="mt-1 inline-flex rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                                                            Prepaid ({order.payment_status})
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-4 px-6 text-right align-top print:hidden">
                                                    {cod && order.delivery_partner_id ? (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant={settled ? "outline" : "default"}
                                                            onClick={() => setSettlingOrder(order)}
                                                            className={`h-9 rounded-lg text-xs font-semibold ${
                                                                settled
                                                                    ? "border-slate-200 text-slate-700"
                                                                    : "bg-slate-900 text-white hover:bg-slate-800"
                                                            }`}
                                                        >
                                                            <Banknote className="w-3.5 h-3.5 mr-1.5" />
                                                            {settled ? "Edit Settlement" : "Settle COD"}
                                                        </Button>
                                                    ) : (
                                                        <span className="text-xs text-slate-400">—</span>
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : (
                /* Partner Management Tab */
                <div className="space-y-6">
                    <div className="rounded-2xl border bg-white p-4 shadow-sm flex flex-col sm:flex-row gap-3 items-end">
                        <div className="flex-1 w-full space-y-1">
                            <label className="text-xs font-medium text-slate-500">Partner Name</label>
                            <Input
                                placeholder="e.g. BlueDart, DTDC, Delhivery"
                                value={newName}
                                onChange={(e) => setNewName(e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && handleAddPartner()}
                                className="h-11 border-slate-200 bg-slate-50 rounded-xl text-sm font-medium"
                            />
                        </div>
                        <div className="relative w-full sm:w-64">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 stroke-[1.5]" />
                            <Input
                                placeholder="Search partners..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="pl-10 h-11 rounded-xl border-slate-200 bg-white shadow-sm text-sm"
                            />
                        </div>
                        <Button type="button" onClick={handleAddPartner} className="w-full sm:w-auto rounded-xl px-8 bg-slate-900 h-11 font-semibold text-sm tracking-wide">
                            <Plus className="w-5 h-5 mr-2 stroke-[1.5]" /> Add Partner
                        </Button>
                    </div>

                    <div className="rounded-2xl border bg-white overflow-x-auto shadow-sm min-w-0 max-w-full">
                        <table className="w-full">
                            <thead className="bg-slate-50/50">
                                <tr className="border-b border-slate-100">
                                    <th className="py-4 px-6 text-left text-xs font-semibold text-slate-500 tracking-normal">Name</th>
                                    <th className="py-4 px-6 text-left text-xs font-semibold text-slate-500 tracking-normal">Status</th>
                                    <th className="py-4 px-6 text-right text-xs font-semibold text-slate-500 tracking-normal">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredPartners.length === 0 && (
                                    <tr>
                                        <td colSpan={3} className="py-20 text-center text-slate-500 font-medium tabular-nums">
                                            {loading ? "Loading..." : "No delivery partners found"}
                                        </td>
                                    </tr>
                                )}
                                {filteredPartners.map((partner) => (
                                    <PartnerRow key={partner.id} partner={partner} refresh={loadAll} />
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {settlingOrder && settlingOrder.delivery_partner_id && (
                <SettleCodModal
                    order={settlingOrder}
                    onClose={() => setSettlingOrder(null)}
                    onSaved={() => {
                        setSettlingOrder(null)
                        void loadAll()
                    }}
                />
            )}
        </div>
    )
}

function SettleCodModal({
    order,
    onClose,
    onSaved,
}: {
    order: ManifestOrderRow
    onClose: () => void
    onSaved: () => void
}) {
    const [amount, setAmount] = useState(
        String(order.settlement ? order.settlement.collected_amount : Math.round(Number(order.total || 0))),
    )
    const [mode, setMode] = useState<"cash" | "upi_to_rider" | "short_paid">(
        order.settlement?.collection_mode || "cash",
    )
    const [note, setNote] = useState(order.settlement?.note || "")
    const [saving, setSaving] = useState(false)

    async function handleSave(e: React.FormEvent) {
        e.preventDefault()
        if (!order.delivery_partner_id) return
        setSaving(true)
        try {
            const res = await settleRiderCodOrder({
                orderId: order.id,
                deliveryPartnerId: order.delivery_partner_id,
                collectedAmount: Number(amount),
                collectionMode: mode,
                note,
            })
            toast.success(
                res.marked_paid
                    ? "COD cash settled and order marked paid"
                    : "COD settlement recorded",
            )
            onSaved()
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to save settlement")
        } finally {
            setSaving(false)
        }
    }

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Settle COD payment"
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
            onClick={onClose}
        >
            <form
                onSubmit={handleSave}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-2xl border bg-white p-6 shadow-xl space-y-4"
            >
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3 className="text-lg font-black tracking-tight text-slate-900">
                            Settle COD · MUS-{order.id.slice(0, 8).toUpperCase()}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Expected ₹{Math.round(Number(order.total || 0)).toLocaleString("en-IN")} from {order.delivery_partners?.name || "Rider"}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg h-8 w-8 border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-50"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600">Collection Mode</label>
                    <select
                        value={mode}
                        onChange={(e) => setMode(e.target.value as "cash" | "upi_to_rider" | "short_paid")}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-900"
                    >
                        <option value="cash">Cash collected by rider</option>
                        <option value="upi_to_rider">UPI paid to rider / store</option>
                        <option value="short_paid">Short paid / partial discrepancy</option>
                    </select>
                </div>

                <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600">Collected Amount (₹)</label>
                    <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="h-10 rounded-xl border-slate-200 text-sm font-semibold tabular-nums"
                        required
                    />
                </div>

                <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600">Note (optional)</label>
                    <Input
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="e.g. Handed over evening cash bundle"
                        maxLength={500}
                        className="h-10 rounded-xl border-slate-200 text-sm"
                    />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="outline" onClick={onClose} className="rounded-xl">
                        Cancel
                    </Button>
                    <Button type="submit" disabled={saving} className="rounded-xl bg-slate-900 text-white">
                        {saving ? "Saving..." : "Confirm Settlement"}
                    </Button>
                </div>
            </form>
        </div>
    )
}

function PartnerRow({ partner, refresh }: { partner: DeliveryPartnerRow; refresh: () => void }) {
    const [isEditing, setIsEditing] = useState(false)
    const [name, setName] = useState(partner.name)
    const [isActive, setIsActive] = useState(partner.is_active)

    async function handleUpdate() {
        if (!name.trim()) return toast.error("Name is required")
        try {
            await updateDeliveryPartner(partner.id, { name: name.trim(), is_active: isActive })
            toast.success("Updated")
            setIsEditing(false)
            refresh()
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Update failed")
        }
    }

    async function handleDelete() {
        if (!confirm(`Delete "${partner.name}"?`)) return
        try {
            await deleteDeliveryPartner(partner.id)
            toast.success("Deleted")
            refresh()
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Delete failed")
        }
    }

    return (
        <tr className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
            <td className="py-4 px-6 tabular-nums">
                {isEditing ? (
                    <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="h-9 w-64 text-sm font-medium rounded-lg"
                    />
                ) : (
                    <span className="text-sm font-semibold text-slate-900">{partner.name}</span>
                )}
            </td>
            <td className="py-4 px-6 tabular-nums">
                {isEditing ? (
                    <button
                        type="button"
                        onClick={() => setIsActive(!isActive)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold tracking-normal border transition-colors ${
                            isActive
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-500 border-slate-200"
                        }`}
                    >
                        {isActive ? "Active" : "Inactive"}
                    </button>
                ) : (
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold tracking-normal border ${
                        partner.is_active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-500 border-slate-200"
                    }`}>
                        {partner.is_active ? "Active" : "Inactive"}
                    </span>
                )}
            </td>
            <td className="py-4 px-6 text-right tabular-nums">
                <div className="flex justify-end gap-2">
                    {isEditing ? (
                        <>
                            <button type="button" onClick={handleUpdate} className="rounded-lg h-9 w-9 border border-slate-200 bg-white flex items-center justify-center hover:bg-emerald-50 hover:text-emerald-600 hover:border-emerald-200 transition-colors text-slate-500">
                                <Check className="w-4 h-4 stroke-[1.5]" />
                            </button>
                            <button type="button" onClick={() => { setIsEditing(false); setName(partner.name); setIsActive(partner.is_active) }} className="rounded-lg h-9 w-9 border border-slate-200 bg-white flex items-center justify-center hover:bg-red-50 hover:text-red-500 hover:border-red-200 transition-colors text-slate-500">
                                <X className="w-4 h-4 stroke-[1.5]" />
                            </button>
                        </>
                    ) : (
                        <>
                            <button type="button" onClick={() => setIsEditing(true)} className="rounded-lg h-9 w-9 border border-slate-200 bg-white flex items-center justify-center hover:bg-slate-100 transition-colors text-slate-500">
                                <Pencil className="w-4 h-4 stroke-[1.5]" />
                            </button>
                            <button type="button" onClick={handleDelete} className="rounded-lg h-9 w-9 border border-slate-200 bg-white flex items-center justify-center hover:bg-red-50 hover:text-red-500 hover:border-red-200 transition-colors text-slate-500">
                                <Trash2 className="w-4 h-4 stroke-[1.5]" />
                            </button>
                        </>
                    )}
                </div>
            </td>
        </tr>
    )
}
