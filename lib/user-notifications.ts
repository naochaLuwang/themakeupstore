import type { SupabaseClient } from '@supabase/supabase-js'

export type NotificationType = 'order' | 'promo' | 'reward' | 'broadcast' | 'general'

export interface UserNotificationInput {
  title: string
  body: string
  type?: NotificationType
  linkUrl?: string | null
  imageUrl?: string | null
}

export function cleanNotificationImageUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 2048) return null
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' ? parsed.toString() : null
  } catch {
    return null
  }
}

export async function recordUserNotifications(
  db: SupabaseClient,
  userIds: string[],
  input: UserNotificationInput,
): Promise<void> {
  const uniqueUsers = [...new Set(userIds.filter((id): id is string => typeof id === 'string' && id.length > 0))]
  if (uniqueUsers.length === 0) return

  const safeImage = cleanNotificationImageUrl(input.imageUrl)
  const rows = uniqueUsers.map((user_id) => ({
    user_id,
    title: input.title.slice(0, 140),
    body: input.body.slice(0, 600),
    type: input.type || 'general',
    link_url: input.linkUrl || null,
    image_url: safeImage,
  }))

  const CHUNK_SIZE = 200
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    try {
      const table = db.from('user_notifications') as unknown as {
        insert?: (batch: typeof rows) => Promise<{ error?: { message: string } | null }>
      }
      if (typeof table?.insert !== 'function') return
      const { error } = await table.insert(rows.slice(i, i + CHUNK_SIZE))
      if (error) {
        console.warn('[User notifications] Failed to record notifications:', error.message)
      }
    } catch (err) {
      console.warn('[User notifications] Failed to record notifications:', err instanceof Error ? err.message : 'Unknown error')
    }
  }
}
