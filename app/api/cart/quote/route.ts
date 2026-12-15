import { NextResponse } from 'next/server'
import { getTrustedClientIp, rateLimitDistributed, tooManyRequestsResponse } from '@/lib/rate-limit'
import { getOfferQuote, getPromotionPreview } from '@/app/actions/offer-quote'

const quoteLimiter = rateLimitDistributed('cart-quote', { windowMs: 60_000, max: 45 })

// Read-only POST avoids putting baskets in URLs or shared caches. Guests are supported.
export async function POST(request: Request) {
  const limit = await quoteLimiter.check(getTrustedClientIp(request))
  if (!limit.success) {
    return tooManyRequestsResponse(limit.retryAfterSeconds)
  }
  const started = performance.now()
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }
  try {
    const body = await request.json()
    const result = Array.isArray(body) && body.length === 0 ? await getPromotionPreview() : await getOfferQuote(body)
    // Stock rejections are a handled cart state, not a malformed request.
    const status = result.success || ('stock' in result && Array.isArray(result.stock)) ? 200 : 400
    return NextResponse.json(result, { status,
      headers: { ...headers, 'Server-Timing': `offers;dur=${(performance.now() - started).toFixed(1)}` } })
  } catch {
    return NextResponse.json({ success: false, message: 'Could not check offers. Please try again.' }, { status: 400, headers })
  }
}
