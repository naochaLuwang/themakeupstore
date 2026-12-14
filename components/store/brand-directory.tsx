'use client'

import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { Search, SearchX, X } from 'lucide-react'
import { normalizeSearch, type CatalogCategory } from '@/lib/storefront-catalog'

// Keep the original category-directory exclusions; product brand strings are not directory entries.
const BLACKLISTED_NAMES = new Set([
  'Foundation', 'Concealer', 'Face Primer', 'Lipstick', 'Lip Gloss', 'Lip Liner', 'Liquid Lipstick',
  'Blush', 'Bronzer & Contour', 'Highlighter & Illuminator', 'Loose Powder', 'Compact',
  'Eye Brow Enhancers', 'Eyeliner', 'Mascara', 'Eye shadow', 'Setting Spray', 'Makeup Remover',
  'Skincare', 'Fragrance', 'Tools & Brushes', 'Kajal', 'Lip Balm', 'Lip Tint',
  'Cleansers & Toners', 'Moisturisers', 'Serum', 'Sunscreen', 'False Eyelashes',
  'Makeup Brushes', 'Makeup remover & wipes', 'Face Mask', 'Sponges & Applicators', 'Lenses',
].map((name) => name.toLowerCase()))

type BrandGroupFilter = 'all' | 'exclusive' | 'essentials'

export function BrandDirectory({ categories }: { categories: CatalogCategory[] }) {
  const params = useSearchParams()
  const urlQuery = params.get('q') || ''
  const [query, setQuery] = useState(urlQuery)
  const [activeGroup, setActiveGroup] = useState<BrandGroupFilter>('all')

  useEffect(() => {
    setQuery(urlQuery)
  }, [urlQuery])

  const byId = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories])

  const allActiveBrands = useMemo(() => {
    return categories
      .filter((category) => {
        if (!category.parent_id || BLACKLISTED_NAMES.has(category.name.toLowerCase())) return false
        let node: CatalogCategory | undefined = category
        const seen = new Set<string>()
        while (node && !seen.has(node.id)) {
          if (!node.is_active) return false
          seen.add(node.id)
          if (!node.parent_id) return true
          node = byId.get(node.parent_id)
        }
        return false
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [categories, byId])

  const queryNormalized = normalizeSearch(query)
  const visible = useMemo(
    () =>
      queryNormalized
        ? allActiveBrands.filter((category) => normalizeSearch(category.name).includes(queryNormalized))
        : allActiveBrands,
    [allActiveBrands, queryNormalized]
  )

  function updateSearch(value: string) {
    const clean = value.slice(0, 150)
    setQuery(clean)
    const next = new URLSearchParams()
    if (clean) next.set('q', clean)
    window.history.replaceState(null, '', '/brands' + (next.size ? '?' + next : ''))
  }

  const exclusiveBrands = useMemo(
    () => visible.filter((category) => byId.get(category.parent_id!)?.slug.toLowerCase().includes('exclusive')),
    [visible, byId]
  )
  const essentialsBrands = useMemo(
    () => visible.filter((category) => !byId.get(category.parent_id!)?.slug.toLowerCase().includes('exclusive')),
    [visible, byId]
  )

  const groups = useMemo(() => {
    const all = [
      { id: 'exclusive' as const, label: 'EXCLUSIVE', subtitle: 'Curated luxury beauty', brands: exclusiveBrands },
      { id: 'essentials' as const, label: 'ESSENTIALS', subtitle: 'Everyday favorites', brands: essentialsBrands },
    ]
    return activeGroup === 'all' ? all : all.filter((group) => group.id === activeGroup)
  }, [activeGroup, exclusiveBrands, essentialsBrands])

  const displayedBrands = useMemo(() => groups.flatMap((group) => group.brands), [groups])

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 lg:pt-8">
      {/* Header */}
      <div className="mb-4">
        <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">BRANDS</h1>
        <p role="status" className="mt-1 text-xs font-medium text-slate-500 sm:text-sm">
          {displayedBrands.length} {displayedBrands.length === 1 ? 'brand' : 'brands'} on The Makeup Store
        </p>
      </div>

      {/* Compact Search + Collection Filters */}
      <div className="mb-6 space-y-2 rounded-xl border border-[#E7E1DA] bg-[#FCFBF9] p-2.5">
        <label htmlFor="brand-search" className="sr-only">Find a brand</label>
        <div className="flex h-11 w-full items-center gap-2.5 rounded-lg border border-[#E7E1DA] bg-white px-3.5 focus-within:border-[#fc2779]/50 focus-within:ring-2 focus-within:ring-[#fc2779]/10 transition-all">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            id="brand-search"
            type="search"
            autoComplete="off"
            placeholder="Search brands..."
            value={query}
            maxLength={150}
            onChange={(event) => updateSearch(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear brand search"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              onClick={() => updateSearch('')}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by brand collection">
          {([
            { id: 'all', label: `All (${visible.length})` },
            { id: 'exclusive', label: `Exclusive (${exclusiveBrands.length})` },
            { id: 'essentials', label: `Essentials (${essentialsBrands.length})` },
          ] as const).map((tab) => {
            const selected = activeGroup === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setActiveGroup(tab.id)}
                className={`h-7 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                  selected
                    ? 'bg-[#fc2779] text-white shadow-2xs'
                    : 'border border-[#E7E1DA] bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Brand Grids */}
      {groups.map(
        (group) =>
          group.brands.length > 0 && (
            <section key={group.id} aria-label={group.label} className="mb-10">
              <div className="mb-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-[#E7E1DA]" />
                <div className="text-center">
                  <h2
                    className={`text-xs font-black tracking-[0.2em] ${
                      group.label === 'EXCLUSIVE' ? 'text-[#fc2779]' : 'text-slate-800'
                    }`}
                  >
                    {group.label}
                  </h2>
                  <p className="text-[10px] text-slate-400">{group.subtitle}</p>
                </div>
                <div className="h-px flex-1 bg-[#E7E1DA]" />
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3.5 md:grid-cols-5 lg:grid-cols-6">
                {group.brands.map((category) => {
                  const parent = byId.get(category.parent_id!)
                  const section = parent && ['exclusive', 'essentials'].includes(parent.slug) ? parent.slug : 'categories'

                  return (
                    <Link
                      key={category.id}
                      href={`/${section}/${category.slug}`}
                      aria-label={category.name}
                      className="group relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-[#E7E1DA] bg-white p-3 text-center shadow-2xs transition-all hover:border-[#fc2779]/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                    >
                      {category.image_url ? (
                        <Image
                          src={category.image_url}
                          alt=""
                          width={240}
                          height={180}
                          className="h-4/5 w-4/5 object-contain transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="font-daciana text-3xl tracking-widest text-slate-300 transition-colors group-hover:text-[#fc2779]"
                        >
                          {category.name.charAt(0)}
                        </span>
                      )}
                    </Link>
                  )
                })}
              </div>
            </section>
          )
      )}

      {/* Empty State */}
      {!displayedBrands.length && (
        <div className="my-16 flex flex-col items-center rounded-2xl border border-dashed border-[#E7E1DA] bg-[#FCFBF9] px-6 py-14 text-center">
          <SearchX className="h-10 w-10 text-slate-300" />
          <p className="mt-3 text-base font-bold text-slate-800">No brands found</p>
          <p className="mt-1 text-xs text-slate-500">Try a different search term or reset your filter</p>
          {(query || activeGroup !== 'all') && (
            <button
              type="button"
              onClick={() => {
                updateSearch('')
                setActiveGroup('all')
              }}
              className="mt-4 rounded-full bg-[#fc2779] px-4 py-2 text-xs font-bold text-white hover:bg-[#e0226b] transition-colors"
            >
              Clear search
            </button>
          )}
        </div>
      )}
    </div>
  )
}
