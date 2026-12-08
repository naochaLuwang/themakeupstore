"use client"

import { useState } from "react"
import {
    CATALOG_PRICES,
    browseCategoryFacets,
    type CatalogCategory,
    type CatalogState,
} from "@/lib/storefront-catalog"

interface ShopFilterSidebarProps {
    state: CatalogState
    brands: string[]
    categories: CatalogCategory[]
    filterCount: number
    onNavigate: (next: CatalogState) => void
    onClearAll: () => void
}

export function ShopFilterSidebar({
    state,
    brands,
    categories,
    filterCount,
    onNavigate,
    onClearAll,
}: ShopFilterSidebarProps) {
    const [brandQuery, setBrandQuery] = useState("")
    const cleanCategories = browseCategoryFacets(categories)
    const visibleBrands = brands.filter((b) =>
        b.toLowerCase().includes(brandQuery.trim().toLowerCase())
    )

    const toggleListValue = (field: "brands" | "categories", value: string) => {
        const current = state[field]
        const next = current.includes(value)
            ? current.filter((item) => item !== value)
            : [...current, value]
        onNavigate({ ...state, [field]: next })
    }

    return (
        <aside
            aria-label="Catalog filters"
            className="hidden lg:block w-56 xl:w-60 shrink-0 sticky top-28 self-start max-h-[calc(100vh-8rem)] overflow-y-auto pr-4"
        >
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-950">
                    Filter
                </h2>
                {filterCount > 0 && (
                    <button
                        type="button"
                        onClick={onClearAll}
                        className="text-xs font-medium text-[#fc2779] hover:underline"
                    >
                        Reset ({filterCount})
                    </button>
                )}
            </div>

            <div className="divide-y divide-neutral-200/80">
                {/* Availability & Deals */}
                <div className="py-4 space-y-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                        Availability
                    </p>
                    <label className="flex items-center gap-2.5 text-[13px] text-slate-800 cursor-pointer hover:text-slate-950">
                        <input
                            type="checkbox"
                            checked={state.inStock}
                            onChange={(e) => onNavigate({ ...state, inStock: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#fc2779]"
                        />
                        <span>In stock only</span>
                    </label>
                    <label className="flex items-center gap-2.5 text-[13px] text-slate-800 cursor-pointer hover:text-slate-950">
                        <input
                            type="checkbox"
                            checked={state.onSale}
                            onChange={(e) => onNavigate({ ...state, onSale: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#fc2779]"
                        />
                        <span>On sale</span>
                    </label>
                </div>

                {/* Price */}
                <fieldset className="py-4 space-y-2">
                    <legend className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mb-1">
                        Price
                    </legend>
                    {[{ value: "", label: "All prices" }, ...CATALOG_PRICES].map((price) => (
                        <label
                            key={price.value || "all"}
                            className="flex items-center gap-2.5 text-[13px] text-slate-800 cursor-pointer hover:text-slate-950"
                        >
                            <input
                                type="radio"
                                name="sidebar-price"
                                checked={state.price === price.value}
                                onChange={() => onNavigate({ ...state, price: price.value })}
                                className="h-3.5 w-3.5 accent-[#fc2779]"
                            />
                            <span>{price.label}</span>
                        </label>
                    ))}
                </fieldset>

                {/* Categories */}
                {cleanCategories.length > 0 && (
                    <fieldset className="py-4 space-y-2">
                        <legend className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mb-1">
                            Category
                        </legend>
                        <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                            {cleanCategories.map((cat) => (
                                <label
                                    key={cat.id}
                                    className="flex items-center gap-2.5 text-[13px] text-slate-800 cursor-pointer hover:text-slate-950"
                                >
                                    <input
                                        type="checkbox"
                                        checked={state.categories.includes(cat.slug)}
                                        onChange={() => toggleListValue("categories", cat.slug)}
                                        className="h-3.5 w-3.5 shrink-0 accent-[#fc2779]"
                                    />
                                    <span className="truncate">{cat.name}</span>
                                </label>
                            ))}
                        </div>
                    </fieldset>
                )}

                {/* Brands */}
                {brands.length > 0 && (
                    <fieldset className="py-4 space-y-2.5">
                        <legend className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mb-1">
                            Brand
                        </legend>
                        <input
                            type="search"
                            aria-label="Filter brands in sidebar"
                            placeholder="Search brand"
                            value={brandQuery}
                            onChange={(e) => setBrandQuery(e.target.value)}
                            className="h-8 w-full border-b border-neutral-300 bg-transparent text-xs text-slate-900 placeholder:text-neutral-400 focus:outline-none focus:border-[#fc2779]"
                        />
                        <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                            {visibleBrands.map((brand) => (
                                <label
                                    key={brand}
                                    className="flex items-center gap-2.5 text-[13px] text-slate-800 cursor-pointer hover:text-slate-950"
                                >
                                    <input
                                        type="checkbox"
                                        checked={state.brands.includes(brand)}
                                        onChange={() => toggleListValue("brands", brand)}
                                        className="h-3.5 w-3.5 shrink-0 accent-[#fc2779]"
                                    />
                                    <span className="truncate">{brand}</span>
                                </label>
                            ))}
                        </div>
                    </fieldset>
                )}
            </div>
        </aside>
    )
}
