'use server'

import { requireAdmin } from '@/lib/admin'
import { deleteStoreImage, storagePathFromPublicUrl, uploadStoreImage } from '@/lib/storage'

export async function uploadBroadcastBanner(formData: FormData) {
  await requireAdmin()
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false as const, error: 'Please choose an image file' }
  }
  try {
    const url = await uploadStoreImage('broadcasts', file)
    return { ok: true as const, url }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to upload image',
    }
  }
}

export async function removeBroadcastBanner(url: string) {
  await requireAdmin()
  const path = storagePathFromPublicUrl(url || '')
  if (!path || !path.startsWith('broadcasts/')) {
    return { ok: false as const, error: 'Invalid broadcast banner path' }
  }
  try {
    await deleteStoreImage(url)
    return { ok: true as const }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to remove banner',
    }
  }
}
