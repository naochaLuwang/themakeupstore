"use client"

import Link from "next/link"
import { Sparkles, Store } from "lucide-react"
import { browseCategoryFacets, type CatalogCategory, type CatalogState } from "@/lib/storefront-catalog"

interface ShopMerchandisingProps {
    title: string
    state: CatalogState
    categories: CatalogCategory[]
    brands: string[]
    filterCount: number
    onNavigate: (next: CatalogState) => void
}

export function ShopMerchandising({
    title,
    state,
    categories,
    brands,
    filterCount,
    onNavigate,
}: ShopMerchandisingProps) {
    const cleanFacets = browseCategoryFacets(categories)
    const topCategories = cleanFacets.filter((c) => !c.parent_id)
    const railCategories = (topCategories.length > 0 ? topCategories : cleanFacets).slice(0, 12)
    const spotlightBrands = brands.slice(0, 8)
    const showBrandStrip = filterCount === 0 && !state.q && spotlightBrands.length > 0

    const toggleCategory = (slug: string) => {
        const exists = state.categories.includes(slug)
        const nextCategories = exists
            ? state.categories.filter((c) => c !== slug)
            : [slug]
        onNavigate({ ...state, categories: nextCategories })
    }

    return (
        <header className="bg-white border-b border-neutral-200">
            <div className="max-w-7xl mx-auto px-4 lg:px-6 pt-6 sm:pt-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-950 leading-[1.1]">
                        {title}
                    </h1>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-1 text-[11px] font-semibold text-emerald-800">
                            <Store className="w-3.5 h-3.5 shrink-0" />
                            2-Hr Wangkhei Pickup
                        </span>
                        <Link
                            href="/routine-builder"
                            className="inline-flex items-center gap-1.5 rounded-full border border-pink-200 bg-pink-50 px-3.5 py-1 text-[11px] font-bold text-[#fc2779] hover:bg-pink-100/70 transition-colors"
                        >
                            <Sparkles className="w-3.5 h-3.5 shrink-0" />
                            3-Step Routine Builder
                        </Link>
                    </div>
                </div>

                {railCategories.length > 0 && (
                    <nav
                        aria-label="Shop categories"
                        className="-mx-4 px-4 lg:mx-0 lg:px-0 mt-4 flex items-center gap-6 overflow-x-auto no-scrollbar border-t border-neutral-100"
                    >
                        <button
                            type="button"
                            onClick={() => onNavigate({ ...state, categories: [] })}
                            aria-pressed={state.categories.length === 0}
                            className={`relative shrink-0 py-3 text-xs font-semibold tracking-wide transition-colors border-b-2 -mb-px ${
                                state.categories.length === 0
                                    ? "border-[#fc2779] text-slate-950"
                                    : "border-transparent text-slate-500 hover:text-slate-950"
                            }`}
                        >
                            All
                        </button>
                        {railCategories.map((cat) => {
                            const active = state.categories.includes(cat.slug)
                            return (
                                <button
                                    key={cat.id}
                                    type="button"
                                    onClick={() => toggleCategory(cat.slug)}
                                    aria-pressed={active}
                                    className={`relative shrink-0 py-3 text-xs font-semibold tracking-wide transition-colors border-b-2 -mb-px whitespace-nowrap ${
                                        active
                                            ? "border-[#fc2779] text-slate-950"
                                            : "border-transparent text-slate-500 hover:text-slate-950"
                                    }`}
                                >
                                    {cat.name}
                                </button>
                            )
                        })}
                    </nav>
                )}

                {showBrandStrip && (
                    <div className="flex items-center gap-4 overflow-x-auto no-scrollbar border-t border-neutral-100 py-2.5 text-xs">
                        <span className="shrink-0 text-[11px] font-medium text-neutral-400">
                            Featured
                        </span>
                        <div className="flex items-center gap-4 shrink-0">
                            {spotlightBrands.map((brand) => (
                                <button
                                    key={brand}
                                    type="button"
                                    onClick={() => onNavigate({ ...state, brands: [brand] })}
                                    className="shrink-0 whitespace-nowrap font-medium text-slate-700 hover:text-[#fc2779] transition-colors"
                                >
                                    {brand}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </header>
    )
}
