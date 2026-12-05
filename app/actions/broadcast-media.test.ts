// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { requireAdmin } from '@/lib/admin'
import { deleteStoreImage, storagePathFromPublicUrl, uploadStoreImage } from '@/lib/storage'
import { removeBroadcastBanner, uploadBroadcastBanner } from './broadcast-media'

vi.mock('@/lib/admin', () => ({ requireAdmin: vi.fn() }))
vi.mock('@/lib/storage', () => ({
  uploadStoreImage: vi.fn(),
  deleteStoreImage: vi.fn(),
  storagePathFromPublicUrl: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireAdmin).mockResolvedValue({ user: { id: 'admin-1' } as never, supabase: {} as never })
})

it('uploads a broadcast banner image under broadcasts/ in Supabase Storage', async () => {
  vi.mocked(uploadStoreImage).mockResolvedValue('https://cdn.example/storage/v1/object/public/store-media/broadcasts/banner.jpg')
  const fd = new FormData()
  fd.set('file', new File(['img'], 'banner.jpg', { type: 'image/jpeg' }))

  const res = await uploadBroadcastBanner(fd)
  expect(uploadStoreImage).toHaveBeenCalledWith('broadcasts', expect.any(File))
  expect(res).toEqual({
    ok: true,
    url: 'https://cdn.example/storage/v1/object/public/store-media/broadcasts/banner.jpg',
  })
})

it('only allows removing uploaded images scoped to broadcasts/', async () => {
  vi.mocked(storagePathFromPublicUrl).mockReturnValueOnce('products/p1/hack.jpg')
  expect(await removeBroadcastBanner('https://cdn.example/storage/v1/object/public/store-media/products/p1/hack.jpg')).toEqual({
    ok: false,
    error: 'Invalid broadcast banner path',
  })
  expect(deleteStoreImage).not.toHaveBeenCalled()

  vi.mocked(storagePathFromPublicUrl).mockReturnValueOnce('broadcasts/123-banner.jpg')
  expect(await removeBroadcastBanner('https://cdn.example/storage/v1/object/public/store-media/broadcasts/123-banner.jpg')).toEqual({
    ok: true,
  })
  expect(deleteStoreImage).toHaveBeenCalledTimes(1)
})
