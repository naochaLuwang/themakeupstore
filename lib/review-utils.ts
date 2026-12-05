export interface ReviewRow {
  id: string
  rating: number
  is_verified?: boolean | null
  photo_urls?: string[] | null
  variant_title?: string | null
  helpful_count?: number | null
  title?: string | null
  comment: string
  user_name: string
  created_at: string
}

export type ReviewFilterMode = 'all' | 'with_photos' | 'verified'

export interface RatingDistribution {
  total: number
  average: number
  counts: Record<1 | 2 | 3 | 4 | 5, number>
  photoCount: number
  verifiedCount: number
  allPhotos: Array<{ url: string; reviewId: string; userName: string }>
}

export function computeRatingDistribution(reviews: ReadonlyArray<ReviewRow>): RatingDistribution {
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  let sum = 0
  let photoCount = 0
  let verifiedCount = 0
  const allPhotos: Array<{ url: string; reviewId: string; userName: string }> = []

  for (const r of reviews) {
    const star = Math.min(5, Math.max(1, Math.round(Number(r.rating || 0)))) as 1 | 2 | 3 | 4 | 5
    counts[star] += 1
    sum += Number(r.rating || 0)
    if (r.is_verified) verifiedCount += 1
    const photos = Array.isArray(r.photo_urls) ? r.photo_urls.filter(Boolean) : []
    if (photos.length > 0) {
      photoCount += 1
      for (const url of photos) {
        allPhotos.push({ url, reviewId: r.id, userName: r.user_name || 'Verified Shopper' })
      }
    }
  }

  const total = reviews.length
  const average = total > 0 ? Math.round((sum / total) * 10) / 10 : 0

  return { total, average, counts, photoCount, verifiedCount, allPhotos }
}

export function filterReviews<T extends ReviewRow>(
  reviews: ReadonlyArray<T>,
  options: { mode?: ReviewFilterMode; star?: number | null } = {},
): T[] {
  const mode = options.mode || 'all'
  const star = options.star ?? null

  return reviews.filter((r) => {
    if (star !== null && Math.round(Number(r.rating || 0)) !== star) return false
    if (mode === 'with_photos') {
      return Array.isArray(r.photo_urls) && r.photo_urls.some(Boolean)
    }
    if (mode === 'verified') {
      return Boolean(r.is_verified)
    }
    return true
  })
}
