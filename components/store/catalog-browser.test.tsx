import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CatalogBrowser } from './catalog-browser'
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), openBeautyAdvisor: vi.fn(), aiChatEnabled: false }))
vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react')
  const subscribe = (callback: () => void) => { window.addEventListener('test:navigation', callback); return () => window.removeEventListener('test:navigation', callback) }
  return { usePathname: () => location.pathname, useSearchParams: () => {
    const value = useSyncExternalStore(subscribe, () => location.search, () => '')
    return useMemo(() => new URLSearchParams(value), [value])
  } }
})
vi.mock('./product-card', () => ({ ProductCard: ({ product }: { product: { id: string; name: string } }) => <a href={'/products/' + product.id}>{product.name}</a> }))
vi.mock('./beauty-advisor-widget', () => ({ openBeautyAdvisor: mocks.openBeautyAdvisor, isAiChatEnabled: () => mocks.aiChatEnabled }))
const product = { id: '10000000-0000-4000-8000-000000000001', name: 'Lipstick' }
const data = (url = '/api/products/search', name = 'Lipstick') => {
  void url
  return { products: Array.from({ length: 50 }, (_, index) => ({ ...product, id: product.id + index, name })), total: 50, sales: [], validUntil: Date.now() + 60000,
    facets: { brands: ['Rare Beauty'], categories: [{ id: 'lips', name: 'Lips', slug: 'lips', is_active: true, parent_id: null }] }, suggestions: [] }
}
let host: HTMLDivElement, root: Root, clock = 0
beforeEach(() => {
  vi.clearAllMocks(); mocks.aiChatEnabled = false; vi.useFakeTimers(); vi.setSystemTime(1800000000000 + clock++ * 600000)
  localStorage.clear(); sessionStorage.clear(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', mocks.fetch); Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true, writable: true })
  window.history.replaceState(null, '', '/search?q=lipstick')
  const push = window.history.pushState.bind(window.history), replace = window.history.replaceState.bind(window.history)
  vi.spyOn(window.history, 'pushState').mockImplementation((...args) => { push(...args); window.dispatchEvent(new Event('test:navigation')) })
  vi.spyOn(window.history, 'replaceState').mockImplementation((...args) => { replace(...args); window.dispatchEvent(new Event('test:navigation')) })
  mocks.fetch.mockImplementation(async (url: string) => ({ ok: true, json: async () => data(url) }))
  host = document.createElement('div'); host.id = 'app-scroller'; document.body.append(host); root = createRoot(host)
})
afterEach(async () => { if (root) await act(async () => root.unmount()); host?.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); Reflect.deleteProperty(Element.prototype, 'scrollIntoView'); window.history.replaceState(null, '', '/') })
async function render() { await act(async () => root.render(<CatalogBrowser search title="Search products" />)) }
function button(text: string, scope: ParentNode = document.body) {
  const node = [...scope.querySelectorAll('button')].find(b => b.textContent === text || b.getAttribute('aria-label') === text)
  if (!node) throw new Error('Missing button: ' + text)
  return node
}
async function click(text: string, scope?: ParentNode) { await act(async () => button(text, scope).click()) }
async function type(value: string) {
  const input = host.querySelector<HTMLInputElement>('#catalog-search')!
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
}
it('hydrates URL query, filters and sort and displays all results without pagination', async () => {
  window.history.replaceState(null, '', '/search?q=lipstick&brand=Rare+Beauty&sort=price_asc&page=2')
  await render()
  expect(host.querySelector('#catalog-search')).toHaveValue('lipstick')
  expect(host.querySelector('#catalog-sort')).toHaveValue('price_asc')
  expect(host).toHaveTextContent('50 results')
  expect(host.querySelectorAll('a[href^="/products/"]')).toHaveLength(50)
  expect(host.querySelector('nav[aria-label="Product pages"]')).toBeNull()
  expect(host).not.toHaveTextContent('Previous'); expect(host).not.toHaveTextContent('Next')
  const request = new URL(mocks.fetch.mock.calls[0][0], 'http://localhost')
  expect(request.searchParams.has('page')).toBe(false); expect(request.searchParams.get('brand')).toBe('Rare Beauty')
})
it('keeps filter drafts private until Show results and discards them when dismissed', async () => {
  await render(); await click('Filters')
  let dialog = document.querySelector('[role="dialog"]')!
  const input = dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!
  await act(async () => input.click())
  await click('Close filters', dialog)
  expect(location.search).not.toContain('stock=')
  await click('Filters'); dialog = document.querySelector('[role="dialog"]')!
  expect(dialog.querySelector('input[type="checkbox"]')).not.toBeChecked()
  await act(async () => dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click())
  await click('Show results', dialog)
  expect(location.search).toContain('stock=in'); expect(host).toHaveTextContent('In stock ×')
})
it('shows a retryable error, preserves the query and recovers without a fake zero state', async () => {
  mocks.fetch.mockResolvedValueOnce({ ok: false })
  await render(); expect(host).toHaveTextContent('Products could not be loaded')
  expect(host).not.toHaveTextContent('No matches found')
  expect(host.querySelector('#catalog-search')).toHaveValue('lipstick')
  await click('Retry'); expect(host).toHaveTextContent('50 results')
})
it('rejects an older response after a new query and records searches only on commitment', async () => {
  const pending: ((value: unknown) => void)[] = []
  mocks.fetch.mockImplementation(() => new Promise(resolve => pending.push(resolve)))
  await render(); const firstSignal = mocks.fetch.mock.calls[0][1].signal
  await type('foundation'); await act(async () => vi.advanceTimersByTimeAsync(350))
  expect(firstSignal.aborted).toBe(true)
  await act(async () => pending[1]({ ok: true, json: async () => data(undefined, 'Foundation') }))
  await act(async () => pending[0]({ ok: true, json: async () => data(undefined, 'Old lipstick') }))
  expect(host).toHaveTextContent('Foundation'); expect(host).not.toHaveTextContent('Old lipstick')
  expect(localStorage.getItem('tms:searches:v1')).toBeNull()
})
it('refreshes in the background without replacing visible results with the loader', async () => {
  await render(); expect(mocks.fetch).toHaveBeenCalledTimes(1)
  let release!: (value: unknown) => void
  mocks.fetch.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  await act(async () => vi.advanceTimersByTimeAsync(61_000))
  expect(mocks.fetch).toHaveBeenCalledTimes(2)
  expect(host).not.toHaveTextContent('Loading products')
  expect(host.querySelectorAll('a[href^="/products/"]')).toHaveLength(50)
  await act(async () => release({ ok: true, json: async () => data() }))
})
it('renders legacy search/product history safely on an empty search page', async () => {
  window.history.replaceState(null, '', '/search')
  localStorage.setItem('recent_searches', JSON.stringify(['lipstick', { ...product, thumbnail_url: null }, {}]))
  await render()
  expect(host).toHaveTextContent('Recent searches'); expect(host).toHaveTextContent('Recently viewed')
  expect(host.querySelector('a[href="/products/undefined"]')).toBeNull()
})
it('renders clean editorial Shop header, category rail, fixed bottom filter/sort bar, and observer back-to-top', async () => {
  let ioCallback: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) { ioCallback = cb }
    observe() {}
    disconnect() {}
  })
  window.history.replaceState(null, '', '/shop')
  await act(async () => root.render(<CatalogBrowser presentation="shop" title="Shop all products" />))

  expect(host.querySelector('h1')).toHaveTextContent('Shop all products')
  const bottomControls = host.querySelector('[data-bottom-controls="shop"]')!
  expect(bottomControls).not.toBeNull()
  expect(bottomControls.querySelector('#catalog-sort')).not.toBeNull()
  expect(bottomControls.textContent).toContain('Filters')
  expect(host.querySelector('nav[aria-label="Shop categories"]')).toHaveTextContent('All')
  expect(host).toHaveTextContent('Rare Beauty')

  const lipsBtn = host.querySelector('nav[aria-label="Shop categories"] button[aria-pressed="false"]') as HTMLButtonElement
  await act(async () => lipsBtn.click())
  expect(location.search).toContain('category=lips')
  expect(host).toHaveTextContent('Lips ×')

  const scrollToSpy = vi.fn()
  Object.defineProperty(host, 'scrollTo', { value: scrollToSpy, configurable: true, writable: true })
  await act(async () => { ioCallback?.([{ isIntersecting: false }]) })

  const topBtn = host.querySelector('button[aria-label="Back to top"]') as HTMLButtonElement
  expect(topBtn).not.toBeNull()
  await act(async () => topBtn.click())
  expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
})
it('hides AI Chat from search by default and opens it when feature flag is enabled', async () => {
  window.history.replaceState(null, '', '/search')
  await render()
  expect(host.querySelector('button[aria-label="Ask AI Chat"]')).toBeNull()

  mocks.aiChatEnabled = true
  await render()
  const barAiBtn = host.querySelector('button[aria-label="Ask AI Chat"]') as HTMLButtonElement
  expect(barAiBtn).not.toBeNull()
  expect(barAiBtn.textContent).toContain('AI Chat')
  await act(async () => barAiBtn.click())
  expect(mocks.openBeautyAdvisor).toHaveBeenCalledWith(undefined)

  mocks.fetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ products: [], total: 0, sales: [], validUntil: Date.now() + 60000, facets: { brands: [], categories: [] }, suggestions: [], fallbackProducts: [] }),
  })
  await type('retinoid serum')
  await act(async () => vi.advanceTimersByTimeAsync(350))
  const emptyAiBtn = [...host.querySelectorAll('button')].find(b => b.textContent === 'Ask AI Chat')
  expect(emptyAiBtn).not.toBeUndefined()
  await act(async () => (emptyAiBtn as HTMLButtonElement).click())
  expect(mocks.openBeautyAdvisor).toHaveBeenLastCalledWith('retinoid serum')
})
it('preserves scroll position during background refreshes on collection pages like /exclusive/[slug]', async () => {
  window.history.replaceState(null, '', '/exclusive/cosrx')
  sessionStorage.setItem('tms:scroll:/exclusive/cosrx', '120')
  const seededResult = {
    ...data(),
    validUntil: Date.now() + 60_000,
    userTier: null,
  } as unknown as Parameters<typeof CatalogBrowser>[0]['initialResult']
  await act(async () => root.render(<CatalogBrowser title="COSRX" presentation="collection" scope={{ category: 'cosrx' }} initialResult={seededResult} />))
  await act(async () => { await vi.advanceTimersByTimeAsync(20) })

  host.scrollTop = 940
  await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
  expect(host.scrollTop).toBe(940)
})
it('renders 60 products upfront and progressively appends batches when IntersectionObserver triggers', async () => {
  const callbacks: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = []
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) { callbacks.push(cb) }
    observe() {}
    disconnect() {}
  })
  window.history.replaceState(null, '', '/shop')
  const seeded120 = {
    products: Array.from({ length: 120 }, (_, index) => ({ ...product, id: `${product.id}-${index}`, name: `Item ${index}` })),
    total: 120,
    sales: [],
    validUntil: Date.now() + 60_000,
    facets: { brands: [], categories: [] },
    suggestions: [],
    userTier: null,
  } as unknown as Parameters<typeof CatalogBrowser>[0]['initialResult']
  mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => seeded120 })

  await act(async () => root.render(<CatalogBrowser title="Batched Shop" presentation="collection" scope={{ category: 'progressive-batch-test' }} initialResult={seeded120} />))
  expect(host.querySelectorAll('a[href^="/products/"]')).toHaveLength(60)

  await act(async () => {
    callbacks.forEach((cb) => cb([{ isIntersecting: true }]))
  })
  expect(host.querySelectorAll('a[href^="/products/"]')).toHaveLength(120)
})
it('renders fun-size collection display with fixed bottom filter and sort controls', async () => {
  window.history.replaceState(null, '', '/fun-size')
  const seeded = {
    ...data(),
    userTier: null,
  } as unknown as Parameters<typeof CatalogBrowser>[0]['initialResult']
  mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => seeded })

  await act(async () => root.render(<CatalogBrowser title="Fun Size Minis" presentation="fun-size" scope={{ category: 'fun-size' }} initialResult={seeded} />))

  const sort = host.querySelector('#catalog-sort')!
  expect(sort.closest('.fixed.bottom-0')).toBeTruthy()
  expect(button('Filters').closest('.fixed.bottom-0')).toBeTruthy()
  expect(host.textContent).toContain('In Stock Only')
  expect(host.textContent).toContain('Under ₹500')
})
