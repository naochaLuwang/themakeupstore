'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import * as Dialog from '@radix-ui/react-dialog'
import { Search, SlidersHorizontal, X, Loader2, MessageSquareText } from 'lucide-react'
import { isAiChatEnabled, openBeautyAdvisor } from './beauty-advisor-widget'
import { ProductCard } from './product-card'
import { useFlashSales } from './flash-sales-provider'
import { ACTIVE_INGREDIENTS, CATALOG_PRICES, CATALOG_SORTS, browseCategoryFacets, catalogFilterCount, catalogParams, isIdleSearchState, readCatalogState, type CatalogResult, type CatalogScope, type CatalogState } from '@/lib/storefront-catalog'
import { clearDiscoveryHistory, readDiscoveryHistory, rememberSearch, rememberViewedProduct } from '@/lib/storefront-history'
import { rememberBrowseOrigin, restoreBrowseScroll } from '@/lib/storefront-navigation'
import { discoveryEvent } from '@/lib/storefront-events'
import { MobileSearchBar, SearchLanding } from './mobile-search-screen'
import { StorefrontBarcodeScan } from './storefront-barcode-scan'
import { ShopMerchandising } from './shop-merchandising'
import { ShopBackToTop } from './shop-back-to-top'

const GRID_BATCH_SIZE = 60
const cache = new Map<string, { data: CatalogResult; expires: number }>()
const clearFilters = (state: CatalogState): CatalogState => ({ ...state, categories: [], brands: [], ingredients: [], price: '', inStock: false, onSale: false })
export function CatalogBrowser({ search = false, scope = {}, title = 'Shop all products', presentation = 'shop', initialResult }: { search?: boolean; scope?: CatalogScope; title?: string; presentation?: 'shop' | 'collection' | 'editorial' | 'fun-size'; initialResult?: CatalogResult }) {
  const pathname = usePathname(), params = useSearchParams()
  const { userTier: contextUserTier } = useFlashSales()
  const state = readCatalogState(new URLSearchParams(params.toString()), search)
  const stateJson = JSON.stringify(state), scopeJson = JSON.stringify(scope)
  const serverIdle = isIdleSearchState(state, search)
  const routeKey = pathname + '?' + catalogParams(state, search) + ':' + scopeJson
  const effectiveTier = contextUserTier ?? initialResult?.userTier ?? null
  const key = (serverIdle ? 'idle' : effectiveTier || 'anon') + ':' + routeKey
  const [text, setText] = useState(state.q)
  // The server result belongs to the key it arrived with; later key changes must not reuse it.
  const seed = useRef({ key, result: initialResult })
  const backgroundRefresh = useRef(false), touched = useRef(0), lastRouteRef = useRef(routeKey), hydratedTierRef = useRef(effectiveTier)
  const [result, setResult] = useState<CatalogResult | null>(() => {
    const hit = cache.get(key)
    return (hit && hit.expires > Date.now() ? hit.data : null) || initialResult || null
  })
  const resultRef = useRef<CatalogResult | null>(result)
  resultRef.current = result
  const [loading, setLoading] = useState(!initialResult && !cache.get(key)), [error, setError] = useState(''), [reload, setReload] = useState(0)
  const [filterOpen, setFilterOpen] = useState(false), [draft, setDraft] = useState(state), [brandSearch, setBrandSearch] = useState('')
  const [history, setHistory] = useState<ReturnType<typeof readDiscoveryHistory>>({ searches: [], products: [] })
  const [visibleCount, setVisibleCount] = useState(GRID_BATCH_SIZE)
  const restore = useRef(true), root = useRef<HTMLDivElement>(null), shopSentinel = useRef<HTMLDivElement>(null), loadMoreSentinel = useRef<HTMLDivElement>(null)
  const count = catalogFilterCount(state)
  const idle = search && text.trim().length < 2 && !count
  const pendingText = text.trim() !== state.q
  const collection = !search && (presentation === 'collection' || presentation === 'fun-size')
  const isShop = !search && presentation === 'shop'
  function navigate(next: CatalogState, replace = false) {
    try { sessionStorage.setItem('tms:scroll:' + location.pathname + location.search, String(document.getElementById('app-scroller')?.scrollTop || 0)) } catch { /* Optional scroll restoration. */ }
    const query = catalogParams(next, search).toString()
    const href = pathname + (query ? '?' + query : '')
    restore.current = false
    backgroundRefresh.current = false
    if (href !== location.pathname + location.search) window.history[replace ? 'replaceState' : 'pushState'](null, '', href)
    if (!replace) root.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }
  useEffect(() => { setText(readCatalogState(new URLSearchParams(params.toString()), search).q) }, [params, search])
  useEffect(() => {
    if (text.trim() === state.q) return
    const timer = setTimeout(() => navigate({ ...state, q: text.trim().slice(0, 150) }, true), 180)
    return () => clearTimeout(timer)
    // URL state is captured by the timer; an external navigation cancels it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, stateJson, pathname])
  useEffect(() => {
    const update = () => setHistory(readDiscoveryHistory())
    const back = () => { restore.current = true }
    // Focus and visibility fire together; one silent refresh per 30s is enough.
    const refresh = () => {
      if (document.visibilityState !== 'visible' || Date.now() - touched.current < 30_000) return
      touched.current = Date.now(); backgroundRefresh.current = true; setReload(n => n + 1)
    }
    update(); window.addEventListener('storefront:history', update); window.addEventListener('popstate', back)
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh)
    return () => { window.removeEventListener('storefront:history', update); window.removeEventListener('popstate', back); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh) }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    let current = true, timer: ReturnType<typeof setTimeout> | undefined
    const currentState = JSON.parse(stateJson) as CatalogState
    const currentScope = JSON.parse(scopeJson) as CatalogScope
    const background = backgroundRefresh.current
    backgroundRefresh.current = false
    const sameRoute = lastRouteRef.current === routeKey
    lastRouteRef.current = routeKey
    const tierChanged = hydratedTierRef.current !== effectiveTier
    hydratedTierRef.current = effectiveTier
    if (seed.current.result !== initialResult) seed.current = { key, result: initialResult }
    const restorePosition = () => {
      if (restore.current && !background) {
        restore.current = false
        requestAnimationFrame(() => { if (current) restoreBrowseScroll(pathname + location.search) })
      }
    }
    let hasSavedScroll = false
    try { hasSavedScroll = Number(sessionStorage.getItem('tms:scroll:' + pathname + location.search) || 0) > 0 } catch { /* ignore */ }
    if (!sameRoute) {
      setVisibleCount(hasSavedScroll && restore.current ? Number.MAX_SAFE_INTEGER : GRID_BATCH_SIZE)
    } else if (hasSavedScroll && restore.current) {
      setVisibleCount(Number.MAX_SAFE_INTEGER)
    }
    const seeded = seed.current.key === key && seed.current.result
    const cached = cache.get(key) || (seeded ? { data: seed.current.result!, expires: Math.min(seed.current.result!.validUntil, Date.now() + 30_000) } : undefined)
    setError('')
    if (cached && !background && cached.expires > Date.now()) {
      cache.set(key, cached)
      setResult(cached.data); setLoading(false); restorePosition()
      timer = setTimeout(() => { backgroundRefresh.current = true; setReload(n => n + 1) }, Math.max(1000, cached.expires - Date.now()))
    } else {
      // Stale results or tier-hydration switches keep visible products on screen during silent refresh.
      const keepVisible = (background && cached?.data) || (sameRoute && tierChanged ? resultRef.current : null)
      if (keepVisible) { setResult(keepVisible); setLoading(false) } else { setResult(null); setLoading(true) }
      void load(Boolean(keepVisible))
    }
    async function load(silent = background) {
      try {
        const requestParams = catalogParams(currentState, search)
        requestParams.set('mode', search ? 'search' : 'browse')
        if (currentScope.category) requestParams.set('scope', currentScope.category)
        if (currentScope.concern) requestParams.set('concern', currentScope.concern)
        for (const extra of currentScope.extraCategories || []) requestParams.append('extra', extra)
        const response = await fetch('/api/products/search?' + requestParams, { signal: controller.signal })
        if (!response.ok) throw new Error('Products could not be loaded. Please retry.')
        const data: CatalogResult = await response.json()
        if (!current) return
        if (cache.size >= 12) cache.delete(cache.keys().next().value!)
        cache.set(key, { data, expires: Math.min(Date.now() + 30_000, data.validUntil) })
        touched.current = Date.now()
        setResult(data); setLoading(false); restorePosition()
        if (!silent) discoveryEvent('results', { query: currentState.q, total: data.total })
        timer = setTimeout(() => { backgroundRefresh.current = true; setReload(n => n + 1) }, Math.max(1000, data.validUntil - Date.now()))
      } catch {
        if (!current || controller.signal.aborted) return
        // A failed silent refresh keeps the visible results and retries later.
        if ((silent && (cached || resultRef.current))) { setLoading(false); timer = setTimeout(() => { backgroundRefresh.current = true; setReload(n => n + 1) }, 30_000); return }
        setResult(null); setLoading(false); setError('Products could not be loaded. Check your connection and retry.')
      }
    }
    return () => { current = false; controller.abort(); if (timer) clearTimeout(timer) }
  }, [key, effectiveTier, routeKey, stateJson, scopeJson, search, pathname, reload, initialResult])
  const totalProducts = result?.products.length || 0
  useEffect(() => {
    const sentinel = loadMoreSentinel.current
    if (!sentinel || typeof IntersectionObserver === 'undefined' || visibleCount >= totalProducts) return
    const scroller = document.getElementById('app-scroller')
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(totalProducts, prev + GRID_BATCH_SIZE))
        }
      },
      { root: scroller || null, rootMargin: '900px 0px' }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [visibleCount, totalProducts])
  const updateFilter = (name: 'brands' | 'categories' | 'ingredients', value: string) => setDraft(previous => ({ ...previous,
    [name]: previous[name].includes(value) ? previous[name].filter(v => v !== value) : [...previous[name], value] }))
  function submit() {
    if (text.trim().length >= 2) { rememberSearch(text); discoveryEvent('search', { query: text.trim(), source: 'results' }) }
    navigate({ ...state, q: text.trim().slice(0, 150) })
  }
  return <section ref={root} className={collection || isShop ? "scroll-mt-24 pb-24" : "scroll-mt-24 pb-8"} aria-label={title}>
    {search && <><MobileSearchBar value={text} onChange={setText} onSubmit={submit} onClear={() => { setText(''); navigate({ ...state, q: '' }, true) }} /><form role="search" aria-label="Tablet product search" onSubmit={event => { event.preventDefault(); submit() }} className="mx-auto hidden max-w-3xl px-4 pb-1 pt-2 md:block xl:hidden">
      <label htmlFor="catalog-desktop-search" className="sr-only">Search products, brands and shades</label>
      <div className="flex h-11 items-center gap-2 rounded-full bg-gray-100 pl-4 pr-1.5">
        <Search className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
        <input id="catalog-desktop-search" type="search" enterKeyHint="search" autoComplete="off" maxLength={150} placeholder="Try lipstick, Rare Beauty or a shade"
          value={text} onChange={event => setText(event.target.value)} className="min-w-0 flex-1 bg-transparent text-sm text-gray-800 outline-none [&::-webkit-search-cancel-button]:hidden" />
        {text && <button type="button" aria-label="Clear search" className="flex h-9 w-7 items-center justify-center text-gray-400" onClick={() => { setText(''); navigate({ ...state, q: '' }, true) }}><X className="h-4 w-4" /></button>}
        <StorefrontBarcodeScan
          source="search"
          buttonClassName="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-white hover:text-[#fc2779] transition-colors disabled:opacity-50"
          onSearchFallback={() => document.getElementById('catalog-desktop-search')?.focus()}
        />
        {isAiChatEnabled() && (
          <button
            type="button"
            aria-label="Ask AI Chat"
            onClick={() => openBeautyAdvisor(text.trim() || undefined)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-slate-950 px-3 text-[11px] font-semibold text-white hover:bg-[#fc2779] transition-colors"
          >
            <MessageSquareText aria-hidden="true" className="h-3.5 w-3.5" />
            <span>AI Chat</span>
          </button>
        )}
        <button type="submit" className="sr-only">Search</button>
      </div>
    </form></>}
    {isShop && (
      <>
        <ShopMerchandising
          title={title}
          state={state}
          categories={result?.facets.categories || []}
          brands={result?.facets.brands || []}
          filterCount={count}
          onNavigate={(next) => navigate(next)}
        />
        <div ref={shopSentinel} aria-hidden="true" className="h-px w-full pointer-events-none" />
      </>
    )}
    <div className={isShop ? "max-w-7xl mx-auto px-4 lg:px-6 pt-3 pb-10" : undefined}>
    <div className={search ? "border-b border-gray-100 bg-white px-4 py-1" : collection ? "bg-white px-4 pb-3 pt-4" : isShop ? "border-b border-neutral-100 bg-white py-3" : "sticky top-16 z-30 border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur-sm md:top-24"}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
        {isShop ? (
          <>
            <p role="status" aria-live="polite" className="text-xs font-medium text-neutral-500 shrink-0 tabular-nums">
              {error ? 'Results unavailable' : loading || pendingText ? 'Loading products…' : `${result?.total || 0} products`}
            </p>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                aria-pressed={state.inStock}
                onClick={() => navigate({ ...state, inStock: !state.inStock })}
                className={`min-h-8 shrink-0 rounded-full border px-3 text-[11px] font-medium transition-colors ${state.inStock ? 'border-[#fc2779] text-[#fc2779]' : 'border-neutral-200 text-neutral-600 hover:border-neutral-300'}`}
              >
                In stock
              </button>
              <button
                type="button"
                aria-pressed={state.onSale}
                onClick={() => navigate({ ...state, onSale: !state.onSale })}
                className={`min-h-8 shrink-0 rounded-full border px-3 text-[11px] font-medium transition-colors ${state.onSale ? 'border-[#fc2779] text-[#fc2779]' : 'border-neutral-200 text-neutral-600 hover:border-neutral-300'}`}
              >
                On sale
              </button>
              <button
                type="button"
                aria-pressed={state.price === 'under-500'}
                onClick={() => navigate({ ...state, price: state.price === 'under-500' ? '' : 'under-500' })}
                className={`min-h-8 shrink-0 rounded-full border px-3 text-[11px] font-medium transition-colors ${state.price === 'under-500' ? 'border-[#fc2779] text-[#fc2779]' : 'border-neutral-200 text-neutral-600 hover:border-neutral-300'}`}
              >
                Under ₹500
              </button>
            </div>
          </>
        ) : (
          <p role="status" aria-live="polite" className={search ? "text-[13px] font-medium text-gray-500" : "text-xs font-semibold text-slate-500"}>{error ? 'Results unavailable' : loading || pendingText ? 'Loading products…' : idle ? '' : `${result?.total || 0} ${search ? 'results' : 'products'}`}</p>
        )}
        {collection && <div className="flex items-center gap-2 overflow-x-auto no-scrollbar"><button type="button" aria-pressed={state.inStock} onClick={() => navigate({ ...state, inStock: !state.inStock })} className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3 text-[10px] font-semibold ${state.inStock ? 'border-rose-400/25 bg-rose-50 text-rose-500' : 'border-slate-200 bg-slate-50 text-slate-500'}`}><span aria-hidden="true" className={`h-3.5 w-3.5 rounded-sm border ${state.inStock ? 'border-rose-500 bg-rose-500' : 'border-slate-300'}`} />In Stock Only</button><button type="button" aria-pressed={state.onSale} onClick={() => navigate({ ...state, onSale: !state.onSale })} className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3 text-[10px] font-semibold ${state.onSale ? 'border-rose-400/25 bg-rose-50 text-rose-500' : 'border-slate-200 bg-slate-50 text-slate-500'}`}><span aria-hidden="true" className={`h-3.5 w-3.5 rounded-sm border ${state.onSale ? 'border-rose-500 bg-rose-500' : 'border-slate-300'}`} />On Sale</button><button type="button" aria-pressed={state.price === 'under-500'} onClick={() => navigate({ ...state, price: state.price === 'under-500' ? '' : 'under-500' })} className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[10px] font-semibold ${state.price === 'under-500' ? 'border-rose-400/25 bg-rose-50 text-rose-500' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>Under ₹500</button></div>}
        <div data-bottom-controls={isShop ? 'shop' : undefined} className={collection ? "fixed bottom-0 left-0 right-0 z-[410] flex items-center border-t border-slate-100 bg-white pb-[env(safe-area-inset-bottom)]" : isShop ? "fixed bottom-0 left-0 right-0 z-[410] flex items-center border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] lg:bottom-5 lg:left-1/2 lg:right-auto lg:-translate-x-1/2 lg:rounded-full lg:border lg:border-neutral-200 lg:shadow-lg lg:pb-0 lg:overflow-hidden" : "flex items-center gap-2"}>
          <label className="sr-only" htmlFor="catalog-sort">Sort products</label>
          <select id="catalog-sort" value={state.sort} onChange={event => navigate({ ...state, sort: event.target.value as CatalogState['sort'] })} className={collection ? "order-2 min-h-14 w-1/2 border-0 border-l border-slate-100 bg-white px-6 text-xs font-semibold text-slate-800" : isShop ? "order-2 min-h-14 w-1/2 border-0 border-l border-neutral-200 bg-white px-6 text-xs font-semibold text-slate-900 lg:min-h-11 lg:w-auto lg:px-5" : search ? "min-h-11 max-w-40 border-0 bg-white px-1 text-[13px] text-gray-600" : "min-h-11 max-w-44 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-700"}>
            {CATALOG_SORTS.filter(option => search || option.value !== 'relevance').map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <Dialog.Root open={filterOpen} onOpenChange={open => { if (open) { setDraft(state); setBrandSearch('') }; setFilterOpen(open) }}>
            <Dialog.Trigger className={collection ? "order-1 flex min-h-14 w-1/2 items-center justify-center gap-2 text-xs font-semibold text-slate-800 hover:bg-slate-50" : isShop ? "order-1 flex min-h-14 w-1/2 items-center justify-center gap-2 text-xs font-semibold text-slate-900 hover:bg-neutral-50 lg:min-h-11 lg:w-auto lg:px-6" : search ? "flex min-h-11 items-center gap-1.5 px-1 text-[13px] font-medium text-gray-600" : "flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-700"}><SlidersHorizontal className="h-3.5 w-3.5" />Filters{count ? ` (${count})` : ''}</Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-[600] bg-black/40" />
              <Dialog.Content className="fixed bottom-0 left-0 right-0 z-[610] flex max-h-[85dvh] flex-col rounded-t-[2rem] bg-white shadow-xl sm:left-auto sm:top-0 sm:w-[420px] sm:max-h-none sm:rounded-none">
                <div className="flex items-center justify-between border-b border-slate-100 p-5"><div><Dialog.Title className="text-lg font-bold text-slate-900">Filter products</Dialog.Title><Dialog.Description className="text-sm text-slate-500">Choose filters, then show results.</Dialog.Description></div><Dialog.Close aria-label="Close filters" className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-slate-100"><X className="h-5 w-5" /></Dialog.Close></div>
                <div className="flex-1 space-y-6 overflow-y-auto p-5">
                  <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={draft.inStock} onChange={event => setDraft({ ...draft, inStock: event.target.checked })} className="h-5 w-5 accent-pink-600" />In stock only</label>
                  <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={draft.onSale} onChange={event => setDraft({ ...draft, onSale: event.target.checked })} className="h-5 w-5 accent-pink-600" />On sale / Deals only</label>
                  <fieldset><legend className="mb-2 text-sm font-semibold">Price</legend>
                    {[{ value: '', label: 'All prices' }, ...CATALOG_PRICES].map(price => <label key={price.value} className="flex min-h-11 items-center gap-3 text-sm"><input type="radio" name="catalog-price" value={price.value} checked={draft.price === price.value} onChange={() => setDraft({ ...draft, price: price.value })} className="h-5 w-5 accent-pink-600" />{price.label}</label>)}
                  </fieldset>
                  <fieldset><legend className="mb-2 text-sm font-semibold">Brands</legend>
                    <input aria-label="Find a brand in filters" type="search" placeholder="Find a brand" value={brandSearch} onChange={event => setBrandSearch(event.target.value)} className="mb-2 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-base" />
                    {(result?.facets.brands || []).filter(brand => brand.toLowerCase().includes(brandSearch.toLowerCase())).map(brand => <label key={brand} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={draft.brands.includes(brand)} onChange={() => updateFilter('brands', brand)} className="h-5 w-5 shrink-0 accent-pink-600" />{brand}</label>)}
                  </fieldset>
                  <fieldset><legend className="mb-2 text-sm font-semibold">Categories</legend>
                    {browseCategoryFacets(result?.facets.categories || []).map(category => <label key={category.id} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={draft.categories.includes(category.slug)} onChange={() => updateFilter('categories', category.slug)} className="h-5 w-5 shrink-0 accent-pink-600" />{category.name}</label>)}
                  </fieldset>
                  {(result?.facets.ingredients?.length || 0) > 0 && (
                    <fieldset><legend className="mb-2 text-sm font-semibold">Active Ingredients</legend>
                      {(result?.facets.ingredients || []).map(ing => (
                        <label key={ing.slug} className="flex min-h-11 items-center justify-between gap-3 text-sm">
                          <span className="flex items-center gap-3">
                            <input type="checkbox" checked={draft.ingredients.includes(ing.slug)} onChange={() => updateFilter('ingredients', ing.slug)} className="h-5 w-5 shrink-0 accent-pink-600" />
                            {ing.label}
                          </span>
                          <span className="text-xs text-slate-400 tabular-nums">{ing.count}</span>
                        </label>
                      ))}
                    </fieldset>
                  )}
                </div>
                <div className="flex gap-3 border-t border-slate-100 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"><button className="min-h-11 rounded-xl border border-slate-200 px-5 text-sm font-semibold" onClick={() => setDraft(clearFilters(draft))}>Reset</button><button className="min-h-11 flex-1 rounded-xl bg-[#fc2779] px-4 text-sm font-semibold text-white" onClick={() => { navigate(draft); setFilterOpen(false); discoveryEvent('filter', { query: draft.q, count: draft.categories.length + draft.brands.length + draft.ingredients.length + Number(!!draft.price) + Number(draft.inStock) + Number(draft.onSale) }) }}>Show results</button></div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      </div>
      {!isShop && !collection && !idle && (
        <div data-quick-filters className="mt-2 flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            aria-pressed={state.inStock}
            onClick={() => navigate({ ...state, inStock: !state.inStock })}
            className={`min-h-8 shrink-0 rounded-full border px-3 text-[11px] font-semibold transition-colors ${state.inStock ? 'border-[#fc2779] bg-[#fc2779]/10 text-[#fc2779]' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}
          >
            In Stock
          </button>
          <button
            type="button"
            aria-pressed={state.onSale}
            onClick={() => navigate({ ...state, onSale: !state.onSale })}
            className={`min-h-8 shrink-0 rounded-full border px-3 text-[11px] font-semibold transition-colors ${state.onSale ? 'border-[#fc2779] bg-[#fc2779]/10 text-[#fc2779]' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}
          >
            On Sale
          </button>
          <button
            type="button"
            aria-pressed={state.price === 'under-500'}
            onClick={() => navigate({ ...state, price: state.price === 'under-500' ? '' : 'under-500' })}
            className={`min-h-8 shrink-0 rounded-full border px-3 text-[11px] font-semibold transition-colors ${state.price === 'under-500' ? 'border-[#fc2779] bg-[#fc2779]/10 text-[#fc2779]' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}
          >
            Under ₹500
          </button>
          {(scope.category === 'skincare' || search) && (result?.facets.ingredients || []).slice(0, 6).map((ing) => {
            const active = state.ingredients.includes(ing.slug)
            return (
              <button
                key={ing.slug}
                type="button"
                aria-pressed={active}
                onClick={() => navigate({ ...state, ingredients: active ? state.ingredients.filter((s) => s !== ing.slug) : [...state.ingredients, ing.slug] })}
                className={`min-h-8 shrink-0 rounded-full border px-3 text-[11px] font-semibold transition-colors ${active ? 'border-[#fc2779] bg-[#fc2779] text-white' : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-400'}`}
              >
                {ing.label}
              </button>
            )
          })}
          {(result?.facets.brands || []).slice(0, 4).map((brand) => {
            const active = state.brands.includes(brand)
            return (
              <button
                key={brand}
                type="button"
                aria-pressed={active}
                onClick={() => navigate({ ...state, brands: active ? state.brands.filter((b) => b !== brand) : [...state.brands, brand] })}
                className={`min-h-8 shrink-0 rounded-full border px-3 text-[11px] font-semibold transition-colors ${active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'}`}
              >
                {brand}
              </button>
            )
          })}
        </div>
      )}
    </div>
    {count > 0 && <div className="flex flex-wrap gap-2 px-4 py-2" aria-label="Applied filters">
      {state.ingredients.map(slug => <button key={slug} className="min-h-9 rounded-full border border-[#fc2779]/30 bg-[#fc2779]/10 px-3 text-[11px] font-medium text-[#fc2779]" aria-label={'Remove ingredient ' + slug} onClick={() => navigate({ ...state, ingredients: state.ingredients.filter(i => i !== slug) })}>{ACTIVE_INGREDIENTS.find(a => a.slug === slug)?.label || slug} ×</button>)}
      {state.brands.map(brand => <button key={brand} className="min-h-9 rounded-full border border-[#fc2779]/30 bg-[#fc2779]/10 px-3 text-[11px] font-medium text-[#fc2779]" aria-label={'Remove brand ' + brand} onClick={() => navigate({ ...state, brands: state.brands.filter(b => b !== brand) })}>{brand} ×</button>)}
      {state.categories.map(slug => <button key={slug} className="min-h-9 rounded-full border border-[#fc2779]/30 bg-[#fc2779]/10 px-3 text-[11px] font-medium text-[#fc2779]" aria-label={'Remove category ' + slug} onClick={() => navigate({ ...state, categories: state.categories.filter(c => c !== slug) })}>{result?.facets.categories.find(c => c.slug === slug)?.name || slug} ×</button>)}
      {state.price && <button className="min-h-9 rounded-full border border-[#fc2779]/30 bg-[#fc2779]/10 px-3 text-[11px] font-medium text-[#fc2779]" aria-label="Remove price filter" onClick={() => navigate({ ...state, price: '' })}>{CATALOG_PRICES.find(p => p.value === state.price)?.label} ×</button>}
      {state.inStock && <button className="min-h-9 rounded-full border border-[#fc2779]/30 bg-[#fc2779]/10 px-3 text-[11px] font-medium text-[#fc2779]" aria-label="Remove stock filter" onClick={() => navigate({ ...state, inStock: false })}>In stock ×</button>}
      {state.onSale && <button className="min-h-9 rounded-full border border-[#fc2779]/30 bg-[#fc2779]/10 px-3 text-[11px] font-medium text-[#fc2779]" aria-label="Remove sale filter" onClick={() => navigate({ ...state, onSale: false })}>On sale ×</button>}
      <button className="min-h-9 px-3 text-sm font-semibold text-slate-600 underline" onClick={() => navigate(clearFilters(state))}>Clear all</button>
    </div>}
    {error ? <div role="alert" className="mx-auto max-w-xl px-4 py-12 text-center"><p className="text-slate-700">{error}</p><button className="mt-4 min-h-11 rounded-xl border border-slate-300 px-5 text-sm font-semibold" onClick={() => { backgroundRefresh.current = false; setReload(n => n + 1) }}>Retry</button></div>
      : idle ? <>
        {text.length === 1 && <p role="status" className="px-4 pt-3 text-sm text-gray-400">Keep typing. Enter at least two characters.</p>}
        <SearchLanding history={history} categories={result?.facets.categories || []} onClear={() => clearDiscoveryHistory('searches')} onSearch={term => { setText(term); rememberSearch(term); navigate({ ...state, q: term }) }} />
      </>       : (loading || pendingText) && !result ? <div role="status" className="flex items-center justify-center gap-2 px-4 py-16 text-slate-600"><Loader2 className="h-5 w-5 animate-spin" />Loading products…</div>
      : result?.total === 0 ? <div className="px-4 py-12"><div className="text-center"><h2 className="text-lg font-semibold">No matches found</h2><p className="mt-2 text-sm text-slate-600">{isAiChatEnabled() ? 'Try a product name, brand or shade, or ask AI Chat for recommendations.' : 'Try a product name, brand or shade, or remove a filter.'}</p><div className="mt-4 flex flex-wrap items-center justify-center gap-2">{count > 0 && <button className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-semibold" onClick={() => navigate(clearFilters(state))}>Clear filters</button>}{search && isAiChatEnabled() && <button type="button" onClick={() => openBeautyAdvisor(text.trim() || undefined)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white hover:bg-[#fc2779] transition-colors"><MessageSquareText className="h-4 w-4" />Ask AI Chat</button>}</div></div>{(result.fallbackProducts?.length || 0) > 0 && <div className="mx-auto mt-10 max-w-6xl"><h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-slate-500">Popular in store right now</h3><div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">{result.fallbackProducts!.map(product => <ProductCard key={product.id} product={product} catalogSales={result.sales} userTier={result.userTier} />)}</div></div>}</div>
      : <div className={search || collection ? "w-full py-0" : isShop ? "pt-6" : presentation === 'editorial' ? "py-4" : "container mx-auto px-4 py-8"} onClickCapture={event => {
        const anchor = (event.target as HTMLElement).closest('a[href^="/products/"]')
        if (!anchor) return
        const product = result?.products.find(p => '/products/' + p.id === anchor.getAttribute('href'))
        rememberBrowseOrigin(search ? 'search results' : title)
        if (state.q) rememberSearch(state.q)
        if (product) { rememberViewedProduct(product); discoveryEvent('product', { query: state.q, product_id: product.id }) }
      }}>
        <div className={`grid grid-cols-2 ${isShop ? 'md:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-8' : 'md:grid-cols-3 lg:grid-cols-4'} ${search || collection ? 'gap-0' : isShop ? '' : presentation === 'editorial' ? 'gap-x-6 gap-y-12' : 'gap-4 md:gap-8'}`}>
          {result && (typeof IntersectionObserver === 'undefined' ? result.products : result.products.slice(0, visibleCount)).map((product, index) => (
            <div key={product.id} className="[content-visibility:auto] [contain-intrinsic-size:1px_340px]">
              <ProductCard product={product} priority={index < 4} catalogSales={result.sales} userTier={result.userTier ?? contextUserTier} />
            </div>
          ))}
        </div>
        {typeof IntersectionObserver !== 'undefined' && (result?.products.length || 0) > visibleCount && (
          <div ref={loadMoreSentinel} className="h-8 w-full" aria-hidden="true" />
        )}
      </div>}
    </div>
    {isShop && <ShopBackToTop sentinelRef={shopSentinel} />}
  </section>
}
