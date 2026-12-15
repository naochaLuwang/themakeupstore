import type { BeautyProfileData } from "./beauty-profile"

export interface ReviewRow {
  id: string
  rating: number
  is_verified?: boolean | null
  photo_urls?: string[] | null
  variant_title?: string | null
  reviewer_skin_type?: string | null
  reviewer_skin_tone?: string | null
  helpful_count?: number | null
  title?: string | null
  comment: string
  user_name: string
  created_at: string
}

export type ReviewFilterMode = 'all' | 'with_photos' | 'verified' | 'matches_me'

export interface ReviewPhotoItem {
  url: string
  reviewId: string
  userName: string
  rating: number
  variantTitle?: string | null
  comment: string
  reviewerSkinType?: string | null
  reviewerSkinTone?: string | null
}

export interface RatingDistribution {
  total: number
  average: number
  counts: Record<1 | 2 | 3 | 4 | 5, number>
  photoCount: number
  verifiedCount: number
  allPhotos: ReviewPhotoItem[]
}

const SKIN_TYPE_REVIEW_HINTS: Record<string, string[]> = {
  Oily: ['oily', 'oil-free', 'oil control', 'matte', 'shine', 'greasy'],
  Dry: ['dry', 'hydrat', 'moistur', 'dewy', 'flaky', 'parched'],
  Combination: ['combination', 'combo', 't-zone', 'balanc'],
  Sensitive: ['sensitive', 'gentle', 'redness', 'sooth', 'irritat', 'calming'],
  Normal: ['normal', 'everyday', 'balanced'],
}

function skinToneTokens(skinTone: string | null | undefined): string[] {
  if (!skinTone) return []
  return skinTone
    .toLowerCase()
    .split(/[^a-z]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3)
}

export function doesReviewMatchProfile(
  review: ReviewRow,
  profile: BeautyProfileData | null | undefined,
): boolean {
  if (!profile || (!profile.skinType && !profile.skinTone)) return false

  const profileType = profile.skinType?.trim().toLowerCase() || ''
  const profileTone = profile.skinTone?.trim().toLowerCase() || ''
  const revType = review.reviewer_skin_type?.trim().toLowerCase() || ''
  const revTone = review.reviewer_skin_tone?.trim().toLowerCase() || ''

  if (profileType && revType && profileType === revType) return true
  if (profileTone && revTone && profileTone === revTone) return true

  // If the reviewer saved an explicit profile and neither type nor tone matched, respect it.
  if (revType || revTone) return false

  // Fallback affinity matching for older reviews without a snapshot column.
  const haystack = `${review.variant_title || ''} ${review.title || ''} ${review.comment || ''}`.toLowerCase()
  if (profile.skinType) {
    const hints = SKIN_TYPE_REVIEW_HINTS[profile.skinType] || []
    if (hints.some((kw) => haystack.includes(kw))) return true
  }
  const toneParts = skinToneTokens(profile.skinTone)
  if (toneParts.length >= 2 && toneParts.every((part) => haystack.includes(part))) {
    return true
  }

  return false
}

export function computeRatingDistribution(reviews: ReadonlyArray<ReviewRow>): RatingDistribution {
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  let sum = 0
  let photoCount = 0
  let verifiedCount = 0
  const allPhotos: ReviewPhotoItem[] = []

  for (const r of reviews) {
    const star = Math.min(5, Math.max(1, Math.round(Number(r.rating || 0)))) as 1 | 2 | 3 | 4 | 5
    counts[star] += 1
    sum += Number(r.rating || 0)
    if (r.is_verified) verifiedCount += 1
    const photos = Array.isArray(r.photo_urls) ? r.photo_urls.filter(Boolean) : []
    if (photos.length > 0) {
      photoCount += 1
      for (const url of photos) {
        allPhotos.push({
          url,
          reviewId: r.id,
          userName: r.user_name || 'Verified Shopper',
          rating: star,
          variantTitle: r.variant_title || null,
          comment: r.comment || '',
          reviewerSkinType: r.reviewer_skin_type || null,
          reviewerSkinTone: r.reviewer_skin_tone || null,
        })
      }
    }
  }

  const total = reviews.length
  const average = total > 0 ? Math.round((sum / total) * 10) / 10 : 0

  return { total, average, counts, photoCount, verifiedCount, allPhotos }
}

export function filterReviews<T extends ReviewRow>(
  reviews: ReadonlyArray<T>,
  options: { mode?: ReviewFilterMode; star?: number | null; beautyProfile?: BeautyProfileData | null } = {},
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
    if (mode === 'matches_me') {
      return doesReviewMatchProfile(r, options.beautyProfile)
    }
    return true
  })
}
