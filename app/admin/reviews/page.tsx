import Link from "next/link"
import { createClient } from "@/utils/supabase/server"
import { Star, Trash2, XCircle, ShieldCheck, Camera, ChevronLeft, ChevronRight } from "lucide-react"
import { deleteReview, toggleVerification, approveReview } from "./actions"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"

const PAGE_SIZE = 25

type FilterKey = "all" | "pending" | "published" | "photos"

const FILTER_TABS: Array<{ key: FilterKey; label: string }> = [
    { key: "pending", label: "Pending" },
    { key: "all", label: "All" },
    { key: "published", label: "Published" },
    { key: "photos", label: "With Photos" },
]

function normalizeFilter(raw?: string): FilterKey {
    if (raw === "pending" || raw === "published" || raw === "photos" || raw === "all") return raw
    return "all"
}

export default async function ReviewModeratorPage({
    searchParams,
}: {
    searchParams: Promise<{ filter?: string; page?: string }>
}) {
    const params = await searchParams
    const filter = normalizeFilter(params.filter)
    const page = Math.max(1, Number.parseInt(params.page || "1", 10) || 1)
    const from = (page - 1) * PAGE_SIZE
    const to = from + PAGE_SIZE - 1

    const supabase = await createClient()

    let listQuery = supabase
        .from("product_reviews")
        .select(
            `
            id,
            product_id,
            rating,
            title,
            comment,
            user_name,
            variant_title,
            photo_urls,
            helpful_count,
            is_approved,
            is_verified,
            created_at,
            products(name, thumbnail_url)
        `,
            { count: "exact" }
        )

    if (filter === "pending") {
        listQuery = listQuery.eq("is_approved", false)
    } else if (filter === "published") {
        listQuery = listQuery.eq("is_approved", true)
    } else if (filter === "photos") {
        listQuery = listQuery.not("photo_urls", "eq", "{}")
    }

    const [{ data: reviews, count }, { count: totalCount }, { count: pendingCount }] = await Promise.all([
        listQuery
            .order("is_approved", { ascending: true })
            .order("created_at", { ascending: false })
            .range(from, to),
        supabase.from("product_reviews").select("id", { count: "exact", head: true }),
        supabase.from("product_reviews").select("id", { count: "exact", head: true }).eq("is_approved", false),
    ])

    const rows = (reviews || []) as Array<{
        id: string
        product_id: string
        rating: number
        title: string | null
        comment: string | null
        user_name: string | null
        variant_title?: string | null
        photo_urls?: string[] | null
        helpful_count?: number | null
        is_approved: boolean
        is_verified: boolean
        created_at: string
        products?: { name?: string | null; thumbnail_url?: string | null } | null
    }>

    const filteredTotal = count ?? 0
    const totalPages = Math.max(1, Math.ceil(filteredTotal / PAGE_SIZE))

    const pageHref = (targetFilter: FilterKey, targetPage: number) => {
        const sp = new URLSearchParams()
        if (targetFilter !== "all") sp.set("filter", targetFilter)
        if (targetPage > 1) sp.set("page", String(targetPage))
        const qs = sp.toString()
        return qs ? `/admin/reviews?${qs}` : "/admin/reviews"
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap justify-between items-start gap-4">
                <div className="space-y-1">
                    <h1 className="text-slate-900 text-2xl font-black tracking-tight">Review Moderator</h1>
                    <p className="text-sm text-slate-500">Curate client feedback, photos, and verification status.</p>
                </div>
                <div className="flex gap-6">
                    <div className="text-right">
                        <p className="text-xs text-slate-500 font-medium">Total</p>
                        <p className="text-xl font-semibold tabular-nums">{totalCount ?? 0}</p>
                    </div>
                    <div className="text-right">
                        <p className="text-xs text-amber-600 font-medium">Pending</p>
                        <p className="text-xl font-semibold text-amber-600 tabular-nums">{pendingCount ?? 0}</p>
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
                            {tab.key === "photos" && <Camera className="w-3.5 h-3.5" />}
                            <span>{tab.label}</span>
                            {tab.key === "pending" && (pendingCount ?? 0) > 0 && (
                                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${active ? "bg-pink-600 text-white" : "bg-amber-100 text-amber-700"}`}>
                                    {pendingCount}
                                </span>
                            )}
                        </Link>
                    )
                })}
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden space-y-3">
                {rows.map((review) => (
                    <div
                        key={review.id}
                        className={`rounded-2xl border bg-white p-4 shadow-sm space-y-3 ${!review.is_approved ? "border-amber-200 bg-amber-50/20" : "border-slate-200"}`}
                    >
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <p className="font-semibold text-sm text-slate-900 truncate">{review.products?.name || "Product"}</p>
                                <p className="text-xs text-slate-500">
                                    {review.user_name || "Customer"} · {new Date(review.created_at).toLocaleDateString("en-IN")}
                                </p>
                            </div>
                            {review.is_approved ? (
                                <Badge className="bg-emerald-50 text-emerald-700 border-none text-[11px]">Published</Badge>
                            ) : (
                                <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-[11px]">Pending</Badge>
                            )}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                            <div className="flex gap-0.5">
                                {[...Array(5)].map((_, i) => (
                                    <Star key={i} className={`w-3.5 h-3.5 ${i < review.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}`} />
                                ))}
                            </div>
                            {review.variant_title && (
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">
                                    Shade: {review.variant_title}
                                </span>
                            )}
                            {review.is_verified && (
                                <span className="inline-flex items-center gap-1 text-emerald-600 text-[11px] font-medium">
                                    <ShieldCheck className="w-3.5 h-3.5" /> Verified
                                </span>
                            )}
                        </div>

                        <div className="space-y-1">
                            {review.title && <p className="font-semibold text-sm text-slate-900">{review.title}</p>}
                            <p className="text-xs text-slate-600 leading-relaxed">
                                &ldquo;{review.comment}&rdquo;
                            </p>
                        </div>

                        {Array.isArray(review.photo_urls) && review.photo_urls.length > 0 && (
                            <div className="flex gap-2">
                                {review.photo_urls.slice(0, 3).map((url, idx) => (
                                    <a key={`${url}-${idx}`} href={url} target="_blank" rel="noreferrer" className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 block">
                                        <img src={url} alt="" className="w-full h-full object-cover" />
                                    </a>
                                ))}
                            </div>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                            {!review.is_approved && (
                                <form action={approveReview}>
                                    <input type="hidden" name="id" value={review.id} />
                                    <Button type="submit" size="sm" className="h-8 bg-slate-900 hover:bg-black text-white text-xs font-medium px-3 rounded-lg">
                                        Approve
                                    </Button>
                                </form>
                            )}
                            <form action={toggleVerification.bind(null, review.id, review.is_verified)}>
                                <Button variant="outline" size="sm" className="h-8 text-xs font-medium border-slate-200 rounded-lg">
                                    {review.is_verified ? "Unverify" : "Verify User"}
                                </Button>
                            </form>
                            <form action={deleteReview.bind(null, review.id)}>
                                <Button variant="ghost" size="sm" aria-label="Delete review" className="rounded-lg h-9 w-9 p-0 text-slate-500 hover:text-red-600 hover:bg-red-50">
                                    <Trash2 className="w-4 h-4 stroke-[1.5]" />
                                </Button>
                            </form>
                        </div>
                    </div>
                ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block rounded-2xl border bg-white overflow-x-auto shadow-sm min-w-0 max-w-full">
                <table className="w-full">
                    <thead className="bg-slate-50/50">
                        <tr className="text-xs font-semibold text-slate-600 tracking-normal">
                            <th className="py-4 px-6 text-left">Product</th>
                            <th className="py-4 px-6 text-left">Review Detail</th>
                            <th className="py-4 px-6 text-left">Author Info</th>
                            <th className="py-4 px-6 text-left">Visibility</th>
                            <th className="py-4 px-6 text-left">Trust Status</th>
                            <th className="py-4 px-6 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {rows.map((review) => (
                            <tr
                                key={review.id}
                                className={`text-sm transition-colors ${!review.is_approved ? "bg-amber-50/30" : "hover:bg-slate-50"}`}
                            >
                                <td className="py-4 px-6 max-w-[180px] tabular-nums">
                                    <div className="font-semibold text-slate-900 truncate">{review.products?.name}</div>
                                    <div className="text-xs text-slate-500 font-mono">ID: {review.id.split("-")[0]}</div>
                                </td>

                                <td className="py-4 px-6 tabular-nums">
                                    <div className="flex gap-0.5 mb-2">
                                        {[...Array(5)].map((_, i) => (
                                            <Star key={i} className={`w-4 h-4 stroke-[1.5] ${i < review.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}`} />
                                        ))}
                                    </div>
                                    <div className="max-w-[320px]">
                                        {review.variant_title && (
                                            <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">
                                                Shade: {review.variant_title}
                                            </span>
                                        )}
                                        <p className="font-semibold text-sm text-slate-900 mb-1">{review.title}</p>
                                        <p className="text-slate-600 text-xs leading-relaxed line-clamp-2">&ldquo;{review.comment}&rdquo;</p>
                                        {Array.isArray(review.photo_urls) && review.photo_urls.length > 0 && (
                                            <div className="flex gap-1.5 mt-2">
                                                {review.photo_urls.slice(0, 3).map((url, idx) => (
                                                    <a key={`${url}-${idx}`} href={url} target="_blank" rel="noreferrer" className="w-10 h-10 rounded-md overflow-hidden border border-slate-200 block">
                                                        <img src={url} alt="" className="w-full h-full object-cover" />
                                                    </a>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </td>

                                <td className="py-4 px-6 whitespace-nowrap tabular-nums">
                                    <div className="font-medium text-sm text-slate-900">{review.user_name}</div>
                                    <div className="text-xs text-slate-500">
                                        {new Date(review.created_at).toLocaleDateString("en-IN")}
                                    </div>
                                </td>

                                <td className="py-4 px-6 tabular-nums">
                                    {review.is_approved ? (
                                        <Badge className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border-none">
                                            Published
                                        </Badge>
                                    ) : (
                                        <Badge variant="outline" className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border-amber-200">
                                            Pending
                                        </Badge>
                                    )}
                                </td>

                                <td className="py-4 px-6 whitespace-nowrap tabular-nums">
                                    {review.is_verified ? (
                                        <span className="flex items-center gap-1.5 text-emerald-600 text-xs font-medium">
                                            <ShieldCheck className="w-4 h-4 stroke-[1.5]" /> Verified
                                        </span>
                                    ) : (
                                        <span className="flex items-center gap-1.5 text-slate-400 text-xs font-medium">
                                            <XCircle className="w-4 h-4 stroke-[1.5]" /> Standard
                                        </span>
                                    )}
                                </td>

                                <td className="py-4 px-6 text-right tabular-nums">
                                    <div className="flex justify-end items-center gap-2">
                                        {!review.is_approved && (
                                            <form action={approveReview}>
                                                <input type="hidden" name="id" value={review.id} />
                                                <Button type="submit" size="sm" className="h-8 bg-slate-900 hover:bg-black text-white text-xs font-medium px-4 rounded-lg">
                                                    Approve
                                                </Button>
                                            </form>
                                        )}

                                        <form action={toggleVerification.bind(null, review.id, review.is_verified)}>
                                            <Button variant="outline" size="sm" className="h-8 text-xs font-medium border border-slate-200 rounded-lg">
                                                {review.is_verified ? "Unverify" : "Verify User"}
                                            </Button>
                                        </form>

                                        <form action={deleteReview.bind(null, review.id)}>
                                            <Button variant="ghost" size="sm" aria-label="Delete review" className="rounded-lg h-9 w-9 p-0 text-slate-500 hover:text-red-600 hover:bg-red-50">
                                                <Trash2 className="w-4 h-4 stroke-[1.5]" />
                                            </Button>
                                        </form>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {rows.length === 0 && (
                <div className="rounded-2xl border bg-white p-12 text-center shadow-sm">
                    <p className="text-slate-500 text-sm">
                        {filter === "all" ? "No reviews found." : `No ${filter} reviews found.`}
                    </p>
                </div>
            )}

            {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2">
                    <p className="text-xs text-slate-500 tabular-nums">
                        Page {page} of {totalPages} ({filteredTotal} matching)
                    </p>
                    <div className="flex items-center gap-2">
                        {page > 1 && (
                            <Link
                                href={pageHref(filter, page - 1)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                                <ChevronLeft className="w-3.5 h-3.5" /> Prev
                            </Link>
                        )}
                        {page < totalPages && (
                            <Link
                                href={pageHref(filter, page + 1)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                                Next <ChevronRight className="w-3.5 h-3.5" />
                            </Link>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
