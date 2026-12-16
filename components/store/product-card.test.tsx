import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ProductCard } from './product-card'
import type { FlashSaleRow } from '@/lib/flash-sale-helper'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  prefetch: vi.fn(),
  addItem: vi.fn(),
  flashSales: { sales: [] as FlashSaleRow[], now: Date.parse('2026-12-10T00:00:00Z'), loaded: true, userTier: null as 'bronze' | 'silver' | 'gold' | null },
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}))
vi.mock('next/image', () => ({
  default: ({ alt, src }: { alt: string; src: string }) => <img alt={alt} src={src} />,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, prefetch: mocks.prefetch }) }))
vi.mock('@/utils/supabase/client', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
            then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve),
          }),
        }),
      }),
    }),
  }),
}))
vi.mock('@/components/store/use-cart', () => ({
  useCart: (selector: (s: { addItem: typeof mocks.addItem; items: unknown[] }) => unknown) =>
    selector({ addItem: mocks.addItem, items: [] }),
}))
vi.mock('@/components/store/promotion-badge-context', () => ({
  useProductPromo: () => ({ activePromo: null }),
}))
vi.mock('@/components/store/flash-sales-provider', () => ({
  useFlashSales: () => mocks.flashSales,
}))

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.clearAllMocks()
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

const earlySale: FlashSaleRow = {
  id: 'sale-1',
  scope: 'all',
  product_id: null,
  category_id: null,
  brand: null,
  discount_type: 'percentage',
  discount_value: 40,
  label: 'VIP Drop',
  starts_at: '2026-12-10T12:00:00Z',
  ends_at: '2026-12-11T12:00:00Z',
  is_active: true,
  lifecycle: 'published',
  early_access_config: { gold_hours: 24, silver_hours: 6 },
}

const sampleProduct = {
  id: 'prod-1',
  name: 'Velvet Matte Lipstick',
  brand: 'Milani',
  thumbnail_url: '/lip.jpg',
  category_id: 'cat-1',
  has_variants: false,
  discount_type: 'percentage',
  discount_value: 20,
  product_variants: [{ id: 'var-1', price: 1000, stock: 5, title: 'Default', discount_type: 'none', discount_value: 0 }],
}

it('shows M Privé early-access price and bottom ribbon when live for gold tier', async () => {
  mocks.flashSales = {
    sales: [earlySale],
    now: Date.parse('2026-12-10T00:00:00Z'),
    loaded: true,
    userTier: 'gold',
  }

  await act(async () => root.render(<ProductCard product={sampleProduct} />))

  const ribbon = host.querySelector('[data-flash-ribbon="early-access"]')!
  expect(ribbon.textContent).toContain('M Privé Early Access')

  const callout = host.querySelector('[data-deal-callout="early-access"]')!
  expect(callout.textContent).toContain('M Privé Price · Get it for ₹600')
  expect(callout.textContent).toContain('Save ₹400 with Early Access')
})

it('shows Nykaa-style locked early-access teaser price to M Insider / guest viewers', async () => {
  mocks.flashSales = {
    sales: [earlySale],
    now: Date.parse('2026-12-10T00:00:00Z'),
    loaded: true,
    userTier: 'bronze',
  }

  await act(async () => root.render(<ProductCard product={sampleProduct} />))

  const ribbon = host.querySelector('[data-flash-ribbon="teaser"]')!
  expect(ribbon.textContent).toContain('M Privé Early')

  const callout = host.querySelector('[data-deal-callout="teaser"]')!
  expect(callout.textContent).toContain('M Privé Price: Get it for ₹600')
  expect(callout.textContent).toContain('40% off · Unlock with M Privé')
})

it('prefetches the product route once on pointer hover or touch intent', async () => {
  await act(async () => root.render(<ProductCard product={sampleProduct} />))
  const card = host.firstElementChild as HTMLElement

  await act(async () => {
    card.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    card.dispatchEvent(new TouchEvent('touchstart', { bubbles: true }))
  })

  expect(mocks.prefetch).toHaveBeenCalledTimes(1)
  expect(mocks.prefetch).toHaveBeenCalledWith('/products/prod-1')
})
