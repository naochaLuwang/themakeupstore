// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { expect, it, vi } from 'vitest'
import { cleanNotificationImageUrl, recordUserNotifications } from './user-notifications'

it('accepts only https notification image URLs', () => {
  expect(cleanNotificationImageUrl('https://cdn.example.com/banner.jpg')).toBe('https://cdn.example.com/banner.jpg')
  expect(cleanNotificationImageUrl('http://insecure.example.com/a.jpg')).toBeNull()
  expect(cleanNotificationImageUrl('javascript:alert(1)')).toBeNull()
  expect(cleanNotificationImageUrl('  ')).toBeNull()
})

it('deduplicates recipients and inserts inbox rows cleanly', async () => {
  const insert = vi.fn().mockResolvedValue({ error: null })
  const db = { from: vi.fn(() => ({ insert })) } as unknown as SupabaseClient

  await recordUserNotifications(db, ['u1', 'u2', 'u1'], {
    title: 'Flash Deal Live',
    body: 'Save up to 30% today only!',
    type: 'broadcast',
    linkUrl: '/shop',
    imageUrl: 'https://cdn.example.com/flash.jpg',
  })

  expect(insert).toHaveBeenCalledTimes(1)
  expect(insert).toHaveBeenCalledWith([
    expect.objectContaining({ user_id: 'u1', title: 'Flash Deal Live', type: 'broadcast', link_url: '/shop', image_url: 'https://cdn.example.com/flash.jpg' }),
    expect.objectContaining({ user_id: 'u2', title: 'Flash Deal Live', type: 'broadcast', link_url: '/shop', image_url: 'https://cdn.example.com/flash.jpg' }),
  ])
})
