import { requireAdmin } from "@/lib/admin"
import { readCatalogPages } from "@/lib/catalog-pages"
import { formatIstShortDate, resolveIstReportRange } from "@/lib/admin-reports"
import { SalesFilter } from "@/components/admin/sales-filter"
import { ReportExportButtons } from "@/components/admin/report-export-buttons"
import { Package, TrendingUp, ShoppingCart, BarChart3 } from "lucide-react"

interface SalesItemRow {
    id: string
    product_name: string | null
    variant_title: string | null
    quantity: number | null
    unit_price: number | null
    product_id: string | null
    product_variants: { stock: number | null } | Array<{ stock: number | null }> | null
}

interface PeriodOrderRow {
    id: string
    total: number | null
}

interface VelocityRow {
    name: string
    productName: string
    category: string
    unitsSold: number
    revenue: number
    currentStock: number
}

export default async function SalesReportPage({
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
        defaultRange: "365d",
    })

    const [salesData, periodOrders, catRes] = await Promise.all([
        readCatalogPages<SalesItemRow>(
            (rangeFrom, rangeTo) =>
                supabase
                    .from("order_items")
                    .select(
                        `id, product_name, variant_title, quantity, unit_price, product_id, product_variants ( stock ), orders!inner ( created_at, status )`
                    )
                    .neq("orders.status", "cancelled")
                    .gte("orders.created_at", windowRange.startIso)
                    .lte("orders.created_at", windowRange.endIso)
                    .order("id", { ascending: true })
                    .range(rangeFrom, rangeTo),
            1000
        ),
        readCatalogPages<PeriodOrderRow>(
            (rangeFrom, rangeTo) =>
                supabase
                    .from("orders")
                    .select("id, total")
                    .neq("status", "cancelled")
                    .gte("created_at", windowRange.startIso)
                    .lte("created_at", windowRange.endIso)
                    .order("id", { ascending: true })
                    .range(rangeFrom, rangeTo),
            1000
        ),
        supabase.from("product_categories").select("product_id, categories!inner(name)"),
    ])

    const orderCount = periodOrders.length
    const periodRevenue = periodOrders.reduce((s, o) => s + Number(o.total || 0), 0)

    const catMap = new Map<string, string>()
    for (const pc of (catRes.data || []) as unknown as Array<{
        product_id: string
        categories: { name: string | null } | Array<{ name: string | null }> | null
    }>) {
        if (catMap.has(pc.product_id)) continue
        const cat = Array.isArray(pc.categories) ? pc.categories[0] : pc.categories
        catMap.set(pc.product_id, cat?.name || "Uncategorized")
    }

    let totalQuantity = 0
    const velocityMap: Record<string, VelocityRow> = {}

    for (const item of salesData) {
        const qty = Number(item.quantity || 0)
        const unitPrice = Number(item.unit_price || 0)
        totalQuantity += qty

        const variantMeta = Array.isArray(item.product_variants)
            ? item.product_variants[0]
            : item.product_variants
        const currentStock = Number(variantMeta?.stock ?? 0)
        const prodName = item.product_name || "Item"
        const key = `${prodName} ${item.variant_title ? `(${item.variant_title})` : ""}`.trim()

        if (!velocityMap[key]) {
            velocityMap[key] = {
                name: key,
                productName: prodName,
                category: (item.product_id && catMap.get(item.product_id)) || "",
                unitsSold: 0,
                revenue: 0,
                currentStock,
            }
        }
        velocityMap[key].unitsSold += qty
        velocityMap[key].revenue += qty * unitPrice
    }

    const sortedVelocity = Object.values(velocityMap).sort((a, b) => b.unitsSold - a.unitsSold)
    const avgDaily = Math.round(totalQuantity / windowRange.dayCount)

    return (
        <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                    <h1 className="text-slate-900 text-2xl font-black tracking-tight">Sales Report</h1>
                    <p className="text-sm text-slate-500">
                        {formatIstShortDate(windowRange.fromIst)} — {formatIstShortDate(windowRange.toIst)} (IST)
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <ReportExportButtons data={sortedVelocity} type="velocity" />
                    <SalesFilter />
                </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-semibold text-slate-500 tracking-normal">Units Sold</span>
                        <div className="w-6 h-6 flex items-center justify-center rounded-md bg-slate-50 border border-slate-100">
                            <Package className="w-4 h-4 text-slate-500 stroke-[1.5]" />
                        </div>
                    </div>
                    <p className="text-2xl font-semibold text-slate-900 tracking-tight tabular-nums">
                        {totalQuantity.toLocaleString("en-IN")}
                    </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-semibold text-slate-500 tracking-normal">Orders</span>
                        <div className="w-6 h-6 flex items-center justify-center rounded-md bg-slate-50 border border-slate-100">
                            <ShoppingCart className="w-4 h-4 text-slate-500 stroke-[1.5]" />
                        </div>
                    </div>
                    <p className="text-2xl font-semibold text-slate-900 tracking-tight tabular-nums">
                        {orderCount.toLocaleString("en-IN")}
                    </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-semibold text-slate-500 tracking-normal">Avg Daily Units</span>
                        <div className="w-6 h-6 flex items-center justify-center rounded-md bg-slate-50 border border-slate-100">
                            <TrendingUp className="w-4 h-4 text-slate-500 stroke-[1.5]" />
                        </div>
                    </div>
                    <p className="text-2xl font-semibold text-slate-900 tracking-tight tabular-nums">{avgDaily}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-semibold text-slate-500 tracking-normal">Net Order Revenue</span>
                        <div className="w-6 h-6 flex items-center justify-center rounded-md bg-slate-50 border border-slate-100">
                            <BarChart3 className="w-4 h-4 text-slate-500 stroke-[1.5]" />
                        </div>
                    </div>
                    <p className="text-2xl font-semibold text-slate-900 tracking-tight tabular-nums">
                        ₹{Math.round(periodRevenue).toLocaleString("en-IN")}
                    </p>
                </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-sm min-w-0 max-w-full">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-slate-100 bg-slate-50/50">
                            <th className="py-3 px-4 text-left text-xs font-semibold text-slate-500 tracking-normal">Variant</th>
                            <th className="py-3 px-4 text-left text-xs font-semibold text-slate-500 tracking-normal">Category</th>
                            <th className="py-3 px-4 text-center text-xs font-semibold text-slate-500 tracking-normal">In Stock</th>
                            <th className="py-3 px-4 text-center text-xs font-semibold text-slate-500 tracking-normal">Sold</th>
                            <th className="py-3 px-4 text-right text-xs font-semibold text-slate-500 tracking-normal">Status</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                        {sortedVelocity.map((item) => {
                            const isDanger = item.unitsSold > item.currentStock
                            return (
                                <tr key={item.name} className="hover:bg-slate-50/50 transition-colors">
                                    <td className="py-3 px-4 tabular-nums">
                                        <p className="text-sm font-semibold text-slate-800">{item.productName}</p>
                                        {item.name !== item.productName && (
                                            <p className="text-xs text-slate-500">
                                                {item.name.replace(item.productName, "").trim()}
                                            </p>
                                        )}
                                    </td>
                                    <td className="py-3 px-4 tabular-nums">
                                        <span className="text-xs text-slate-500 font-medium">{item.category || "—"}</span>
                                    </td>
                                    <td className="py-3 px-4 text-center font-mono text-sm text-slate-500 tabular-nums">
                                        {item.currentStock}
                                    </td>
                                    <td className="py-3 px-4 text-center tabular-nums">
                                        <span className="text-sm font-semibold text-slate-900">{item.unitsSold}</span>
                                    </td>
                                    <td className="py-3 px-4 text-right tabular-nums">
                                        <span
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold border ${
                                                isDanger
                                                    ? "bg-orange-50 text-orange-600 border-orange-200"
                                                    : "bg-emerald-50 text-emerald-600 border-emerald-200"
                                            }`}
                                        >
                                            {isDanger ? "Refill" : "Stable"}
                                        </span>
                                    </td>
                                </tr>
                            )
                        })}
                        {sortedVelocity.length === 0 && (
                            <tr>
                                <td colSpan={5} className="h-24 text-center text-xs text-slate-500 tabular-nums">
                                    No sales data found for this period.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    )
}
