import type { SupabaseClient } from '@supabase/supabase-js'

export const GUEST_WISHLIST_STORAGE_KEY = 'tms_guest_wishlist'
export const GUEST_WISHLIST_VARIANTS_KEY = 'tms_guest_wishlist_variants'
const MAX_GUEST_WISHLIST_ITEMS = 100

function normalizeIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    result.push(trimmed)
    if (result.length >= MAX_GUEST_WISHLIST_ITEMS) break
  }
  return result
}

export function getGuestWishlistVariants(): Record<string, string> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(GUEST_WISHLIST_VARIANTS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const clean: Record<string, string> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof k === 'string' && typeof v === 'string' && k.trim() && v.trim()) {
        clean[k.trim()] = v.trim()
      }
    }
    return clean
  } catch {
    return {}
  }
}

function setGuestWishlistVariants(map: Record<string, string>): void {
  if (typeof window === 'undefined') return
  try {
    if (Object.keys(map).length === 0) {
      window.localStorage.removeItem(GUEST_WISHLIST_VARIANTS_KEY)
    } else {
      window.localStorage.setItem(GUEST_WISHLIST_VARIANTS_KEY, JSON.stringify(map))
    }
  } catch { /* ignore storage errors */ }
}

export function getGuestWishlistIds(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(GUEST_WISHLIST_STORAGE_KEY)
    if (!raw) return []
    return normalizeIds(JSON.parse(raw))
  } catch {
    return []
  }
}

export function setGuestWishlistIds(ids: string[]): string[] {
  const normalized = normalizeIds(ids)
  if (typeof window === 'undefined') return normalized
  try {
    if (normalized.length === 0) {
      window.localStorage.removeItem(GUEST_WISHLIST_STORAGE_KEY)
    } else {
      window.localStorage.setItem(GUEST_WISHLIST_STORAGE_KEY, JSON.stringify(normalized))
    }
  } catch { /* ignore storage quota/availability errors */ }
  return normalized
}

export function isInGuestWishlist(productId: string): boolean {
  if (!productId) return false
  return getGuestWishlistIds().includes(productId)
}

export function toggleGuestWishlist(productId: string, variantId?: string | null): boolean {
  const current = getGuestWishlistIds()
  const variants = getGuestWishlistVariants()

  if (current.includes(productId)) {
    setGuestWishlistIds(current.filter((id) => id !== productId))
    if (variants[productId]) {
      delete variants[productId]
      setGuestWishlistVariants(variants)
    }
    return false
  }

  setGuestWishlistIds([productId, ...current])
  if (variantId) {
    variants[productId] = variantId
    setGuestWishlistVariants(variants)
  }
  return true
}

export function removeGuestWishlistItem(productId: string): string[] {
  const current = getGuestWishlistIds()
  const variants = getGuestWishlistVariants()
  if (variants[productId]) {
    delete variants[productId]
    setGuestWishlistVariants(variants)
  }
  return setGuestWishlistIds(current.filter((id) => id !== productId))
}

export function clearGuestWishlist(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(GUEST_WISHLIST_STORAGE_KEY)
    window.localStorage.removeItem(GUEST_WISHLIST_VARIANTS_KEY)
  } catch { /* ignore */ }
}

export async function syncGuestWishlistToAccount(supabase: SupabaseClient, userId: string): Promise<number> {
  const guestIds = getGuestWishlistIds()
  if (!userId || guestIds.length === 0) return 0

  const variantMap = getGuestWishlistVariants()

  const { data: existing, error: fetchError } = await supabase
    .from('wishlist')
    .select('product_id')
    .eq('user_id', userId)

  if (fetchError) return 0

  const existingSet = new Set((existing || []).map((row: { product_id: string }) => row.product_id))
  const missingIds = guestIds.filter((id) => !existingSet.has(id))

  if (missingIds.length > 0) {
    const withVariants = missingIds.map((product_id) => ({
      user_id: userId,
      product_id,
      ...(variantMap[product_id] ? { variant_id: variantMap[product_id] } : {}),
    }))

    const { error: insertError } = await supabase.from('wishlist').insert(withVariants)
    if (insertError) {
      // Fallback when wishlist.variant_id migration is not yet applied
      const plainRows = missingIds.map((product_id) => ({ user_id: userId, product_id }))
      const { error: fallbackError } = await supabase.from('wishlist').insert(plainRows)
      if (fallbackError) return 0
    }
  }

  clearGuestWishlist()
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('wishlist-updated'))
  }
  return missingIds.length
}
