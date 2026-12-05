import type { SupabaseClient } from '@supabase/supabase-js'

export const GUEST_WISHLIST_STORAGE_KEY = 'tms_guest_wishlist'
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

export function toggleGuestWishlist(productId: string): boolean {
  const current = getGuestWishlistIds()
  if (current.includes(productId)) {
    setGuestWishlistIds(current.filter((id) => id !== productId))
    return false
  }
  setGuestWishlistIds([productId, ...current])
  return true
}

export function removeGuestWishlistItem(productId: string): string[] {
  const current = getGuestWishlistIds()
  return setGuestWishlistIds(current.filter((id) => id !== productId))
}

export function clearGuestWishlist(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(GUEST_WISHLIST_STORAGE_KEY)
  } catch { /* ignore */ }
}

export async function syncGuestWishlistToAccount(supabase: SupabaseClient, userId: string): Promise<number> {
  const guestIds = getGuestWishlistIds()
  if (!userId || guestIds.length === 0) return 0

  const { data: existing, error: fetchError } = await supabase
    .from('wishlist')
    .select('product_id')
    .eq('user_id', userId)

  if (fetchError) return 0

  const existingSet = new Set((existing || []).map((row: { product_id: string }) => row.product_id))
  const toInsert = guestIds
    .filter((id) => !existingSet.has(id))
    .map((product_id) => ({ user_id: userId, product_id }))

  if (toInsert.length > 0) {
    const { error: insertError } = await supabase.from('wishlist').insert(toInsert)
    if (insertError) return 0
  }

  clearGuestWishlist()
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('wishlist-updated'))
  }
  return toInsert.length
}
