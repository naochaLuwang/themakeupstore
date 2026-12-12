import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HomePromoGrids } from './home-promo-grids'
import { HomeDesktop } from '@/app/(store)/home-desktop'
import { HomeMobile } from '@/app/(store)/home-mobile'
import { HomeTablet } from '@/app/(store)/home-tablet'
import type { HomePromoSectionWithTiles } from '@/lib/home-promo-grids'

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }))
vi.mock('@/components/store/product-card', () => ({ ProductCard: () => <div>ProductCard</div> }))
vi.mock('@/components/store/fun-size-section', () => ({ FunSizeSection: () => null }))
vi.mock('@/hooks/use-recently-viewed', () => ({
  useRecentlyViewed: (selector: (state: { items: never[] }) => unknown) => selector({ items: [] }),
}))

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  if (root) await act(async () => root.unmount())
  host?.remove()
  vi.unstubAllGlobals()
})

const sections: HomePromoSectionWithTiles[] = [
  {
    id: 's1',
    eyebrow: 'PINK FRIDAY',
    title: 'Steal Deals',
    subtitle: 'Up to 30% off beauty steals',
    position: 0,
    is_active: true,
    starts_at: null,
    ends_at: null,
    tiles: [
      {
        id: 't1',
        section_id: 's1',
        image_url: '/deal1.jpg',
        offer_badge: 'UP TO 10% OFF',
        title: 'Lipsticks',
        subtitle: 'On Milani & KIKO',
        link_url: '/offers',
        position: 0,
        is_active: true,
      },
      {
        id: 't2',
        section_id: 's1',
        image_url: '/deal2.jpg',
        offer_badge: 'UP TO 20% OFF',
        title: 'Foundations',
        subtitle: 'All skin tones',
        link_url: '/search?q=foundation',
        position: 1,
        is_active: true,
      },
    ],
  },
  {
    id: 's2',
    eyebrow: null,
    title: 'Brand Spotlight',
    subtitle: 'Exclusive drops',
    position: 1,
    is_active: true,
    starts_at: null,
    ends_at: null,
    tiles: [
      {
        id: 't3',
        section_id: 's2',
        image_url: '/deal3.jpg',
        offer_badge: 'FLAT 15% OFF',
        title: 'Fenty Beauty',
        subtitle: null,
        link_url: '/exclusive/fenty-beauty',
        position: 0,
        is_active: true,
      },
    ],
  },
]

it('renders multiple sections with 2-col grid on mobile and 4-col grid on desktop', async () => {
  await act(async () => root.render(<HomePromoGrids sections={sections} variant="mobile" />))

  expect(host.textContent).toContain('Steal Deals')
  expect(host.textContent).toContain('Up to 30% off beauty steals')
  expect(host.textContent).toContain('UP TO 10% OFF')
  expect(host.textContent).toContain('Lipsticks')
  expect(host.textContent).toContain('On Milani & KIKO')
  expect(host.textContent).toContain('Brand Spotlight')
  expect(host.querySelector('[data-home-promo-grid="s1"]')?.className).toContain('grid-cols-2')

  await act(async () => root.render(<HomePromoGrids sections={sections} variant="desktop" />))
  expect(host.querySelector('[data-home-promo-grid="s1"]')?.className).toContain('grid-cols-4')
  expect(host.querySelector('a[data-promo-tile="t2"]')?.getAttribute('href')).toBe('/search?q=foundation')
})

it('applies admin design settings to section and tile styling', async () => {
  const styled = [
    {
      ...sections[0],
      design: {
        columnsDesktop: 3,
        gapDesktop: 32,
        title: { sizeDesktop: 60, color: '#123456', uppercase: true },
      },
      tiles: sections[0].tiles.map((tile) => ({
        ...tile,
        design: { badge: { background: '#00ff00' } },
      })),
    },
  ] as unknown as HomePromoSectionWithTiles[]

  await act(async () => root.render(<HomePromoGrids sections={styled} variant="desktop" />))

  const title = Array.from(host.querySelectorAll('h2')).find((node) => node.textContent === 'Steal Deals')
  expect(title?.getAttribute('style')).toContain('font-size: 60px')
  expect(title?.getAttribute('style')).toContain('text-transform: uppercase')
  const grid = host.querySelector('[data-home-promo-grid="s1"]')
  expect(grid?.className).toContain('grid-cols-3')
  expect(grid?.getAttribute('style')).toContain('gap: 32px')
  const badge = Array.from(host.querySelectorAll('span')).find((node) => node.textContent === 'UP TO 10% OFF')
  expect(badge?.getAttribute('style')).toContain('background: rgb(0, 255, 0)')
})

it('renders dynamic promo grids directly under Just Landed on mobile, tablet, and desktop', async () => {
  const sampleProduct = {
    id: 'p1',
    name: 'Lip Balm',
    slug: 'lip-balm',
    base_price: 500,
    thumbnail_url: '/p1.jpg',
    brand: 'Milani',
    discount_type: 'none',
    discount_value: 0,
    has_variants: false,
    status: 'active',
    product_variants: [{ id: 'v1', price: 500, stock: 5, hex_code: null, discount_type: 'none', discount_value: 0, title: 'Default', image_url: null }],
  }
  const sharedProps = {
    banner: null,
    categories: [],
    products: [sampleProduct],
    forever52Products: [],
    parentCategories: [],
    shelfProducts: {},
    funSizeProducts: [],
    promoSections: sections,
  }

  await act(async () => root.render(<HomeMobile {...sharedProps} showcaseItems={[]} />))
  const mobileText = host.textContent || ''
  expect(mobileText.indexOf('Just Landed')).toBeGreaterThan(-1)
  expect(mobileText.indexOf('Just Landed')).toBeLessThan(mobileText.indexOf('Steal Deals'))

  await act(async () => root.render(<HomeTablet {...sharedProps} />))
  const tabletText = host.textContent || ''
  expect(tabletText.indexOf('Just Landed')).toBeLessThan(tabletText.indexOf('Steal Deals'))

  await act(async () => root.render(<HomeDesktop {...sharedProps} />))
  const desktopText = host.textContent || ''
  expect(desktopText.indexOf('Just Landed')).toBeLessThan(desktopText.indexOf('Steal Deals'))
})
