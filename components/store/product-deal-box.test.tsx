import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ProductDealBox, ProductGalleryRibbon } from './product-deal-box'
import { pickFlashSaleTeaser, variantFlashTeaserPricing, type FlashSaleRow } from '@/lib/flash-sale-helper'

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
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

it('renders early-access deal box with integrated BXGY and free gift rows', async () => {
  await act(async () =>
    root.render(
      <div>
        <ProductGalleryRibbon
          activeFlashSale={earlySale}
          isEarlyAccessLive={true}
          userTier="gold"
          flashTeaser={null}
        />
        <ProductDealBox
          salePrice={600}
          mrp={1000}
          activeFlashSale={earlySale}
          isEarlyAccessLive={true}
          userTier="gold"
          flashTeaser={null}
          teaserPricing={null}
          resolvedBXGY={{ name: 'Buy 2 Get 1', pricing_mode: 'stack' }}
          resolvedGift={{ name: 'Mini Lip Balm', min_cart_amount: 1500 }}
          giftQualified={false}
          giftRemaining={900}
        />
      </div>
    )
  )

  expect(host.querySelector('[data-gallery-ribbon="early-access"]')?.textContent).toContain('M Privé Early Access')
  const deal = host.querySelector('[data-deal-state="early-access"]')!
  expect(deal.textContent).toContain('Early Access Price — Get it for ₹600')
  expect(deal.textContent).toContain('Save ₹400')
  const box = host.querySelector('[data-product-deal-box]')!
  expect(box.textContent).toContain('Buy 2 Get 1')
  expect(box.textContent).toContain('Mini Lip Balm')
  expect(box.textContent).toContain('Add ₹900 more to unlock free gift')
})

it('renders locked early-access teaser with Get it for price and View Tier Perks link', async () => {
  const now = Date.parse('2026-12-10T00:00:00Z')
  const teaser = pickFlashSaleTeaser([earlySale], 'p1', [], 'Milani', ['v1'], now, 'bronze')
  const teaserPricing = variantFlashTeaserPricing(
    { id: 'v1', price: 1000, discount_type: 'none', discount_value: 0 },
    { id: 'p1', brand: 'Milani', discount_type: 'percentage', discount_value: 20 },
    teaser
  )

  await act(async () =>
    root.render(
      <ProductDealBox
        salePrice={800}
        mrp={1000}
        activeFlashSale={null}
        isEarlyAccessLive={false}
        userTier="bronze"
        flashTeaser={teaser}
        teaserPricing={teaserPricing}
        resolvedBXGY={null}
        resolvedGift={null}
        giftQualified={true}
        giftRemaining={0}
      />
    )
  )

  const deal = host.querySelector('[data-deal-state="teaser"]')!
  expect(deal.textContent).toContain('M Privé Price — Get it for ₹600')
  expect(deal.textContent).toContain('Live now for M Privé')
  expect(deal.querySelector('a[href="/rewards"]')?.textContent).toContain('View Tier Perks')
})
