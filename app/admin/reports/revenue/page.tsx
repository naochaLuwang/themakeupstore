import type { ReactNode } from "react"
import { requireAdmin } from "@/lib/admin"
import { readCatalogPages } from "@/lib/catalog-pages"
import {
    eachIstDayBuckets,
    formatIstShortDate,
    resolveIstReportRange,
    toIstDateStr,
} from "@/lib/admin-reports"
import { DollarSign, Clock, CheckCircle, Truck, TrendingUp } from "lucide-react"
import { SalesFilter } from "@/components/admin/sales-filter"
import { ReportExportButtons } from "@/components/admin/report-export-buttons"
import { ReceiptButton } from "@/components/admin/receipt-button"

interface RevenueOrderRow {
    id: string
    total: number
    status: string
    payment_status: string
    created_at: string
    profiles: { full_name?: string | null } | Array<{ full_name?: string | null }> | null
}

export default async function RevenueReportPage({
    searchParams,
}: {
    searchParams: Promise<{ range?: string; from?: string; to?: string }>
}) {
    const { range, from, to } = await searchParams
    const { supabase } = await requireAdmin()

    const windowRange = resolveIstReportRange({
        range,
        from,
        to,
        defaultRange: "30d",
    })

    const safeOrders = await readCatalogPages<RevenueOrderRow>(
        (rangeFrom, rangeTo) =>
            supabase
                .from("orders")
                .select("id, total, status, payment_status, created_at, profiles!orders_user_id_fkey ( full_name )")
                .gte("created_at", windowRange.startIso)
                .lte("created_at", windowRange.endIso)
                .order("created_at", { ascending: true })
                .order("id", { ascending: true })
                .range(rangeFrom, rangeTo),
        1000
    )

    const netOrders = safeOrders.filter((o) => o.status !== "cancelled")
    const totalPaid = netOrders
        .filter((o) => o.payment_status === "paid")
        .reduce((sum, o) => sum + Number(o.total || 0), 0)
    const totalUnpaid = netOrders
        .filter((o) => o.payment_status === "unpaid")
        .reduce((sum, o) => sum + Number(o.total || 0), 0)
    const netRevenue = netOrders.reduce((sum, o) => sum + Number(o.total || 0), 0)
    const deliveredCount = netOrders.filter((o) => o.status === "delivered").length
    const avgOrderValue = netOrders.length > 0 ? Math.round(netRevenue / netOrders.length) : 0

    const rangeLabel =
        range === "today"
            ? "Today (IST)"
            : range === "7d"
            ? "Last 7 Days (IST)"
            : range === "last_month"
            ? "Last Month (IST)"
            : range === "all"
            ? `All Time (${formatIstShortDate(windowRange.fromIst)} – ${formatIstShortDate(windowRange.toIst)})`
            : range === "custom"
            ? `${formatIstShortDate(windowRange.fromIst)} – ${formatIstShortDate(windowRange.toIst)} (IST)`
            : "Last 30 Days (IST)"

    const dailySumByKey = new Map<string, number>()
    for (const order of netOrders) {
        const key = toIstDateStr(order.created_at)
        dailySumByKey.set(key, (dailySumByKey.get(key) || 0) + Number(order.total || 0))
    }

    const buckets = eachIstDayBuckets(windowRange.fromIst, windowRange.toIst)
    const trendData = buckets.map((b) => ({
        label: b.label,
        amount: dailySumByKey.get(b.dayKey) || 0,
    }))
    const maxAmount = Math.max(...trendData.map((d) => d.amount), 1)
    const mobileStep = trendData.length > 14 ? 3 : trendData.length > 7 ? 2 : 1

    return (
        <div className="p-3 sm:p-4 space-y-3 sm:space-y-4 bg-slate-50 min-h-screen">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-white p-3 rounded-xl border border-slate-200 shadow-sm gap-3">
                <div>
                    <h1 className="text-2xl font-black tracking-tight">Revenue Intelligence</h1>
                    <p className="text-xs font-semibold text-slate-500 tracking-normal mt-0.5">{rangeLabel}</p>
                </div>
                <div className="flex items-center gap-2">
                    <ReportExportButtons data={safeOrders} type="revenue" />
                    <SalesFilter />
                </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 sm:gap-3">
                <StatCard title="Net Revenue" value={`₹${Math.round(netRevenue).toLocaleString("en-IN")}`} icon={<DollarSign className="w-4 h-4 text-slate-500 stroke-[1.5]" />} />
                <StatCard title="Paid" value={`₹${Math.round(totalPaid).toLocaleString("en-IN")}`} icon={<CheckCircle className="w-4 h-4 text-emerald-500 stroke-[1.5]" />} />
                <StatCard title="Unpaid" value={`₹${Math.round(totalUnpaid).toLocaleString("en-IN")}`} icon={<Clock className="w-4 h-4 text-orange-500 stroke-[1.5]" />} />
                <StatCard title="Delivered" value={deliveredCount.toLocaleString("en-IN")} icon={<Truck className="w-4 h-4 text-slate-700 stroke-[1.5]" />} />
                <StatCard title="Avg Order" value={`₹${avgOrderValue.toLocaleString("en-IN")}`} icon={<TrendingUp className="w-4 h-4 text-slate-700 stroke-[1.5]" />} />
            </div>

            {trendData.length > 0 && (
                <div className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between mb-4 sm:mb-6">
                        <p className="text-xs font-semibold text-slate-500 tracking-normal">Revenue Flow (₹ · IST)</p>
                        <p className="text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded tracking-normal tabular-nums">
                            Peak: ₹{Math.round(maxAmount).toLocaleString("en-IN")}
                        </p>
                    </div>
                    <div className="flex items-end justify-between h-32 sm:h-40 gap-0.5 sm:gap-1.5 px-1 sm:px-2 border-b border-slate-100 pb-2">
                        {trendData.map((d, i) => {
                            const showOnMobile = i % mobileStep === 0
                            return (
                                <div key={i} className={`flex-1 flex flex-col items-center group relative h-full justify-end ${!showOnMobile ? "hidden sm:flex" : ""}`}>
                                    <div
                                        className="w-full bg-slate-900 rounded-t-[2px] transition-colors duration-200 hover:bg-emerald-500 cursor-pointer min-h-[1px]"
                                        style={{ height: `${(d.amount / maxAmount) * 100}%` }}
                                    />
                                    <div className="absolute -top-10 hidden group-hover:flex flex-col items-center bg-slate-800 text-white text-xs px-2 py-1.5 rounded-lg z-50 whitespace-nowrap shadow-sm pointer-events-none">
                                        <span className="font-semibold text-emerald-400">₹{Math.round(d.amount).toLocaleString("en-IN")}</span>
                                        <span className="opacity-60 text-xs">{d.label}</span>
                                        <div className="absolute -bottom-1 w-2 h-2 bg-slate-800 rotate-45"></div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                    <div className="flex justify-between mt-2 px-1 sm:px-2">
                        <span className="text-xs text-slate-400 font-semibold">{trendData[0]?.label}</span>
                        <span className="text-xs text-slate-400 font-semibold">{trendData[trendData.length - 1]?.label}</span>
                    </div>
                </div>
            )}

            <div className="hidden sm:block bg-white rounded-xl border border-slate-200 overflow-x-auto shadow-sm min-w-0 max-w-full">
                <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-100 text-xs font-semibold text-slate-500">
                        <tr>
                            <th className="px-4 py-3">Customer / ID</th>
                            <th className="px-4 py-3 text-center">Delivery</th>
                            <th className="px-4 py-3 text-center">Payment</th>
                            <th className="px-4 py-3 text-right">Amount</th>
                            <th className="px-4 py-3 text-center">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                        {safeOrders.length > 0 ? (
                            [...safeOrders].reverse().map((order) => {
                                const profileData = Array.isArray(order.profiles) ? order.profiles[0] : order.profiles
                                return (
                                    <tr key={order.id} className="hover:bg-slate-50/50 group transition-colors">
                                        <td className="px-4 py-2.5 font-semibold text-slate-700 tabular-nums">
                                            {profileData?.full_name || "Guest User"}
                                            <p className="text-xs font-medium text-slate-500 tracking-normal">#{order.id.split("-")[0]}</p>
                                        </td>
                                        <td className="px-4 py-2.5 text-center tabular-nums">
                                            <span className={`px-2 py-0.5 rounded text-xs font-semibold ${order.status === "delivered" ? "text-slate-700 bg-blue-50" : "text-slate-500 bg-slate-50"}`}>
                                                {order.status}
                                            </span>
                                        </td>
                                        <td className="px-4 py-2.5 text-center tabular-nums">
                                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${order.payment_status === "paid" ? "bg-emerald-50 text-emerald-600 border-emerald-100" : "bg-orange-50 text-orange-600 border-orange-100"}`}>
                                                {order.payment_status}
                                            </span>
                                        </td>
                                        <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                                            ₹{Number(order.total || 0).toLocaleString("en-IN")}
                                        </td>
                                        <td className="px-4 py-2.5 text-center tabular-nums">
                                            <ReceiptButton order={order} />
                                        </td>
                                    </tr>
                                )
                            })
                        ) : (
                            <tr>
                                <td colSpan={5} className="py-20 text-center text-slate-400 font-semibold text-xs tracking-normal tabular-nums">
                                    No transaction data available for this range
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <div className="sm:hidden space-y-2">
                {safeOrders.length > 0 ? (
                    [...safeOrders].reverse().map((order) => {
                        const profileData = Array.isArray(order.profiles) ? order.profiles[0] : order.profiles
                        return (
                            <div key={order.id} className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
                                <div className="flex items-center justify-between mb-2">
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-slate-700 truncate">{profileData?.full_name || "Guest User"}</p>
                                        <p className="text-xs font-medium text-slate-500">#{order.id.split("-")[0]}</p>
                                    </div>
                                    <p className="text-sm font-semibold text-slate-900 shrink-0 ml-3 tabular-nums">
                                        ₹{Number(order.total || 0).toLocaleString("en-IN")}
                                    </p>
                                </div>
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <span className={`px-2 py-0.5 rounded text-xs font-semibold ${order.status === "delivered" ? "text-slate-700 bg-blue-50" : "text-slate-500 bg-slate-50"}`}>
                                            {order.status}
                                        </span>
                                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${order.payment_status === "paid" ? "bg-emerald-50 text-emerald-600 border-emerald-100" : "bg-orange-50 text-orange-600 border-orange-100"}`}>
                                            {order.payment_status}
                                        </span>
                                    </div>
                                    <ReceiptButton order={order} />
                                </div>
                            </div>
                        )
                    })
                ) : (
                    <div className="bg-white rounded-xl border border-slate-200 py-20 text-center text-slate-400 font-semibold text-xs tracking-normal shadow-sm">
                        No transaction data available for this range
                    </div>
                )}
            </div>
        </div>
    )
}

function StatCard({ title, value, icon }: { title: string; value: string; icon: ReactNode }) {
    return (
        <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 flex items-center justify-between shadow-sm hover:border-slate-300 transition-colors">
            <div className="min-w-0">
                <p className="text-xs sm:text-xs font-semibold text-slate-500 mb-1 leading-none tracking-normal">{title}</p>
                <p className="text-base sm:text-xl font-semibold text-slate-900 leading-none truncate tabular-nums">{value}</p>
            </div>
            <div className="p-1.5 sm:p-2 bg-slate-50 rounded-lg shrink-0 ml-2">{icon}</div>
        </div>
    )
}
