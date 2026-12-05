// @vitest-environment node
import { expect, it } from 'vitest'
import {
  groupAdminHomePromoSections,
  groupHomePromoSections,
  isHomePromoSectionLive,
  sanitizeHomeDealLink,
  type HomePromoSection,
  type HomePromoTile,
} from './home-promo-grids'

it('sanitizes internal and http(s) URLs while rejecting unsafe schemes', () => {
  expect(sanitizeHomeDealLink('/offers')).toBe('/offers')
  expect(sanitizeHomeDealLink('/search?q=lipstick')).toBe('/search?q=lipstick')
  expect(sanitizeHomeDealLink('https://themakeupstore.in/offers')).toBe('https://themakeupstore.in/offers')
  expect(sanitizeHomeDealLink('//evil.example')).toBe('')
  expect(sanitizeHomeDealLink('javascript:alert(1)')).toBe('')
  expect(sanitizeHomeDealLink('   ')).toBe('')
})

it('filters inactive, out-of-window, and empty sections for the storefront while retaining all for admin', () => {
  const now = Date.parse('2026-12-05T12:00:00Z')
  const sections: HomePromoSection[] = [
    {
      id: 'sec-2',
      eyebrow: 'PINK FRIDAY',
      title: 'Up to 30% Off Lips',
      subtitle: 'Top shades on sale',
      position: 2,
      is_active: true,
      starts_at: '2026-12-05T00:00:00Z',
      ends_at: '2026-12-06T00:00:00Z',
    },
    {
      id: 'sec-1',
      eyebrow: 'LIMITED TIME',
      title: 'Steal Deals',
      subtitle: 'Curated favorites',
      position: 1,
      is_active: true,
      starts_at: null,
      ends_at: null,
    },
    {
      id: 'sec-empty',
      eyebrow: null,
      title: 'Empty Section',
      subtitle: null,
      position: 0,
      is_active: true,
      starts_at: null,
      ends_at: null,
    },
    {
      id: 'sec-future',
      eyebrow: null,
      title: 'Future Sale',
      subtitle: null,
      position: 3,
      is_active: true,
      starts_at: '2026-12-07T00:00:00Z',
      ends_at: null,
    },
    {
      id: 'sec-off',
      eyebrow: null,
      title: 'Hidden Section',
      subtitle: null,
      position: 4,
      is_active: false,
      starts_at: null,
      ends_at: null,
    },
  ]

  const tiles: HomePromoTile[] = [
    {
      id: 't2',
      section_id: 'sec-1',
      image_url: '/img2.jpg',
      offer_badge: 'UP TO 20% OFF',
      title: 'Foundations',
      subtitle: 'Dewy & matte',
      link_url: '/offers',
      position: 2,
      is_active: true,
    },
    {
      id: 't1',
      section_id: 'sec-1',
      image_url: '/img1.jpg',
      offer_badge: 'UP TO 10% OFF',
      title: 'Lipsticks',
      subtitle: 'Bestsellers',
      link_url: '/search?q=lip',
      position: 1,
      is_active: true,
    },
    {
      id: 't-hidden',
      section_id: 'sec-1',
      image_url: '/img3.jpg',
      offer_badge: 'UP TO 50% OFF',
      title: 'Hidden Tile',
      subtitle: null,
      link_url: '/offers',
      position: 0,
      is_active: false,
    },
    {
      id: 't-sec2',
      section_id: 'sec-2',
      image_url: '/img4.jpg',
      offer_badge: 'UP TO 30% OFF',
      title: 'Milani',
      subtitle: null,
      link_url: '/exclusive/milani',
      position: 0,
      is_active: true,
    },
    {
      id: 't-future',
      section_id: 'sec-future',
      image_url: '/img5.jpg',
      offer_badge: 'FLAT 15% OFF',
      title: 'Future Tile',
      subtitle: null,
      link_url: '/offers',
      position: 0,
      is_active: true,
    },
  ]

  expect(isHomePromoSectionLive(sections[3], now)).toBe(false)

  const live = groupHomePromoSections(sections, tiles, now)
  expect(live.map((s) => s.id)).toEqual(['sec-1', 'sec-2'])
  expect(live[0].tiles.map((t) => t.id)).toEqual(['t1', 't2'])

  const admin = groupAdminHomePromoSections(sections, tiles)
  expect(admin.map((s) => s.id)).toEqual(['sec-empty', 'sec-1', 'sec-2', 'sec-future', 'sec-off'])
  expect(admin.find((s) => s.id === 'sec-1')?.tiles.map((t) => t.id)).toEqual(['t-hidden', 't1', 't2'])
})
