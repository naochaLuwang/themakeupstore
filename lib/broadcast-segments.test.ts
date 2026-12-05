// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { expect, it } from 'vitest'
import {
  isBroadcastSegmentId,
  resolveBroadcastSegmentUserIds,
  summarizeBroadcastHistory,
} from './broadcast-segments'

it('validates broadcast segment identifiers', () => {
  expect(isBroadcastSegmentId('vip_tier')).toBe(true)
  expect(isBroadcastSegmentId('active_carts')).toBe(true)
  expect(isBroadcastSegmentId('unclaimed_welcome')).toBe(true)
  expect(isBroadcastSegmentId('recent_buyers')).toBe(true)
  expect(isBroadcastSegmentId('unknown')).toBe(false)
})

it('filters unclaimed non-expired personal welcome voucher holders cleanly', async () => {
  const future = new Date(Date.now() + 86_400_000).toISOString()
  const past = new Date(Date.now() - 86_400_000).toISOString()
  const db = {
    from: () => ({
      select: async () => ({
        data: [
          { user_id: 'u1', promo_codes: { used_count: 0, is_active: true, expires_at: future } },
          { user_id: 'u2', promo_codes: { used_count: 1, is_active: true, expires_at: future } },
          { user_id: 'u3', promo_codes: { used_count: 0, is_active: true, expires_at: past } },
          { user_id: 'u4', promo_codes: { used_count: 0, is_active: false, expires_at: future } },
        ],
      }),
    }),
  } as unknown as SupabaseClient

  expect(await resolveBroadcastSegmentUserIds(db, 'unclaimed_welcome')).toEqual(['u1'])
})

it('groups broadcast notifications into campaign history summaries with read counts', () => {
  const history = summarizeBroadcastHistory([
    { title: 'Flash Sale', body: '30% off!', link_url: '/shop', image_url: null, is_read: true, created_at: '2026-12-05T10:15:10Z' },
    { title: 'Flash Sale', body: '30% off!', link_url: '/shop', image_url: null, is_read: false, created_at: '2026-12-05T10:15:11Z' },
    { title: 'New Stock', body: 'Back now', link_url: '/shop', image_url: 'https://cdn.example.com/a.jpg', is_read: true, created_at: '2026-12-04T09:00:00Z' },
  ])

  expect(history).toEqual([
    expect.objectContaining({ title: 'Flash Sale', recipients: 2, readCount: 1 }),
    expect.objectContaining({ title: 'New Stock', recipients: 1, readCount: 1, imageUrl: 'https://cdn.example.com/a.jpg' }),
  ])
})
