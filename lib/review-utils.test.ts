import { expect, it } from 'vitest'
import { computeRatingDistribution, filterReviews, type ReviewRow } from './review-utils'

const sample: ReviewRow[] = [
  { id: 'r1', rating: 5, is_verified: true, photo_urls: ['https://cdn.example/1.jpg'], comment: 'Great lip tint', user_name: 'Ana', created_at: '2026-12-01' },
  { id: 'r2', rating: 4, is_verified: false, photo_urls: [], comment: 'Nice formula', user_name: 'Bina', created_at: '2026-12-02' },
  { id: 'r3', rating: 5, is_verified: true, photo_urls: null, comment: 'Love it', user_name: 'Chanu', created_at: '2026-12-03' },
]

it('computes rating histogram counts, photo tally, and verified tally', () => {
  const dist = computeRatingDistribution(sample)
  expect(dist.total).toBe(3)
  expect(dist.average).toBe(4.7)
  expect(dist.counts).toEqual({ 1: 0, 2: 0, 3: 0, 4: 1, 5: 2 })
  expect(dist.photoCount).toBe(1)
  expect(dist.verifiedCount).toBe(2)
  expect(dist.allPhotos).toHaveLength(1)
})

it('filters reviews by photo presence, verified buyer, and star rating', () => {
  expect(filterReviews(sample, { mode: 'with_photos' }).map((r) => r.id)).toEqual(['r1'])
  expect(filterReviews(sample, { mode: 'verified' }).map((r) => r.id)).toEqual(['r1', 'r3'])
  expect(filterReviews(sample, { mode: 'verified', star: 5 }).map((r) => r.id)).toEqual(['r1', 'r3'])
  expect(filterReviews(sample, { star: 4 }).map((r) => r.id)).toEqual(['r2'])
})
