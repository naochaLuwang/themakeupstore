import { describe, it, expect, vi, beforeEach } from 'vitest'
import { validatePromoCode, getPromosForProduct } from './promo'
import { merchandiseQuote } from '@/lib/cart-quote'
import { createClient } from '@/utils/supabase/server'

vi.mock('@/lib/cart-quote',()=>({merchandiseQuote:vi.fn(async()=>({hasAutomaticOffer:false}))}))
vi.mock('@/utils/supabase/admin',()=>({createAdminClient:async()=>({})}))

// Mock the Supabase client
vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(),
}))

// Mock admin helper
vi.mock('@/lib/admin', () => ({
  requireAdmin: vi.fn(),
}))

describe('Promo Actions', () => {
  let mockSupabase: any

  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabase = {
      from: vi.fn(),
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
      },
    }

    const createChain = (data: any = null, error: any = null) => {
      const chain: any = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        single: vi.fn(() => chain),
        maybeSingle:vi.fn(()=>chain),or:vi.fn(()=>chain),lte:vi.fn(()=>chain),in:vi.fn(()=>chain),
        order: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        // This makes the chain 'awaitable'
        then: (resolve: any) => resolve({ data, error }),
      }
      return chain
    }

    mockSupabase.from.mockImplementation(() => createChain())

    ;(createClient as any).mockResolvedValue(mockSupabase)
  })

  // Helper to set mock data for a supabase call
  const setMockData = (data: any, error: any = null) => {
    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockReturnThis(),
      maybeSingle:vi.fn().mockReturnThis(),or:vi.fn().mockReturnThis(),lte:vi.fn().mockReturnThis(),in:vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      then: (resolve: any) => resolve({ data, error }),
    }
    mockSupabase.from.mockReturnValueOnce(chain)
  }


  describe('validatePromoCode', () => {
    it('returns error for invalid promo code', async () => {
      setMockData(null, { message: 'Not found' })

      const result = await validatePromoCode('INVALID', [])
      expect(result.success).toBe(false)
      expect(result.message).toBe('Invalid promo code')
    })

    it('returns error if promo is not active yet', async () => {
      const tomorrow = new Date()
      tomorrow.setDate(tomorrow.getDate() + 1)
      
      setMockData({ starts_at: tomorrow.toISOString(), is_active: true })

      const result = await validatePromoCode('LATE', [])
      expect(result.success).toBe(false)
      expect(result.message).toBe('This promo code is not active yet')
    })

    it('returns error if promo has expired', async () => {
      const yesterday = new Date()
      yesterday.setDate(yesterday.getDate() - 1)

      setMockData({ expires_at: yesterday.toISOString(), is_active: true })

      const result = await validatePromoCode('EXPIRED', [])
      expect(result.success).toBe(false)
      expect(result.message).toBe('This promo code has expired')
    })

    it('returns error if once_per_user is true and user already redeemed', async () => {
      const mockUser = { id: 'user-123' }
      const mockPromo = { id: 'promo-456', code: 'ONCE', once_per_user: true, is_active: true }
      
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: mockUser }, error: null })
      
      // Call 1: Fetch promoData
      setMockData(mockPromo)
      // Call 2: Check for redemption
      setMockData({ id: 'redemption-1',order_id:'order-1' })

      const result = await validatePromoCode('ONCE', [])
      expect(result.success).toBe(false)
      expect(result.message).toBe('This coupon can only be used once per customer')
    })

    it('validates successfully if once_per_user is true but no previous redemption', async () => {
      const mockUser = { id: 'user-123' }
      const mockPromo = { 
        id: 'promo-456', 
        code: 'ONCE', 
        once_per_user: true, 
        is_active: true,
        apply_to: 'all',
        discount_type: 'percentage',
        discount_value: 10
      }
      
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: mockUser }, error: null })
      
      setMockData(mockPromo)
      setMockData(null) // Not redeemed

      const cartItems = [{ productId: 'p1', price: 100, quantity: 1 }]
      const result = await validatePromoCode('ONCE', cartItems)
      
      expect(result.success).toBe(true)
      expect(result.code).toBe('ONCE')
    })

    it('qualifies products in the promo category through a secondary category link', async () => {
      const mockPromo = {
        id: 'promo-skin',
        code: 'SKIN500',
        is_active: true,
        apply_to: 'specific_categories',
        discount_type: 'fixed',
        discount_value: 500,
        min_order_amount: 0,
        promo_code_categories: [{ category_id: 'cat-promo' }],
      }
      setMockData(mockPromo)
      setMockData([{ product_id: 'p1', category_id: 'cat-promo' }])

      const result = await validatePromoCode('SKIN500', [
        { productId: 'p1', variantId: 'v1', categoryId: 'cat-other', price: 999, quantity: 1 },
      ])

      expect(result.success).toBe(true)
      expect('eligibleVariantIds' in result ? result.eligibleVariantIds : []).toEqual(['v1'])
    })

    it('blocks app_signup welcome codes on the website and allows them in the mobile app', async () => {
      const mockPromo = {
        id: 'promo-app',
        code: 'WELCOME7K9P2M',
        is_active: true,
        apply_to: 'all',
        discount_type: 'fixed',
        discount_value: 200,
        min_order_amount: 999,
        assigned_user_id: 'user-123',
        welcome_source: 'app_signup',
      }
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null })

      setMockData(mockPromo)
      const webRes = await validatePromoCode('WELCOME7K9P2M', [{ productId: 'p1', price: 1200, quantity: 1 }], { isNativeApp: false })
      expect(webRes.success).toBe(false)
      expect(webRes.message).toContain('mobile app')

      setMockData(mockPromo)
      const appRes = await validatePromoCode('WELCOME7K9P2M', [{ productId: 'p1', price: 1200, quantity: 1 }], { isNativeApp: true })
      expect(appRes.success).toBe(true)
    })
  })

  describe('getPromosForProduct', () => {
    it('filters out once_per_user promos already used by the user', async () => {
      const promos = [
        { id: 'p1', code: 'PROMO1', once_per_user: true, is_active: true },
        { id: 'p2', code: 'PROMO2', once_per_user: true, is_active: true, max_discount_amount: 250 },
      ]
      
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })
      
      setMockData(promos)
      setMockData([{ promo_id: 'p1' }])

      const result = await getPromosForProduct('prod-1', [])
      
      const p1 = result.find(p => p.id === 'p1')
      const p2 = result.find(p => p.id === 'p2')
      
      expect(p1?.is_eligible).toBe(false)
      expect(p1?.reasons).toContain('Already redeemed by you')
      expect(p2?.max_discount_amount).toBe(250)
    })
  })
})
