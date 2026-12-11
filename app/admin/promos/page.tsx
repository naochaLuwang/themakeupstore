import { requireAdmin } from "@/lib/admin"
import { readCatalogPages } from "@/lib/catalog-pages"
import { formatIstShortDate } from "@/lib/admin-reports"
import { Plus, Edit3, Ticket, Search, UserCheck, Sparkles, TrendingUp, Tag } from "lucide-react"
import { PromoStatusToggle, DeletePromoButton } from "@/components/admin/PromoControls"
import { loadAdminOfferOverlaps } from "@/lib/admin-offer-overlaps-server"
import { OfferOverlapBanner } from "@/components/admin/offer-overlap-banner"
import Link from "next/link"

type PromoScope = "campaigns" | "personal" | "all"
const PROMO_PAGE_SIZE = 50

function promoLifecycle(promo: {
    is_active: boolean
    starts_at: string | null
    expires_at: string | null
    used_count: number
    usage_limit: number | null
}) {
    const now = Date.now()
    if (!promo.is_active) return { label: "Paused", cls: "bg-slate-100 text-slate-600" }
    if (promo.expires_at && Date.parse(promo.expires_at) <= now) return { label: "Expired", cls: "bg-red-50 text-red-700" }
    if (promo.starts_at && Date.parse(promo.starts_at) > now) return { label: "Scheduled", cls: "bg-amber-50 text-amber-700" }
    if (promo.usage_limit != null && promo.used_count >= promo.usage_limit) return { label: "Limit Reached", cls: "bg-slate-100 text-slate-600" }
    return { label: "Live", cls: "bg-emerald-50 text-emerald-700" }
}

export default async function AdminPromosPage({
    searchParams,
}: {
    searchParams: Promise<{ scope?: string; q?: string; page?: string }>
}) {
    const params = await searchParams
    const scope: PromoScope = params.scope === "personal" || params.scope === "all" ? params.scope : "campaigns"
    const q = (params.q || "").trim().slice(0, 80)
    const rawPage = Math.floor(Number(params.page || 1))
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1

    const { supabase } = await requireAdmin()

    let promosQuery = supabase
        .from("promo_codes")
        .select("id, code, apply_to, discount_type, discount_value, min_order_amount, used_count, usage_limit, starts_at, expires_at, is_active, assigned_user_id", { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })

    if (scope === "campaigns") {
        promosQuery = promosQuery.is("assigned_user_id", null)
    } else if (scope === "personal") {
        promosQuery = promosQuery.not("assigned_user_id", "is", null)
    }
    if (q) {
        promosQuery = promosQuery.ilike("code", `%${q}%`)
    }

    const from = (page - 1) * PROMO_PAGE_SIZE
    const to = from + PROMO_PAGE_SIZE - 1

    const [promosRes, campaignCountRes, personalCountRes, promoOrders, offerOverlaps] = await Promise.all([
        promosQuery.range(from, to),
        supabase.from("promo_codes").select("id", { count: "exact", head: true }).is("assigned_user_id", null),
        supabase.from("promo_codes").select("id", { count: "exact", head: true }).not("assigned_user_id", "is", null),
        readCatalogPages<{ promo_code: string | null; promo_discount_amount: number | null; total: number | null }>(
            (rangeFrom, rangeTo) =>
                supabase
                    .from("orders")
                    .select("promo_code, promo_discount_amount, total")
                    .not("promo_code", "is", null)
                    .neq("status", "cancelled")
                    .order("id", { ascending: true })
                    .range(rangeFrom, rangeTo),
            1000
        ),
        loadAdminOfferOverlaps(supabase).catch(() => []),
    ])

    const promos = promosRes.data || []
    const scopedTotalCount = promosRes.count ?? promos.length
    const totalPages = Math.max(1, Math.ceil(scopedTotalCount / PROMO_PAGE_SIZE))
    const campaignCount = campaignCountRes.count ?? 0
    const personalCount = personalCountRes.count ?? 0

    const statsByCode = new Map<string, { orders: number; discount: number; revenue: number }>()
    let totalPromoRevenue = 0
    let totalPromoOrders = 0
    for (const order of promoOrders) {
        const code = String(order.promo_code || "").toUpperCase()
        if (!code) continue
        const existing = statsByCode.get(code) || { orders: 0, discount: 0, revenue: 0 }
        const total = Number(order.total || 0)
        const disc = Number(order.promo_discount_amount || 0)
        existing.orders += 1
        existing.discount += disc
        existing.revenue += total
        statsByCode.set(code, existing)
        totalPromoOrders += 1
        totalPromoRevenue += total
    }

    const scopeHref = (nextScope: PromoScope, nextPage = 1) => {
        const sp = new URLSearchParams()
        if (nextScope !== "campaigns") sp.set("scope", nextScope)
        if (q) sp.set("q", q)
        if (nextPage > 1) sp.set("page", String(nextPage))
        const qs = sp.toString()
        return qs ? `/admin/promos?${qs}` : "/admin/promos"
    }

    return (
        <div className="space-y-6">
            <div className="flex justify-between items-start gap-4">
                <div className="space-y-1">
                    <h1 className="text-slate-900 text-2xl font-black tracking-tight">Promo Management</h1>
                    <p className="text-sm text-slate-500">Campaign coupons, personal welcome codes, and conversion impact.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link href="/admin/welcome-promos" className="rounded-xl h-11 px-4 border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 inline-flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-pink-500 stroke-[1.5]" /> Welcome &amp; Devices
                    </Link>
                    <Link href="/admin/promos/new" className="rounded-xl h-11 px-5 bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 inline-flex items-center gap-2">
                        <Plus className="w-4 h-4 stroke-[1.5]" /> New Rule
                    </Link>
                </div>
            </div>

            <OfferOverlapBanner overlaps={offerOverlaps} focusKind="promo" />

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                        <span>Campaign Codes</span>
                        <Tag className="w-4 h-4 text-slate-400" />
                    </div>
                    <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{campaignCount}</p>
                </div>
                <div className="rounded-2xl border bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                        <span>Welcome / Personal</span>
                        <UserCheck className="w-4 h-4 text-pink-500" />
                    </div>
                    <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{personalCount}</p>
                </div>
                <div className="rounded-2xl border bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                        <span>Promo Orders</span>
                        <Sparkles className="w-4 h-4 text-amber-500" />
                    </div>
                    <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{totalPromoOrders}</p>
                </div>
                <div className="rounded-2xl border bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                        <span>Promo Revenue</span>
                        <TrendingUp className="w-4 h-4 text-emerald-500" />
                    </div>
                    <p className="text-2xl font-semibold text-emerald-700 mt-1 tabular-nums">
                        ₹{Math.round(totalPromoRevenue).toLocaleString("en-IN")}
                    </p>
                </div>
            </div>

            <div className="rounded-2xl border bg-white p-3 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                    {([
                        { id: "campaigns", label: `Campaigns (${campaignCount})` },
                        { id: "personal", label: `Personal Welcome (${personalCount})` },
                        { id: "all", label: `All (${campaignCount + personalCount})` },
                    ] as const).map((tab) => (
                        <Link
                            key={tab.id}
                            href={scopeHref(tab.id)}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                scope === tab.id
                                    ? "bg-slate-900 text-white"
                                    : "text-slate-600 hover:bg-slate-100"
                            }`}
                        >
                            {tab.label}
                        </Link>
                    ))}
                </div>

                <form method="GET" action="/admin/promos" className="flex items-center gap-2 w-full sm:w-72">
                    {scope !== "campaigns" && <input type="hidden" name="scope" value={scope} />}
                    <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            name="q"
                            defaultValue={q}
                            placeholder="Search code..."
                            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-pink-300"
                        />
                    </div>
                    <button
                        type="submit"
                        className="h-9 px-3.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                    >
                        Find
                    </button>
                </form>
            </div>

            {scope === "personal" && (
                <div className="rounded-2xl border border-pink-100 bg-pink-50/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-slate-700">
                        Want full IST date filters, device IDs, OS/model info, and duplicate-device blocks?
                    </p>
                    <Link href="/admin/welcome-promos" className="text-xs font-bold text-[#fc2779] hover:underline">
                        Open Welcome &amp; Device Tracker →
                    </Link>
                </div>
            )}

            <div className="rounded-2xl border bg-white overflow-x-auto shadow-sm min-w-0 max-w-full">
                <table className="w-full">
                    <thead className="bg-slate-50/50">
                        <tr className="text-xs font-semibold text-slate-600 tracking-normal">
                            <th className="py-4 px-6 text-left">Offer Detail</th>
                            <th className="py-4 px-6 text-left">Discount</th>
                            <th className="py-4 px-6 text-left">Usage / Window</th>
                            <th className="py-4 px-6 text-left">Sales Impact</th>
                            <th className="py-4 px-6 text-left">Status</th>
                            <th className="py-4 px-6 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {promos.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="p-12 text-center text-slate-500 font-medium tabular-nums">
                                    No promo codes match this view.
                                </td>
                            </tr>
                        ) : (
                            promos.map((promo) => {
                                const life = promoLifecycle(promo)
                                const perf = statsByCode.get(String(promo.code || "").toUpperCase())
                                return (
                                    <tr key={promo.id} className="hover:bg-slate-50/30 transition-colors">
                                        <td className="py-4 px-6 tabular-nums">
                                            <div className="font-semibold text-slate-900 text-sm flex items-center gap-2">
                                                <Ticket className="w-4 h-4 text-slate-700 stroke-[1.5]" />
                                                <span>{promo.code}</span>
                                                {promo.assigned_user_id && (
                                                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-pink-50 text-[#fc2779]">
                                                        Personal
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-xs text-slate-500 mt-0.5">
                                                {promo.apply_to?.replace("_", " ") || "ALL"}
                                            </div>
                                        </td>
                                        <td className="py-4 px-6 font-semibold text-slate-900 tabular-nums">
                                            {promo.discount_type === "percentage" ? `${promo.discount_value}%` : `₹${promo.discount_value}`}
                                            <div className="text-xs text-slate-500 font-medium">Min. order ₹{promo.min_order_amount}</div>
                                        </td>
                                        <td className="py-4 px-6 space-y-1 text-sm tabular-nums">
                                            <div className="text-slate-600">{promo.used_count} / {promo.usage_limit || "∞"} used</div>
                                            <div className="text-slate-500 text-xs">
                                                {promo.starts_at ? formatIstShortDate(promo.starts_at) : "Active now"}
                                                {promo.expires_at ? ` — ${formatIstShortDate(promo.expires_at)}` : ""}
                                            </div>
                                        </td>
                                        <td className="py-4 px-6 tabular-nums">
                                            {perf ? (
                                                <div className="space-y-0.5">
                                                    <p className="text-sm font-semibold text-slate-900">
                                                        ₹{Math.round(perf.revenue).toLocaleString("en-IN")}
                                                    </p>
                                                    <p className="text-xs text-slate-500">
                                                        {perf.orders} order{perf.orders !== 1 ? "s" : ""} · ₹{Math.round(perf.discount).toLocaleString("en-IN")} saved
                                                    </p>
                                                </div>
                                            ) : (
                                                <span className="text-xs text-slate-400">No redemptions yet</span>
                                            )}
                                        </td>
                                        <td className="py-4 px-6 tabular-nums">
                                            <div className="flex items-center gap-2">
                                                <PromoStatusToggle id={promo.id} isActive={promo.is_active} />
                                                <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${life.cls}`}>
                                                    {life.label}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="py-4 px-6 tabular-nums">
                                            <div className="flex justify-end gap-2">
                                                <Link href={`/admin/promos/edit/${promo.id}`} className="rounded-lg h-9 w-9 border border-slate-200 hover:bg-slate-100 transition-colors text-slate-500 inline-flex items-center justify-center">
                                                    <Edit3 className="w-4 h-4 stroke-[1.5]" />
                                                </Link>
                                                <DeletePromoButton id={promo.id} />
                                            </div>
                                        </td>
                                    </tr>
                                )
                            })
                        )}
                    </tbody>
                </table>
                {totalPages > 1 && (
                    <div className="border-t border-slate-100 px-6 py-3 flex items-center justify-between text-xs text-slate-600">
                        <span className="tabular-nums">
                            Page {page} of {totalPages} ({scopedTotalCount} total)
                        </span>
                        <div className="flex items-center gap-2">
                            {page > 1 ? (
                                <Link href={scopeHref(scope, page - 1)} className="rounded-lg h-9 px-3 border border-slate-200 bg-white font-semibold inline-flex items-center hover:bg-slate-50">
                                    Previous
                                </Link>
                            ) : (
                                <span className="rounded-lg h-9 px-3 border border-slate-100 bg-slate-50 text-slate-400 font-semibold inline-flex items-center">
                                    Previous
                                </span>
                            )}
                            {page < totalPages ? (
                                <Link href={scopeHref(scope, page + 1)} className="rounded-lg h-9 px-3 border border-slate-200 bg-white font-semibold inline-flex items-center hover:bg-slate-50">
                                    Next
                                </Link>
                            ) : (
                                <span className="rounded-lg h-9 px-3 border border-slate-100 bg-slate-50 text-slate-400 font-semibold inline-flex items-center">
                                    Next
                                </span>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}
