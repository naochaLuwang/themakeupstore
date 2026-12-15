import { NextResponse } from 'next/server'
import { getTrustedClientIp, rateLimitDistributed, tooManyRequestsResponse } from '@/lib/rate-limit'
import { isIdleSearchState, readCatalogState } from '@/lib/storefront-catalog'

const searchLimiter = rateLimitDistributed('products-search', { windowMs: 60_000, max: 60 })
import { readSearchLandingCatalog, searchStoreCatalog } from '@/lib/storefront-catalog-server'

export async function GET(request: Request) {
  const limit = await searchLimiter.check(getTrustedClientIp(request))
  if (!limit.success) {
    return tooManyRequestsResponse(limit.retryAfterSeconds)
  }

  const params = new URL(request.url).searchParams
  const searchMode = params.get('mode') !== 'browse'
  const state = readCatalogState(params, searchMode)
  try {
    if (isIdleSearchState(state, searchMode)) {
      const result = await readSearchLandingCatalog()
      return NextResponse.json(result, { headers: { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=60' } })
    }
    const rawLimit = Number(params.get('limit'))
    const limit = params.get('suggest') === '1'
      ? 5
      : Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(40, Math.round(rawLimit))
        : undefined
    const result = await searchStoreCatalog(state, {
      category: params.get('scope')?.slice(0, 100), extraCategories: params.getAll('extra').slice(0, 5),
      concern: params.get('concern')?.slice(0, 100),
    }, limit)
    const headers: Record<string, string> = result.userTier
      ? { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }
      : { 'Cache-Control': 'public, max-age=0, must-revalidate' }
    return NextResponse.json(result, { headers })
  } catch {
    return NextResponse.json({ error: 'Products could not be loaded. Please retry.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
