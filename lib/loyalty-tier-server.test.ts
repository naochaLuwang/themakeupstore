// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, expect, it, vi } from 'vitest'
import { readUserLoyaltyTier, resolveEffectiveLoyaltyTier } from './loyalty-tier-server'

const mocks = vi.hoisted(() => ({
  cookieValue: undefined as string | undefined,
}))

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) =>
      name === 'admin_loyalty_tier_override' && mocks.cookieValue !== undefined
        ? { value: mocks.cookieValue }
        : undefined,
  })),
}))

type Row = Record<string, unknown>
let tables: Record<string, Row[]>

function db(): SupabaseClient {
  return {
    from(table: string) {
      let rows = tables[table] || []
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => {
          rows = rows.filter((r) => r[k] === v)
          return q
        },
        in: (k: string, v: unknown[]) => {
          rows = rows.filter((r) => v.includes(r[k]))
          return q
        },
        maybeSingle: async () => ({ data: rows[0] || null, error: null }),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
      }
      return q
    },
  } as unknown as SupabaseClient
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.cookieValue = undefined
  tables = {
    profiles: [],
    loyalty_points: [],
    orders: [],
    order_refunds: [],
    order_edit_settlements: [],
  }
})

it('defaults active admin accounts to M Privé (gold) when no override cookie is set', async () => {
  tables.profiles = [{ id: 'admin-1', is_admin: true, user_type: 'admin', deleted_at: null }]
  tables.loyalty_points = [{ user_id: 'admin-1', tier: 'bronze' }]

  expect(await readUserLoyaltyTier(db(), 'admin-1')).toBe('gold')
  expect(await resolveEffectiveLoyaltyTier(db(), 'admin-1', 'bronze')).toEqual({
    tier: 'gold',
    isAdmin: true,
    mode: 'gold',
    isOverridden: true,
  })
})

it('respects explicit admin override cookie values including auto fallback', async () => {
  tables.profiles = [{ id: 'admin-2', is_admin: false, user_type: 'admin', deleted_at: null }]
  tables.loyalty_points = [{ user_id: 'admin-2', tier: 'bronze' }]

  mocks.cookieValue = 'silver'
  expect(await readUserLoyaltyTier(db(), 'admin-2')).toBe('silver')

  mocks.cookieValue = 'bronze'
  expect(await readUserLoyaltyTier(db(), 'admin-2')).toBe('bronze')

  mocks.cookieValue = 'auto'
  expect(await readUserLoyaltyTier(db(), 'admin-2')).toBe('bronze')
  expect(await resolveEffectiveLoyaltyTier(db(), 'admin-2', 'bronze')).toEqual({
    tier: 'bronze',
    isAdmin: true,
    mode: 'auto',
    isOverridden: false,
  })
})

it('never applies override cookies or admin elevation to regular or deleted accounts', async () => {
  tables.profiles = [
    { id: 'cust-1', is_admin: false, user_type: 'customer', deleted_at: null },
    { id: 'admin-del', is_admin: true, user_type: 'admin', deleted_at: '2026-12-01T00:00:00Z' },
  ]
  tables.loyalty_points = [
    { user_id: 'cust-1', tier: 'bronze' },
    { user_id: 'admin-del', tier: 'bronze' },
  ]
  mocks.cookieValue = 'gold'

  expect(await readUserLoyaltyTier(db(), 'cust-1')).toBe('bronze')
  expect(await readUserLoyaltyTier(db(), 'admin-del')).toBe('bronze')
})
