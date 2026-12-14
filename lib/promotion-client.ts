'use client'

import { useCart } from '@/components/store/use-cart'
import { paidCartKey } from '@/lib/cart-key'
import { FLASH_CHANGE_EVENT, FLASH_CHANGE_KEY } from '@/lib/flash-sale-client'
import { flashSaleBoundaries } from '@/lib/flash-sale-helper'
import { createClient } from '@/utils/supabase/client'
import type { merchandiseQuote } from '@/lib/cart-quote'
import type { PromotionSnapshot } from '@/lib/promotion-preview'
import type { CartStockUpdate } from '@/lib/cart-stock'

type QuoteResponse = { success: true; quote?: Awaited<ReturnType<typeof merchandiseQuote>>; previewCatalog?: PromotionSnapshot }
  | { success: false; message: string; stock?: CartStockUpdate[] }

const EMPTY_CART_PREVIEW_TTL_MS = 5 * 60_000

let consumers = 0
let dispose: (() => void) | undefined
let refreshCurrent: (() => void) | undefined
let emptyPreviewFreshUntil = 0

function isTabVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden'
}

function emptyCartRefreshAt(catalog: PromotionSnapshot, now = Date.now()): number {
  const boundaries = [
    ...(catalog.flashSales ? flashSaleBoundaries(catalog.flashSales, catalog.userTier) : []),
    ...[...(catalog.bxgyRules || []), ...(catalog.giftRules || [])]
      .flatMap((r) => [r.starts_at, r.expires_at])
      .map((d) => (d ? Date.parse(d) : NaN)),
    catalog.expiresAt - now < 29_000 ? catalog.expiresAt : NaN,
  ].filter((t) => Number.isFinite(t) && t > now)

  return Math.min(now + EMPTY_CART_PREVIEW_TTL_MS, ...boundaries)
}

export function refreshPromotions() {
  emptyPreviewFreshUntil = 0
  refreshCurrent?.()
}

// One lifecycle for the entire store, shared by badges, cart and checkout.
export function startPromotionSync() {
  consumers++
  if (!dispose) dispose = mountSync()
  return () => {
    consumers--
    if (!consumers) { dispose?.(); dispose = undefined; refreshCurrent = undefined }
  }
}

function mountSync() {
  let alive = true
  let revision = 0
  let owner: string | null | undefined
  let controller: AbortController | undefined
  let inFlightKey: string | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let debounce: ReturnType<typeof setTimeout> | undefined
  let requestTimeout: ReturnType<typeof setTimeout> | undefined
  let hydrationUnsub: (() => void) | undefined
  let lastKey = paidCartKey(useCart.getState().items)
  const currentPreview = () => ['ready', 'preview'].includes(useCart.getState().offerStatus)

  const currentFreshUntil = () => {
    const store = useCart.getState()
    const hasPaidItems = store.items.some((i) => !i.is_gift && !i.is_bxgy_free)
    if (hasPaidItems) {
      return Math.min(store.offerVerifiedUntil, store.offerCatalog?.expiresAt || 0)
    }
    if (!store.offerCatalog) return 0
    return Math.max(emptyPreviewFreshUntil, store.offerCatalog.expiresAt || 0)
  }

  const scheduleRefresh = (expiresAt: number) => {
    clearTimeout(timer)
    const now = Date.now()
    const target = Math.max(now + 500, expiresAt)
    timer = setTimeout(() => {
      if (!alive) return
      const store = useCart.getState()
      const freshUntil = currentFreshUntil()
      if (freshUntil > Date.now()) {
        scheduleRefresh(freshUntil)
        return
      }
      if (!isTabVisible()) return
      if (store.offerCatalog) store.setOfferCatalog(store.offerCatalog)
      void verify()
    }, Math.max(500, Math.min(EMPTY_CART_PREVIEW_TTL_MS, target - now)))
  }

  const verify = async () => {
    clearTimeout(debounce)
    const store = useCart.getState()
    const paid = store.items.filter(i => !i.is_gift && !i.is_bxgy_free)
    const key = paidCartKey(paid)
    const quoteRevision = store.offerQuoteRevision
    const id = ++revision
    controller?.abort()
    clearTimeout(requestTimeout)
    controller = new AbortController()
    inFlightKey = key
    const activeController = controller
    if (paid.length && !currentPreview()) store.setOfferState('loading')
    const timeout = setTimeout(() => activeController.abort(), 10_000)
    requestTimeout = timeout
    try {
      const response = await fetch('/api/cart/quote', { method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, signal: activeController.signal,
        body: JSON.stringify(paid.map(i => ({ variantId: i.variantId, quantity: i.quantity }))),
      })
      const result: QuoteResponse = await response.json()
      if (!alive || id !== revision || paidCartKey(useCart.getState().items) !== key) return
      // A checkout quote may have completed while this older background request was in flight.
      if (useCart.getState().offerQuoteRevision !== quoteRevision) {
        scheduleRefresh(useCart.getState().offerVerifiedUntil || Date.now() + 30_000)
        return
      }
      if (!result.success) {
        if (result.stock) {
          useCart.getState().applyCartStock(result.stock, result.message)
          scheduleRefresh(Date.now() + 15_000)
          return
        }
        throw new Error(result.message)
      }
      const catalog = result.quote?.previewCatalog || result.previewCatalog
      if (catalog && owner !== undefined && catalog.ownerId !== owner) throw new Error('Your account changed. Please refresh your offers.')
      if (catalog) owner = catalog.ownerId
      if (result.quote) {
        emptyPreviewFreshUntil = 0
        useCart.getState().applyOfferQuote(result.quote)
        scheduleRefresh(result.quote.expiresAt || catalog?.expiresAt || Date.now() + 30_000)
      } else if (catalog) {
        const nextRefreshAt = emptyCartRefreshAt(catalog)
        emptyPreviewFreshUntil = nextRefreshAt
        useCart.getState().setOfferCatalog(catalog)
        scheduleRefresh(nextRefreshAt)
      } else {
        scheduleRefresh(Date.now() + 30_000)
      }
    } catch (error) {
      if (!alive || id !== revision) return
      if (useCart.getState().offerQuoteRevision !== quoteRevision) {
        scheduleRefresh(useCart.getState().offerVerifiedUntil || Date.now() + 30_000)
        return
      }
      const message = error instanceof Error && error.name !== 'AbortError' ? error.message : 'Offer verification timed out. Please try again.'
      useCart.getState().setOfferState(currentPreview() ? useCart.getState().offerStatus : 'error', message)
      clearTimeout(timer)
    } finally {
      clearTimeout(timeout)
      if (id === revision) inFlightKey = null
    }
  }

  const schedule = (delay = 0) => {
    clearTimeout(debounce)
    // Cancel stale work immediately; only the background request is coalesced.
    revision++
    controller?.abort()
    inFlightKey = null
    debounce = setTimeout(() => { void verify() }, delay)
  }

  const onFocusOrVisible = () => {
    if (!isTabVisible()) return
    const currentKey = paidCartKey(useCart.getState().items)
    if (inFlightKey === currentKey) return
    if (currentFreshUntil() <= Date.now()) schedule()
  }

  const unsubscribe = useCart.subscribe(state => {
    const key = paidCartKey(state.items)
    if (key === lastKey) return
    lastKey = key
    if (state.offerStatus === 'ready' && state.offerInputKey === key && state.offerVerifiedUntil > Date.now()) return
    schedule(120)
  })

  const { data: { subscription } } = createClient().auth.onAuthStateChange((_event: string, session: { user: { id: string } } | null) => {
    const nextOwner = session?.user.id || null
    const previousOwner = owner ?? useCart.getState().offerCatalog?.ownerId
    owner = nextOwner
    if (previousOwner !== undefined && previousOwner !== nextOwner) {
      emptyPreviewFreshUntil = 0
      useCart.getState().setOfferCatalog(null)
      useCart.setState({ appliedPromo: null })
      schedule()
    }
  })

  const onFlashChange = () => {
    emptyPreviewFreshUntil = 0
    schedule()
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === FLASH_CHANGE_KEY) {
      emptyPreviewFreshUntil = 0
      schedule()
    }
  }
  window.addEventListener('focus', onFocusOrVisible)
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onFocusOrVisible)
  window.addEventListener(FLASH_CHANGE_EVENT, onFlashChange)
  window.addEventListener('storage', onStorage)
  refreshCurrent = () => schedule()

  const bootstrap = () => {
    if (!alive) return
    const initial = useCart.getState()
    const paid = initial.items.filter(i => !i.is_gift && !i.is_bxgy_free)
    lastKey = paidCartKey(paid)

    if (
      paid.length > 0 &&
      initial.offerCatalog &&
      initial.offerCatalog.expiresAt > Date.now() &&
      initial.offerStatus === 'ready' &&
      initial.offerVerifiedUntil > Date.now() &&
      initial.offerInputKey === lastKey
    ) {
      scheduleRefresh(Math.min(initial.offerVerifiedUntil, initial.offerCatalog.expiresAt))
      return
    }

    if (paid.length === 0 && initial.offerCatalog) {
      const freshUntil = Math.max(emptyPreviewFreshUntil, initial.offerCatalog.expiresAt || 0)
      if (freshUntil > Date.now()) {
        scheduleRefresh(freshUntil)
        return
      }
    }

    void verify()
  }

  if (useCart.persist && typeof useCart.persist.hasHydrated === 'function' && !useCart.persist.hasHydrated()) {
    hydrationUnsub = useCart.persist.onFinishHydration(() => {
      hydrationUnsub?.()
      hydrationUnsub = undefined
      bootstrap()
    })
  } else {
    bootstrap()
  }

  return () => {
    alive = false
    revision++
    controller?.abort()
    inFlightKey = null
    clearTimeout(timer)
    clearTimeout(debounce)
    clearTimeout(requestTimeout)
    hydrationUnsub?.()
    unsubscribe()
    subscription.unsubscribe()
    window.removeEventListener('focus', onFocusOrVisible)
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onFocusOrVisible)
    window.removeEventListener(FLASH_CHANGE_EVENT, onFlashChange)
    window.removeEventListener('storage', onStorage)
  }
}
