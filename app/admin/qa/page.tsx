import Link from "next/link"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { requireAdmin } from "@/lib/admin"
import { createAdminClient } from "@/utils/supabase/admin"
import { AdminQaClient, type AdminQaItem } from "./qa-client"

const PAGE_SIZE = 25

type FilterKey = "unanswered" | "all" | "answered" | "hidden"

const FILTER_TABS: Array<{ key: FilterKey; label: string }> = [
    { key: "unanswered", label: "Unanswered" },
    { key: "all", label: "All" },
    { key: "answered", label: "Answered" },
    { key: "hidden", label: "Hidden" },
]

function normalizeFilter(raw?: string): FilterKey {
    if (raw === "all" || raw === "answered" || raw === "hidden" || raw === "unanswered") {
        return raw
    }
    return "unanswered"
}

export default async function AdminQaPage({
    searchParams,
}: {
    searchParams: Promise<{ filter?: string; page?: string; q?: string }>
}) {
    await requireAdmin()
    const params = await searchParams
    const filter = normalizeFilter(params.filter)
    const rawQuery = String(params.q || "").trim()
    const cleanQuery = rawQuery.replace(/[,%()]/g, " ").trim()
    const page = Math.max(1, Number.parseInt(params.page || "1", 10) || 1)
    const from = (page - 1) * PAGE_SIZE
    const to = from + PAGE_SIZE - 1

    const db = await createAdminClient()

    let matchingProductIds: string[] = []
    if (cleanQuery) {
        const { data: prodMatches } = await db
            .from("products")
            .select("id")
            .ilike("name", `%${cleanQuery}%`)
            .limit(40)
        matchingProductIds = (prodMatches || []).map((p: { id: string }) => p.id)
    }

    let listQuery = db
        .from("product_questions")
        .select(
            "id, product_id, user_name, question, answer, answered_by, answered_at, is_official, is_published, created_at, products(name, thumbnail_url)",
            { count: "exact" }
        )

    if (filter === "unanswered") {
        listQuery = listQuery.eq("is_published", true).is("answer", null)
    } else if (filter === "answered") {
        listQuery = listQuery.not("answer", "is", null)
    } else if (filter === "hidden") {
        listQuery = listQuery.eq("is_published", false)
    }

    if (cleanQuery) {
        const filters = [`question.ilike.%${cleanQuery}%`, `user_name.ilike.%${cleanQuery}%`]
        if (matchingProductIds.length > 0) {
            filters.push(`product_id.in.(${matchingProductIds.join(",")})`)
        }
        listQuery = listQuery.or(filters.join(","))
    }

    const [listRes, totalRes, unansweredRes] = await Promise.all([
        listQuery
            .order("answered_at", { ascending: true, nullsFirst: true })
            .order("created_at", { ascending: false })
            .range(from, to),
        db.from("product_questions").select("id", { count: "exact", head: true }),
        db
            .from("product_questions")
            .select("id", { count: "exact", head: true })
            .eq("is_published", true)
            .is("answer", null),
    ])

    const rows: AdminQaItem[] = (
        (listRes.data || []) as Array<{
            id: string
            product_id: string
            user_name: string
            question: string
            answer: string | null
            answered_by: string | null
            answered_at: string | null
            is_official: boolean
            is_published: boolean
            created_at: string
            products?:
                | { name?: string | null; thumbnail_url?: string | null }
                | Array<{ name?: string | null; thumbnail_url?: string | null }>
                | null
        }>
    ).map((row) => {
        const prod = Array.isArray(row.products) ? row.products[0] : row.products
        return {
            id: row.id,
            product_id: row.product_id,
            user_name: row.user_name,
            question: row.question,
            answer: row.answer,
            answered_by: row.answered_by,
            answered_at: row.answered_at,
            is_official: row.is_official,
            is_published: row.is_published,
            created_at: row.created_at,
            product: prod || null,
        }
    })

    const filteredTotal = listRes.count ?? 0
    const totalPages = Math.max(1, Math.ceil(filteredTotal / PAGE_SIZE))

    const pageHref = (targetFilter: FilterKey, targetPage: number) => {
        const sp = new URLSearchParams()
        if (targetFilter !== "unanswered") sp.set("filter", targetFilter)
        if (rawQuery) sp.set("q", rawQuery)
        if (targetPage > 1) sp.set("page", String(targetPage))
        const qs = sp.toString()
        return qs ? `/admin/qa?${qs}` : "/admin/qa"
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap justify-between items-start gap-4">
                <div className="space-y-1">
                    <h1 className="text-slate-900 text-2xl font-black tracking-tight">Product Q&amp;A</h1>
                    <p className="text-sm text-slate-500">
                        Answer customer shade, skin-type, and usage questions across the catalog.
                    </p>
                </div>
                <div className="flex gap-6">
                    <div className="text-right">
                        <p className="text-xs text-slate-500 font-medium">Total</p>
                        <p className="text-xl font-semibold tabular-nums">{totalRes.count ?? 0}</p>
                    </div>
                    <div className="text-right">
                        <p className="text-xs text-amber-600 font-medium">Unanswered</p>
                        <p className="text-xl font-semibold text-amber-600 tabular-nums">{unansweredRes.count ?? 0}</p>
                    </div>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                {FILTER_TABS.map((tab) => {
                    const active = filter === tab.key
                    return (
                        <Link
                            key={tab.key}
                            href={pageHref(tab.key, 1)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-colors ${
                                active
                                    ? "bg-slate-900 text-white border-slate-900"
                                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                            }`}
                        >
                            {tab.label}
                        </Link>
                    )
                })}
            </div>

            <AdminQaClient key={`${filter}-${page}-${rawQuery}`} initialItems={rows} filter={filter} query={rawQuery} />

            {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2">
                    <p className="text-xs text-slate-500">
                        Page {page} of {totalPages} · {filteredTotal} question{filteredTotal === 1 ? "" : "s"}
                    </p>
                    <div className="flex items-center gap-2">
                        {page > 1 && (
                            <Link
                                href={pageHref(filter, page - 1)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                                <ChevronLeft className="w-3.5 h-3.5" />
                                Previous
                            </Link>
                        )}
                        {page < totalPages && (
                            <Link
                                href={pageHref(filter, page + 1)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                                Next
                                <ChevronRight className="w-3.5 h-3.5" />
                            </Link>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
