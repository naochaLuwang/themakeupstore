// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { GET } from './route'
const mocks = vi.hoisted(() => ({ search: vi.fn(), landing: vi.fn() }))
vi.mock('@/lib/storefront-catalog-server', () => ({ searchStoreCatalog: mocks.search, readSearchLandingCatalog: mocks.landing }))
beforeEach(() => { vi.clearAllMocks(); mocks.search.mockResolvedValue({ products: [], total: 0 }); mocks.landing.mockResolvedValue({ products: [], total: 0, facets: { brands: [], categories: [] }, suggestions: [], sales: [], userTier: null, validUntil: Date.now() + 60000 }) })
it('passes parsed query, filter, scope while ignoring legacy page intent to one catalog implementation', async () => {
  await GET(new Request('https://store.test/api/products/search?q=lipstick&brand=Rare&category=lips&stock=in&page=2&scope=face&suggest=1'))
  expect(mocks.search.mock.calls[0][0]).not.toHaveProperty('page')
  expect(mocks.search).toHaveBeenCalledWith(expect.objectContaining({ q: 'lipstick', brands: ['Rare'], categories: ['lips'], inStock: true, sort: 'relevance' }), expect.objectContaining({ category: 'face' }), 5)
})
it('returns a retryable error instead of claiming a failed catalog has no matches', async () => {
  mocks.search.mockRejectedValue(new Error('Private database error'))
  const response = await GET(new Request('https://store.test/api/products/search?q=test'))
  expect(response.status).toBe(503); expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.json()).toEqual({ error: 'Products could not be loaded. Please retry.' })
})
it('serves lightweight category landing catalog on idle search without loading all products', async () => {
  const response = await GET(new Request('https://store.test/api/products/search?mode=search'))
  expect(response.status).toBe(200)
  expect(mocks.landing).toHaveBeenCalledTimes(1)
  expect(mocks.search).not.toHaveBeenCalled()
})
it('passes bounded limit when requested by lightweight widgets like QuickBagDrawer', async () => {
  await GET(new Request('https://store.test/api/products/search?mode=browse&stock=in&limit=30'))
  expect(mocks.search).toHaveBeenCalledWith(expect.objectContaining({ inStock: true }), expect.any(Object), 30)
})
