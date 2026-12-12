'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { requireAdmin } from '@/lib/admin'
import { safePushUrl } from '@/lib/push-url'
import { sendFcmMulticast } from '@/lib/fcm-send'
import { cleanNotificationImageUrl, recordUserNotifications } from '@/lib/user-notifications'

export async function markNotificationsRead(notificationIds?: string[]) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false as const, error: 'Unauthorized' }

  let query = supabase
    .from('user_notifications')
    .update({ is_read: true })
    .eq('user_id', user.id)
    .eq('is_read', false)

  if (Array.isArray(notificationIds) && notificationIds.length > 0) {
    query = query.in('id', notificationIds.slice(0, 100))
  }

  const { error } = await query
  if (error) {
    return { ok: false as const, error: 'Could not update notifications' }
  }

  revalidatePath('/profile/notifications')
  revalidatePath('/profile')
  return { ok: true as const }
}

export async function dismissNotification(notificationId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false as const, error: 'Unauthorized' }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(notificationId || '')) {
    return { ok: false as const, error: 'Invalid notification' }
  }

  const db = await createAdminClient()
  const { error } = await db
    .from('user_notifications')
    .delete()
    .eq('id', notificationId)
    .eq('user_id', user.id)
  if (error) {
    return { ok: false as const, error: 'Could not dismiss notification' }
  }

  revalidatePath('/profile/notifications')
  revalidatePath('/profile')
  return { ok: true as const }
}

export async function sendAdminCustomerNotification(input: {
  userId: string
  title: string
  body: string
  url?: string
  imageUrl?: string
}) {
  await requireAdmin()
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.userId || '')) {
    return { ok: false as const, error: 'Invalid customer ID' }
  }
  const title = (input.title || '').trim().slice(0, 120)
  const body = (input.body || '').trim().slice(0, 600)
  if (!title || !body) {
    return { ok: false as const, error: 'Title and message are required' }
  }
  const rawUrl = (input.url || '').trim().slice(0, 2048)
  const safeUrl = rawUrl ? safePushUrl(rawUrl) : '/profile/notifications'
  if (rawUrl && !safeUrl) {
    return { ok: false as const, error: 'Invalid notification link' }
  }
  const rawImage = (input.imageUrl || '').trim().slice(0, 2048)
  const imageUrl = cleanNotificationImageUrl(rawImage)
  if (rawImage && !imageUrl) {
    return { ok: false as const, error: 'Banner image URL must be a valid https:// URL' }
  }

  const db = await createAdminClient()
  await recordUserNotifications(db, [input.userId], {
    title,
    body,
    type: 'general',
    linkUrl: safeUrl || '/profile/notifications',
    imageUrl,
  })

  const { data: subs } = await db
    .from('push_subscriptions')
    .select('fcm_token')
    .eq('user_id', input.userId)
    .not('fcm_token', 'is', null)

  const tokens = (subs || []).map((s: { fcm_token: string | null }) => s.fcm_token).filter(Boolean) as string[]
  let pushSent = 0
  if (tokens.length > 0) {
    const pushRes = await sendFcmMulticast(tokens, title, body, safeUrl || '/', imageUrl || undefined)
    pushSent = pushRes.sentCount
    if (pushRes.invalidTokens.length > 0) {
      await db.from('push_subscriptions').delete().in('fcm_token', pushRes.invalidTokens)
    }
  }

  return { ok: true as const, pushSent, deviceCount: tokens.length }
}
