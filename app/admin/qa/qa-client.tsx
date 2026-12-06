"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
    CheckCircle2,
    Clock,
    ExternalLink,
    Eye,
    EyeOff,
    HelpCircle,
    MessageSquareReply,
    Search,
    Trash2,
} from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
    adminAnswerProductQuestion,
    adminDeleteProductQuestion,
    adminToggleQuestionPublish,
} from "./actions"

export interface AdminQaItem {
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
    product: {
        name?: string | null
        thumbnail_url?: string | null
    } | null
}

type FilterKey = "unanswered" | "all" | "answered" | "hidden"

export function AdminQaClient({
    initialItems,
    filter,
    query,
}: {
    initialItems: AdminQaItem[]
    filter: FilterKey
    query: string
}) {
    const router = useRouter()
    const [items, setItems] = useState<AdminQaItem[]>(initialItems)
    const [searchText, setSearchText] = useState(query)
    const [editingId, setEditingId] = useState<string | null>(null)
    const [draftAnswer, setDraftAnswer] = useState("")
    const [isPending, startTransition] = useTransition()
    const [busyId, setBusyId] = useState<string | null>(null)

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        const sp = new URLSearchParams()
        if (filter !== "unanswered") sp.set("filter", filter)
        const trimmed = searchText.trim()
        if (trimmed) sp.set("q", trimmed)
        const qs = sp.toString()
        router.push(qs ? `/admin/qa?${qs}` : "/admin/qa")
    }

    const openReply = (item: AdminQaItem) => {
        setEditingId(item.id)
        setDraftAnswer(item.answer || "")
    }

    const saveReply = (item: AdminQaItem) => {
        const clean = draftAnswer.replace(/\s+/g, " ").trim()
        if (clean.length < 4) {
            toast.error("Please enter at least 4 characters")
            return
        }
        setBusyId(item.id)
        startTransition(async () => {
            const res = await adminAnswerProductQuestion({
                questionId: item.id,
                answer: clean,
            })
            setBusyId(null)
            if (!res.ok) {
                toast.error(res.error)
                return
            }
            setItems((prev) =>
                prev.map((row) =>
                    row.id === item.id
                        ? {
                              ...row,
                              answer: res.item.answer,
                              answered_by: res.item.answered_by,
                              answered_at: res.item.answered_at,
                              is_official: true,
                              is_published: true,
                          }
                        : row
                )
            )
            setEditingId(null)
            setDraftAnswer("")
            toast.success("Official answer saved")
            router.refresh()
        })
    }

    const toggleVisibility = (item: AdminQaItem) => {
        const nextPublished = !item.is_published
        setBusyId(item.id)
        startTransition(async () => {
            const res = await adminToggleQuestionPublish({
                questionId: item.id,
                isPublished: nextPublished,
            })
            setBusyId(null)
            if (!res.ok) {
                toast.error(res.error)
                return
            }
            setItems((prev) =>
                prev.map((row) =>
                    row.id === item.id ? { ...row, is_published: res.isPublished } : row
                )
            )
            toast.success(res.isPublished ? "Question visible on product page" : "Question hidden from storefront")
            router.refresh()
        })
    }

    const handleDelete = (item: AdminQaItem) => {
        setBusyId(item.id)
        startTransition(async () => {
            const res = await adminDeleteProductQuestion(item.id)
            setBusyId(null)
            if (!res.ok) {
                toast.error(res.error)
                return
            }
            setItems((prev) => prev.filter((row) => row.id !== item.id))
            toast.success("Question deleted")
            router.refresh()
        })
    }

    const formatDate = (iso: string) =>
        new Date(iso).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        })

    return (
        <div className="space-y-4">
            <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                        type="search"
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        placeholder="Search questions, customers, or products..."
                        className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                    />
                </div>
                <Button type="submit" variant="outline" className="h-10 rounded-xl border-slate-200 px-4 text-xs font-semibold">
                    Search
                </Button>
                {query && (
                    <Link
                        href={filter === "unanswered" ? "/admin/qa" : `/admin/qa?filter=${filter}`}
                        className="text-xs font-medium text-slate-500 hover:text-slate-900 px-2"
                    >
                        Clear
                    </Link>
                )}
            </form>

            {items.length === 0 ? (
                <div className="rounded-2xl border bg-white p-12 text-center shadow-sm">
                    <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                        <HelpCircle className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-900">No matching questions</p>
                    <p className="text-xs text-slate-500 mt-1">
                        {filter === "unanswered"
                            ? "All published customer questions have answers."
                            : "Try switching tabs or clearing your search."}
                    </p>
                </div>
            ) : (
                <>
                    {/* Desktop Table */}
                    <div className="hidden md:block rounded-2xl border bg-white overflow-hidden shadow-sm">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                    <th className="py-3.5 px-6">Product</th>
                                    <th className="py-3.5 px-6">Question & Answer</th>
                                    <th className="py-3.5 px-6">Status</th>
                                    <th className="py-3.5 px-6 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {items.map((item) => {
                                    const isEditing = editingId === item.id
                                    const rowBusy = isPending && busyId === item.id
                                    return (
                                        <tr key={item.id} className="align-top hover:bg-slate-50/40 transition-colors">
                                            <td className="py-4 px-6 w-[250px]">
                                                <div className="flex items-start gap-3">
                                                    <div className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0">
                                                        {item.product?.thumbnail_url ? (
                                                            // eslint-disable-next-line @next/next/no-img-element
                                                            <img
                                                                src={item.product.thumbnail_url}
                                                                alt={item.product.name || "Product"}
                                                                className="w-full h-full object-cover"
                                                            />
                                                        ) : (
                                                            <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-slate-400">
                                                                SKU
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-semibold text-slate-900 line-clamp-2">
                                                            {item.product?.name || "Store Product"}
                                                        </p>
                                                        <Link
                                                            href={`/products/${item.product_id}`}
                                                            target="_blank"
                                                            className="inline-flex items-center gap-1 text-[11px] font-medium text-pink-600 hover:underline mt-1"
                                                        >
                                                            View Product
                                                            <ExternalLink className="w-3 h-3" />
                                                        </Link>
                                                    </div>
                                                </div>
                                            </td>

                                            <td className="py-4 px-6 space-y-2.5">
                                                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                                                    <span className="font-semibold text-slate-800">{item.user_name}</span>
                                                    <span>·</span>
                                                    <span>{formatDate(item.created_at)}</span>
                                                </div>
                                                <p className="text-sm font-medium text-slate-900 leading-snug">
                                                    {item.question}
                                                </p>

                                                {isEditing ? (
                                                    <div className="space-y-2 pt-1 max-w-xl">
                                                        <textarea
                                                            rows={3}
                                                            maxLength={600}
                                                            value={draftAnswer}
                                                            onChange={(e) => setDraftAnswer(e.target.value)}
                                                            placeholder="Write a clear, helpful specialist answer..."
                                                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-slate-900"
                                                        />
                                                        <div className="flex items-center gap-2">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                disabled={rowBusy}
                                                                onClick={() => saveReply(item)}
                                                                className="h-8 rounded-lg bg-slate-900 text-white text-xs font-semibold px-3 hover:bg-slate-800"
                                                            >
                                                                {rowBusy ? "Saving..." : "Publish Answer"}
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={rowBusy}
                                                                onClick={() => {
                                                                    setEditingId(null)
                                                                    setDraftAnswer("")
                                                                }}
                                                                className="h-8 rounded-lg border-slate-200 text-xs"
                                                            >
                                                                Cancel
                                                            </Button>
                                                        </div>
                                                    </div>
                                                ) : item.answer ? (
                                                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 space-y-1 max-w-xl">
                                                        <p className="text-xs text-slate-800 leading-relaxed">{item.answer}</p>
                                                        <p className="text-[11px] text-slate-500">
                                                            {item.answered_by || "Store Specialist"}
                                                            {item.answered_at ? ` · ${formatDate(item.answered_at)}` : ""}
                                                        </p>
                                                    </div>
                                                ) : (
                                                    <p className="text-xs italic text-amber-700">Awaiting store response</p>
                                                )}
                                            </td>

                                            <td className="py-4 px-6 w-[140px]">
                                                <div className="flex flex-col gap-1.5">
                                                    {item.answer ? (
                                                        <Badge className="w-fit bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-50 text-[11px] font-semibold">
                                                            <CheckCircle2 className="w-3 h-3 mr-1" />
                                                            Answered
                                                        </Badge>
                                                    ) : (
                                                        <Badge className="w-fit bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-50 text-[11px] font-semibold">
                                                            <Clock className="w-3 h-3 mr-1" />
                                                            Needs Reply
                                                        </Badge>
                                                    )}
                                                    {!item.is_published && (
                                                        <Badge variant="outline" className="w-fit text-[11px] text-slate-500 border-slate-200">
                                                            Hidden
                                                        </Badge>
                                                    )}
                                                </div>
                                            </td>

                                            <td className="py-4 px-6 text-right w-[170px]">
                                                <div className="inline-flex items-center justify-end gap-1.5">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="icon"
                                                        disabled={rowBusy}
                                                        onClick={() => openReply(item)}
                                                        title={item.answer ? "Edit answer" : "Reply to question"}
                                                        aria-label={item.answer ? "Edit answer" : "Reply to question"}
                                                        className="rounded-lg h-9 w-9 border-slate-200"
                                                    >
                                                        <MessageSquareReply className="w-4 h-4 text-slate-700" />
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="icon"
                                                        disabled={rowBusy}
                                                        onClick={() => toggleVisibility(item)}
                                                        title={item.is_published ? "Hide from product page" : "Publish to product page"}
                                                        aria-label={item.is_published ? "Hide question" : "Publish question"}
                                                        className="rounded-lg h-9 w-9 border-slate-200"
                                                    >
                                                        {item.is_published ? (
                                                            <EyeOff className="w-4 h-4 text-slate-600" />
                                                        ) : (
                                                            <Eye className="w-4 h-4 text-emerald-600" />
                                                        )}
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="icon"
                                                        disabled={rowBusy}
                                                        onClick={() => handleDelete(item)}
                                                        title="Delete question"
                                                        aria-label="Delete question"
                                                        className="rounded-lg h-9 w-9 border-slate-200 hover:bg-red-50 hover:border-red-200"
                                                    >
                                                        <Trash2 className="w-4 h-4 text-red-600" />
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Mobile Cards */}
                    <div className="md:hidden space-y-3">
                        {items.map((item) => {
                            const isEditing = editingId === item.id
                            const rowBusy = isPending && busyId === item.id
                            return (
                                <div key={item.id} className="rounded-2xl border bg-white p-4 shadow-sm space-y-3">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <Link
                                                href={`/products/${item.product_id}`}
                                                target="_blank"
                                                className="text-xs font-semibold text-pink-600 line-clamp-1 hover:underline"
                                            >
                                                {item.product?.name || "Store Product"}
                                            </Link>
                                            <p className="text-[11px] text-slate-500 mt-0.5">
                                                {item.user_name} · {formatDate(item.created_at)}
                                            </p>
                                        </div>
                                        {item.answer ? (
                                            <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                                                Answered
                                            </Badge>
                                        ) : (
                                            <Badge className="bg-amber-50 text-amber-700 border border-amber-200 text-[10px]">
                                                Needs Reply
                                            </Badge>
                                        )}
                                    </div>

                                    <p className="text-sm font-medium text-slate-900">{item.question}</p>

                                    {isEditing ? (
                                        <div className="space-y-2">
                                            <textarea
                                                rows={3}
                                                maxLength={600}
                                                value={draftAnswer}
                                                onChange={(e) => setDraftAnswer(e.target.value)}
                                                placeholder="Write a helpful specialist answer..."
                                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                                            />
                                            <div className="flex gap-2">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    disabled={rowBusy}
                                                    onClick={() => saveReply(item)}
                                                    className="h-8 rounded-lg bg-slate-900 text-white text-xs"
                                                >
                                                    Publish Answer
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => setEditingId(null)}
                                                    className="h-8 rounded-lg border-slate-200 text-xs"
                                                >
                                                    Cancel
                                                </Button>
                                            </div>
                                        </div>
                                    ) : (
                                        item.answer && (
                                            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-800">
                                                {item.answer}
                                            </div>
                                        )
                                    )}

                                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={rowBusy}
                                            onClick={() => openReply(item)}
                                            className="rounded-lg h-8 border-slate-200 text-xs"
                                        >
                                            {item.answer ? "Edit Reply" : "Reply"}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            disabled={rowBusy}
                                            onClick={() => toggleVisibility(item)}
                                            aria-label={item.is_published ? "Hide question" : "Publish question"}
                                            className="rounded-lg h-8 w-8 border-slate-200"
                                        >
                                            {item.is_published ? (
                                                <EyeOff className="w-3.5 h-3.5 text-slate-600" />
                                            ) : (
                                                <Eye className="w-3.5 h-3.5 text-emerald-600" />
                                            )}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            disabled={rowBusy}
                                            onClick={() => handleDelete(item)}
                                            aria-label="Delete question"
                                            className="rounded-lg h-8 w-8 border-slate-200 hover:bg-red-50"
                                        >
                                            <Trash2 className="w-3.5 h-3.5 text-red-600" />
                                        </Button>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </>
            )}
        </div>
    )
}
