"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { ArrowRight, ChevronDown, Search, SearchX, X } from "lucide-react"
import { rememberBrowseOrigin, restoreBrowseScroll } from "@/lib/storefront-navigation"
import { isVisibleCatalogCategory, normalizeSearch, type CatalogCategory } from "@/lib/storefront-catalog"

const cardTints = [
    { bg: "#FFF0F0", accent: "#FF2D8D" },
    { bg: "#F5F0EB", accent: "#8B7355" },
    { bg: "#F0EEFF", accent: "#7C6FE0" },
    { bg: "#FFF5EB", accent: "#D4764A" },
    { bg: "#F0F7F4", accent: "#2E7D6F" },
    { bg: "#FFF0F5", accent: "#C2185B" },
    { bg: "#F5F0FF", accent: "#6B3FA0" },
    { bg: "#F0F4FF", accent: "#4A90D9" },
    { bg: "#FFF8F0", accent: "#B8860B" },
    { bg: "#F5FFF5", accent: "#4A7C59" },
]

const categoryImageMap: Record<string, string> = {
    face: "face.png", foundation: "face.png", "face-primer": "face.png",
    concealer: "face.png", blush: "face.png", contour: "face.png",
    highlighter: "face.png", compact: "face.png", "loose-powder": "face.png",
    "setting-spray": "face.png",
    lips: "lips.png", lipstick: "lips.png", "lip-liner": "lips.png",
    "liquid-lipstick": "lips.png", "lip-gloss": "lips.png", "lip-balm": "lips.png",
    "lip-tint": "lips.png",
    eyes: "eyes.png", "eye-shadow": "eyes.png", eyeliner: "eyes.png",
    kajal: "eyes.png", mascara: "eyes.png", "eye-brow-enhancers": "eyes.png",
    "false-eyelashes": "eyes.png",
    skincare: "skincare.png", serum: "skincare.png", moisturisers: "skincare.png",
    "cleansers--toners": "skincare.png", sunscreen: "skincare.png",
    "sheet-mask": "skincare.png",
    brushes: "brush.png", "brushes--accessories": "brush.png",
    "makeup-brushes": "brush.png", "makeup-remover--wipes": "brush.png",
}

const EXCLUDED_SLUGS = new Set(["exclusive", "essentials", "new-arrivals"])

const SPECIAL_CATEGORY_IMAGES: Record<string, string> = {
    "fun-size": "/minis/banner-lineup.jpg",
}

function getCategoryImage(slug: string, fallbackUrl?: string | null): string | null {
    if (fallbackUrl) return fallbackUrl
    if (SPECIAL_CATEGORY_IMAGES[slug]) return SPECIAL_CATEGORY_IMAGES[slug]
    const filename = categoryImageMap[slug]
    return filename ? `/categories/${filename}` : null
}

export function CategoryDirectory({ categories }: { categories: CatalogCategory[] }) {
    const params = useSearchParams()
    const urlQuery = params.get("q") || ""
    const urlGroup = params.get("group") || null

    const [query, setQuery] = useState(urlQuery)
    const [activeGroupSlug, setActiveGroupSlug] = useState<string | null>(urlGroup)

    useEffect(() => {
        setQuery(urlQuery)
    }, [urlQuery])

    useEffect(() => {
        setActiveGroupSlug(urlGroup)
    }, [urlGroup])

    useEffect(() => {
        requestAnimationFrame(() => restoreBrowseScroll(window.location.pathname + window.location.search))
    }, [])

    const syncUrl = (nextQuery: string, nextGroupSlug: string | null) => {
        const next = new URLSearchParams()
        if (nextQuery) next.set("q", nextQuery)
        if (nextGroupSlug) next.set("group", nextGroupSlug)
        window.history.replaceState(null, "", "/categories" + (next.size ? "?" + next : ""))
    }

    const handleSearchChange = (value: string) => {
        const clean = value.slice(0, 150)
        setQuery(clean)
        syncUrl(clean, activeGroupSlug)
    }

    const handleToggleGroup = (slug: string | null) => {
        setActiveGroupSlug(slug)
        syncUrl(query, slug)
    }

    const { parents, childrenMap } = useMemo(() => {
        const byId = new Map(categories.map((c) => [c.id, c]))
        const visible = categories.filter(
            (c) => isVisibleCatalogCategory(byId, c.id) && !EXCLUDED_SLUGS.has(c.slug)
        )
        const nextParents: CatalogCategory[] = []
        const nextChildrenMap: Record<string, CatalogCategory[]> = {}

        for (const cat of visible) {
            if (!cat.parent_id) {
                nextParents.push(cat)
            } else {
                if (!nextChildrenMap[cat.parent_id]) nextChildrenMap[cat.parent_id] = []
                nextChildrenMap[cat.parent_id].push(cat)
            }
        }

        nextParents.sort((a, b) => {
            if (a.slug === "fun-size") return 1
            if (b.slug === "fun-size") return -1
            return a.name.localeCompare(b.name)
        })
        for (const list of Object.values(nextChildrenMap)) {
            list.sort((a, b) => a.name.localeCompare(b.name))
        }

        return { parents: nextParents, childrenMap: nextChildrenMap }
    }, [categories])

    const queryNormalized = normalizeSearch(query)

    const filteredParents = useMemo(() => {
        return parents
            .map((parent, idx) => {
                const allChildren = childrenMap[parent.id] || []
                if (!queryNormalized) {
                    return { parent, idx, visibleChildren: allChildren, forcedExpand: false }
                }
                const parentMatches = normalizeSearch(parent.name).includes(queryNormalized)
                const matchingChildren = allChildren.filter((child) =>
                    normalizeSearch(child.name).includes(queryNormalized)
                )
                if (!parentMatches && matchingChildren.length === 0) return null
                return {
                    parent,
                    idx,
                    visibleChildren: matchingChildren.length > 0 ? matchingChildren : allChildren,
                    forcedExpand: matchingChildren.length > 0,
                }
            })
            .filter(
                (entry): entry is {
                    parent: CatalogCategory
                    idx: number
                    visibleChildren: CatalogCategory[]
                    forcedExpand: boolean
                } => Boolean(entry)
            )
    }, [parents, childrenMap, queryNormalized])

    return (
        <div
            className="min-h-screen bg-[#f7f5f2]"
            onClickCapture={(event) => {
                if ((event.target as HTMLElement).closest("a[href]")) {
                    rememberBrowseOrigin("categories")
                }
            }}
        >
            <div className="mx-auto max-w-5xl px-4 pb-24 pt-5 sm:px-6 lg:pt-8">
                {/* Header */}
                <div className="mb-4">
                    <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">Categories</h1>
                    <p role="status" className="mt-1 text-xs font-medium text-slate-500 sm:text-sm">
                        Discover {filteredParents.length} curated beauty {filteredParents.length === 1 ? "collection" : "collections"}
                    </p>
                </div>

                {/* Quick Search */}
                <div className="mb-6">
                    <label htmlFor="category-search" className="sr-only">
                        Find a category or subcategory
                    </label>
                    <div className="group flex h-12 w-full items-center gap-3 rounded-full border border-[#E7E1DA] bg-white pl-4 pr-2 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] transition-all duration-200 focus-within:border-[#fc2779]/45 focus-within:shadow-[0_8px_24px_-8px_rgba(252,39,121,0.18)] focus-within:ring-4 focus-within:ring-[#fc2779]/[0.07]">
                        <Search className="h-[18px] w-[18px] shrink-0 text-slate-400 transition-colors duration-200 group-focus-within:text-[#fc2779]" />
                        <input
                            id="category-search"
                            type="search"
                            enterKeyHint="search"
                            autoComplete="off"
                            placeholder="Search serum, lipstick, sunscreen..."
                            value={query}
                            maxLength={150}
                            onChange={(event) => handleSearchChange(event.target.value)}
                            className="min-w-0 flex-1 bg-transparent text-sm font-medium text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400 [&::-webkit-search-cancel-button]:hidden"
                        />
                        {query && (
                            <button
                                type="button"
                                aria-label="Clear category search"
                                onClick={() => handleSearchChange("")}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-[#fc2779]/10 hover:text-[#fc2779]"
                            >
                                <X className="h-3.5 w-3.5 stroke-[2.25]" />
                            </button>
                        )}
                    </div>
                </div>

                {/* Responsive Grid */}
                {filteredParents.length > 0 ? (
                    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
                        {filteredParents.map(({ parent, idx, visibleChildren, forcedExpand }) => {
                            const tint = cardTints[idx % cardTints.length]
                            const allChildrenCount = (childrenMap[parent.id] || []).length
                            const hasChildren = allChildrenCount > 0
                            const isExpanded = forcedExpand || (hasChildren && activeGroupSlug === parent.slug)
                            const bgImage = getCategoryImage(parent.slug, parent.image_url)
                            const numStr = (idx + 1).toString().padStart(2, "0")

                            const cardBody = (
                                <>
                                    {bgImage && (
                                        <img
                                            src={bgImage}
                                            alt={parent.name || "Category"}
                                            className="absolute inset-0 h-full w-full object-cover"
                                            style={{ backgroundColor: tint.bg }}
                                        />
                                    )}
                                    <div
                                        className="absolute inset-0"
                                        style={{
                                            background: bgImage
                                                ? `linear-gradient(100deg, ${tint.bg}F2 0%, ${tint.bg}CC 52%, ${tint.bg}4D 100%)`
                                                : tint.bg,
                                        }}
                                    />
                                    <div className="relative z-10 flex min-h-[156px] flex-col justify-between p-5 sm:min-h-[172px] sm:p-6">
                                        <div>
                                            <span
                                                className="text-[11px] font-bold tracking-wider"
                                                style={{ color: tint.accent }}
                                            >
                                                {numStr}
                                            </span>
                                            <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-[22px]">
                                                {parent.name}
                                            </h2>
                                            <p className="mt-1 text-xs font-semibold sm:text-sm" style={{ color: tint.accent }}>
                                                {hasChildren
                                                    ? `${allChildrenCount} ${allChildrenCount === 1 ? "category" : "categories"}`
                                                    : "Explore products"}
                                            </p>
                                        </div>
                                        <div className="flex justify-end">
                                            <span
                                                className={`flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors ${
                                                    isExpanded ? "bg-[#fc2779]" : "bg-slate-900"
                                                }`}
                                            >
                                                {hasChildren ? (
                                                    <ChevronDown
                                                        className={`h-4 w-4 transition-transform duration-200 ${
                                                            isExpanded ? "rotate-180" : ""
                                                        }`}
                                                    />
                                                ) : (
                                                    <ArrowRight className="h-4 w-4" />
                                                )}
                                            </span>
                                        </div>
                                    </div>
                                </>
                            )

                            return (
                                <div
                                    key={parent.id}
                                    className="overflow-hidden rounded-[24px] border border-[#E7E1DA] bg-white shadow-sm"
                                >
                                    {!hasChildren ? (
                                        <Link
                                            href={parent.slug === "fun-size" ? "/fun-size" : `/categories/${parent.slug}`}
                                            className="relative block min-h-[156px] w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779] sm:min-h-[172px]"
                                        >
                                            {cardBody}
                                        </Link>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => handleToggleGroup(isExpanded && !forcedExpand ? null : parent.slug)}
                                            aria-expanded={isExpanded}
                                            className="relative block min-h-[156px] w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779] sm:min-h-[172px]"
                                        >
                                            {cardBody}
                                        </button>
                                    )}

                                    {isExpanded && visibleChildren.length > 0 && (
                                        <div className="border-t border-[#E7E1DA] bg-[#FCFBF9] p-3.5 sm:p-4 space-y-2.5">
                                            <Link
                                                href={`/category/${parent.slug}`}
                                                className="flex min-h-11 items-center justify-between rounded-xl border border-[#E7E1DA] bg-white px-4 text-xs font-bold text-slate-900 hover:border-[#fc2779]/40 transition-colors"
                                            >
                                                <span>Shop all {parent.name}</span>
                                                <ArrowRight className="h-4 w-4 text-[#fc2779]" />
                                            </Link>
                                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                {visibleChildren.map((child) => (
                                                    <Link
                                                        key={child.id}
                                                        href={`/categories/${child.slug}`}
                                                        className="flex min-h-11 items-center gap-2.5 rounded-xl border border-[#E7E1DA] bg-white px-3.5 py-2 text-slate-800 hover:border-[#fc2779]/40 hover:bg-pink-50/30 transition-colors"
                                                    >
                                                        <span
                                                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                                                            style={{ backgroundColor: tint.accent }}
                                                        />
                                                        <span className="min-w-0 flex-1 truncate text-xs font-semibold sm:text-[13px]">
                                                            {child.name}
                                                        </span>
                                                        <ChevronDown className="h-3.5 w-3.5 -rotate-90 shrink-0 text-slate-400" />
                                                    </Link>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                ) : (
                    <div className="my-14 flex flex-col items-center rounded-2xl border border-dashed border-[#E7E1DA] bg-[#FCFBF9] px-6 py-14 text-center">
                        <SearchX className="h-10 w-10 text-slate-300" />
                        <p className="mt-3 text-base font-bold text-slate-800">No categories found</p>
                        <p className="mt-1 text-xs text-slate-500">Try searching another product type or collection</p>
                        {query && (
                            <button
                                type="button"
                                onClick={() => handleSearchChange("")}
                                className="mt-4 rounded-full bg-[#fc2779] px-4 py-2 text-xs font-bold text-white hover:bg-[#e0226b] transition-colors"
                            >
                                Clear search
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}
