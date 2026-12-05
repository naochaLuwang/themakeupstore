import { beforeEach, expect, it, vi } from 'vitest'
import {
  GUEST_WISHLIST_STORAGE_KEY,
  getGuestWishlistIds,
  isInGuestWishlist,
  removeGuestWishlistItem,
  syncGuestWishlistToAccount,
  toggleGuestWishlist,
} from './guest-wishlist'

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

it('toggles, deduplicates, and removes guest wishlist product IDs in localStorage', () => {
  expect(getGuestWishlistIds()).toEqual([])
  expect(toggleGuestWishlist('p1')).toBe(true)
  expect(toggleGuestWishlist('p2')).toBe(true)
  expect(isInGuestWishlist('p1')).toBe(true)
  expect(getGuestWishlistIds()).toEqual(['p2', 'p1'])

  expect(toggleGuestWishlist('p1')).toBe(false)
  expect(isInGuestWishlist('p1')).toBe(false)
  expect(removeGuestWishlistItem('p2')).toEqual([])
  expect(localStorage.getItem(GUEST_WISHLIST_STORAGE_KEY)).toBeNull()
})

it('syncs guest wishlist items into Supabase on sign-in without duplicating existing favorites', async () => {
  toggleGuestWishlist('p1')
  toggleGuestWishlist('p2')
  const insert = vi.fn().mockResolvedValue({ error: null })
  const supabase = {
    from: vi.fn(() => ({
      select: () => ({ eq: async () => ({ data: [{ product_id: 'p1' }], error: null }) }),
      insert,
    })),
  }
  const dispatchSpy = vi.spyOn(window, 'dispatchEvent')

  const addedCount = await syncGuestWishlistToAccount(supabase as never, 'user-1')
  expect(addedCount).toBe(1)
  expect(insert).toHaveBeenCalledWith([{ user_id: 'user-1', product_id: 'p2' }])
  expect(getGuestWishlistIds()).toEqual([])
  expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'wishlist-updated' }))
})
