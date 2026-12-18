"use client"

import { useMemo, useState } from "react"
import Image from "next/image"
import { saveBeautyTags } from "@/app/actions/beauty-tags"
import { SKIN_TYPES, suggestBeautyTags } from "@/lib/beauty-profile"

export interface BeautyTagRow {
    id: string
    name: string
    brand: string | null
    status: string
    thumbnail_url: string | null
    description: string | null
    ingredients: string | null
    how_to_use: string | null
    categoryNames: string[]
    skin_types: string[]
    fragrance_free: "unknown" | "yes" | "no"
}

type Fragrance = BeautyTagRow["fragrance_free"]

const PAGE_SIZE = 50

const keyOf = (r: { skin_types: string[]; fragrance_free: Fragrance }) =>
    `${[...r.skin_types].sort().join(",")}|${r.fragrance_free}`

const isTagged = (r: { skin_types: string[]; fragrance_free: Fragrance }) =>
    r.skin_types.length > 0 || r.fragrance_free !== "unknown"

export function BeautyTagsManager({ rows: initialRows, categories }: { rows: BeautyTagRow[]; categories: string[] }) {
    const [rows, setRows] = useState<BeautyTagRow[]>(initialRows)
    const [savedKeys, setSavedKeys] = useState<Record<string, string>>(() =>
        Object.fromEntries(initialRows.map((r) => [r.id, keyOf(r)]))
    )
    const [query, setQuery] = useState("")
    const [category, setCategory] = useState("all")
    const [untaggedOnly, setUntaggedOnly] = useState(false)
    const [page, setPage] = useState(1)
    const [selected, setSelected] = useState<Set<string>>(new Set())
    const [bulkSkin, setBulkSkin] = useState<string[]>([])
    const [bulkFragrance, setBulkFragrance] = useState<"keep" | Fragrance>("keep")
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null)

    const taggedCount = useMemo(() => rows.filter(isTagged).length, [rows])
    const dirtyRows = useMemo(() => rows.filter((r) => keyOf(r) !== savedKeys[r.id]), [rows, savedKeys])

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase()
        return rows.filter((r) => {
            if (untaggedOnly && isTagged(r)) return false
            if (category !== "all" && !r.categoryNames.includes(category)) return false
            if (!q) return true
            return r.name.toLowerCase().includes(q) || (r.brand || "").toLowerCase().includes(q)
        })
    }, [rows, query, category, untaggedOnly])

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
    const currentPage = Math.min(page, totalPages)
    const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    const pageAllSelected = pageRows.length > 0 && pageRows.every((r) => selected.has(r.id))

    const patchRows = (ids: Set<string> | string[], patch: (r: BeautyTagRow) => Partial<BeautyTagRow>) => {
        const idSet = new Set(ids)
        setRows((prev) => prev.map((r) => (idSet.has(r.id) ? { ...r, ...patch(r) } : r)))
    }

    const toggleSkin = (row: BeautyTagRow, type: string) => {
        const next = row.skin_types.includes(type)
            ? row.skin_types.filter((t) => t !== type)
            : [...row.skin_types, type]
        patchRows([row.id], () => ({ skin_types: next }))
    }

    const toggleSelect = (id: string) => {
        setSelected((prev) => {
            const next = new Set(prev)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
        })
    }

    const togglePageSelect = () => {
        setSelected((prev) => {
            const next = new Set(prev)
            for (const r of pageRows) {
                if (pageAllSelected) next.delete(r.id)
                else next.add(r.id)
            }
            return next
        })
    }

    const applyBulkSkin = () => {
        patchRows(selected, () => ({ skin_types: [...bulkSkin] }))
        setMessage({ tone: "ok", text: `Skin types set on ${selected.size} product(s). Save to keep them.` })
    }

    const applyBulkFragrance = () => {
        if (bulkFragrance === "keep") return
        patchRows(selected, () => ({ fragrance_free: bulkFragrance }))
        setMessage({ tone: "ok", text: `Fragrance set on ${selected.size} product(s). Save to keep it.` })
    }

    const suggestForUntagged = () => {
        const targets = pageRows.filter((r) => !isTagged(r))
        if (targets.length === 0) {
            setMessage({ tone: "ok", text: "Every product on this page is already tagged." })
            return
        }
        const suggestions = new Map(
            targets.map((r) => [
                r.id,
                suggestBeautyTags({
                    name: r.name,
                    description: r.description,
                    ingredients: r.ingredients,
                    how_to_use: r.how_to_use,
                    categoryNames: r.categoryNames,
                }),
            ])
        )
        setRows((prev) =>
            prev.map((r) => {
                const s = suggestions.get(r.id)
                return s ? { ...r, skin_types: s.skin_types, fragrance_free: s.fragrance_free } : r
            })
        )
        setMessage({
            tone: "ok",
            text: `Suggested tags for ${targets.length} untagged product(s). Review them, then save.`,
        })
    }

    const save = async () => {
        if (dirtyRows.length === 0 || busy) return
        setBusy(true)
        setMessage(null)
        const result = await saveBeautyTags(
            dirtyRows.map((r) => ({ id: r.id, skin_types: r.skin_types, fragrance_free: r.fragrance_free }))
        )
        setBusy(false)

        const failedIds = new Set<string>("failed" in result && result.failed ? result.failed : [])
        setSavedKeys((prev) => {
            const next = { ...prev }
            for (const r of dirtyRows) {
                if (!failedIds.has(r.id)) next[r.id] = keyOf(r)
            }
            return next
        })

        if (result.success) {
            setMessage({ tone: "ok", text: `Saved ${result.saved} product(s).` })
        } else {
            setMessage({
                tone: "error",
                text: "message" in result && result.message ? result.message : "Some products were not saved.",
            })
        }
    }

    const clearSelection = () => setSelected(new Set())

    return (
        <div className="space-y-4 pb-28">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-slate-600">
                <span>
                    <strong className="font-bold text-slate-900">{taggedCount}</strong> of {rows.length} products tagged
                </span>
                {dirtyRows.length > 0 && (
                    <span className="font-semibold text-amber-700">{dirtyRows.length} unsaved</span>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <input
                    type="search"
                    value={query}
                    onChange={(e) => {
                        setQuery(e.target.value)
                        setPage(1)
                    }}
                    placeholder="Search name or brand"
                    className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none sm:max-w-xs"
                />
                <select
                    value={category}
                    onChange={(e) => {
                        setCategory(e.target.value)
                        setPage(1)
                    }}
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-slate-400 focus:outline-none"
                >
                    <option value="all">All categories</option>
                    {categories.map((c) => (
                        <option key={c} value={c}>
                            {c}
                        </option>
                    ))}
                </select>
                <label className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700">
                    <input
                        type="checkbox"
                        checked={untaggedOnly}
                        onChange={(e) => {
                            setUntaggedOnly(e.target.checked)
                            setPage(1)
                        }}
                        className="h-4 w-4 accent-slate-900"
                    />
                    Untagged only
                </label>
            </div>

            {selected.size > 0 && (
                <div className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">{selected.size} selected</p>
                        <button type="button" onClick={clearSelection} className="text-xs font-semibold text-slate-500 hover:text-slate-900">
                            Clear selection
                        </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {SKIN_TYPES.map((type) => {
                            const on = bulkSkin.includes(type)
                            return (
                                <button
                                    key={type}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => setBulkSkin((prev) => (on ? prev.filter((t) => t !== type) : [...prev, type]))}
                                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}
                                >
                                    {type}
                                </button>
                            )
                        })}
                        <button
                            type="button"
                            onClick={applyBulkSkin}
                            className="h-8 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                            Set skin types
                        </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            value={bulkFragrance}
                            onChange={(e) => setBulkFragrance(e.target.value as "keep" | Fragrance)}
                            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900"
                        >
                            <option value="keep">Fragrance: keep</option>
                            <option value="yes">Fragrance-free</option>
                            <option value="no">Contains fragrance</option>
                            <option value="unknown">Not specified</option>
                        </select>
                        <button
                            type="button"
                            onClick={applyBulkFragrance}
                            disabled={bulkFragrance === "keep"}
                            className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
                        >
                            Set fragrance
                        </button>
                    </div>
                </div>
            )}

            <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-sm">
                        <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
                            <tr>
                                <th className="w-10 px-4 py-3">
                                    <input
                                        type="checkbox"
                                        aria-label="Select all on this page"
                                        checked={pageAllSelected}
                                        onChange={togglePageSelect}
                                        className="h-4 w-4 accent-slate-900"
                                    />
                                </th>
                                <th className="px-4 py-3">Product</th>
                                <th className="px-4 py-3">Skin types</th>
                                <th className="px-4 py-3">Fragrance</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {pageRows.map((row) => {
                                const dirty = keyOf(row) !== savedKeys[row.id]
                                return (
                                    <tr key={row.id} className={dirty ? "bg-amber-50/40" : undefined}>
                                        <td className="px-4 py-4 align-top">
                                            <input
                                                type="checkbox"
                                                aria-label={`Select ${row.name}`}
                                                checked={selected.has(row.id)}
                                                onChange={() => toggleSelect(row.id)}
                                                className="h-4 w-4 accent-slate-900"
                                            />
                                        </td>
                                        <td className="px-4 py-4 align-top">
                                            <div className="flex items-center gap-3">
                                                <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                                                    {row.thumbnail_url && (
                                                        <Image src={row.thumbnail_url} alt="" fill sizes="40px" className="object-cover" />
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="truncate font-semibold text-slate-900">{row.name}</p>
                                                    <p className="truncate text-xs text-slate-500">
                                                        {[row.brand, row.status === "active" ? null : "Inactive"].filter(Boolean).join(" · ")}
                                                    </p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-4 py-4 align-top">
                                            <div className="flex flex-wrap gap-1.5">
                                                {SKIN_TYPES.map((type) => {
                                                    const on = row.skin_types.includes(type)
                                                    return (
                                                        <button
                                                            key={type}
                                                            type="button"
                                                            aria-pressed={on}
                                                            onClick={() => toggleSkin(row, type)}
                                                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"}`}
                                                        >
                                                            {type}
                                                        </button>
                                                    )
                                                })}
                                            </div>
                                        </td>
                                        <td className="px-4 py-4 align-top">
                                            <select
                                                aria-label={`Fragrance for ${row.name}`}
                                                value={row.fragrance_free}
                                                onChange={(e) => patchRows([row.id], () => ({ fragrance_free: e.target.value as Fragrance }))}
                                                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900"
                                            >
                                                <option value="unknown">Not specified</option>
                                                <option value="yes">Fragrance-free</option>
                                                <option value="no">Contains fragrance</option>
                                            </select>
                                        </td>
                                    </tr>
                                )
                            })}
                            {pageRows.length === 0 && (
                                <tr>
                                    <td colSpan={4} className="px-6 py-10 text-center text-sm text-slate-500">
                                        No products match these filters.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
                <span>
                    Page {currentPage} of {totalPages} · {filtered.length} products
                </span>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        disabled={currentPage <= 1}
                        onClick={() => setPage(currentPage - 1)}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold disabled:opacity-40"
                    >
                        Previous
                    </button>
                    <button
                        type="button"
                        disabled={currentPage >= totalPages}
                        onClick={() => setPage(currentPage + 1)}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold disabled:opacity-40"
                    >
                        Next
                    </button>
                </div>
            </div>

            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:left-64">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
                    <p className={`text-sm ${message?.tone === "error" ? "text-rose-600" : "text-slate-600"}`}>
                        {message?.text || (dirtyRows.length > 0 ? `${dirtyRows.length} unsaved change(s)` : "All changes saved")}
                    </p>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={suggestForUntagged}
                            className="h-10 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                        >
                            Suggest for untagged on this page
                        </button>
                        <button
                            type="button"
                            onClick={save}
                            disabled={busy || dirtyRows.length === 0}
                            className="h-10 rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                        >
                            {busy ? "Saving…" : "Save changes"}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}
