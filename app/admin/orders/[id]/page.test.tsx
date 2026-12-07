import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OrderInvoicePage from './page'

const mocks = vi.hoisted(() => ({
  order: null as Record<string, unknown> | null,
  promoMeta: null as Record<string, unknown> | null,
}))

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'order-12345678' }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}))
vi.mock('qrcode.react', () => ({ QRCodeSVG: () => <svg data-testid="qr" /> }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/app/actions/orders', () => ({
  getPendingOrderRefund: vi.fn().mockResolvedValue(null),
  processPartialRefund: vi.fn(),
  updateOrderDeliveryPartner: vi.fn(),
  updateOrderTypeSecure: vi.fn(),
}))
vi.mock('./actions', () => ({
  getAdminOrderPromoMeta: vi.fn(async () => mocks.promoMeta),
}))
vi.mock('@/utils/supabase/client', () => ({
  createClient: () => ({
    from: (table: string) => {
      if (table === 'orders') {
        return { select: () => ({ eq: () => ({ single: async () => ({ data: mocks.order, error: null }) }) }) }
      }
      if (table === 'product_variants') {
        return { select: () => ({ in: async () => ({ data: [{ id: 'v1', price: 1500 }] }) }) }
      }
      return {
        select: () => ({
          eq: () => ({
            order: async () => ({ data: [] }),
          }),
        }),
      }
    },
  }),
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  mocks.order = {
    id: 'order-12345678',
    status: 'confirmed',
    order_type: 'delivery',
    payment_status: 'paid',
    payment_method: 'razorpay',
    razorpay_payment_id: 'pay_test123',
    shipping_price: 0,
    shipping_label: 'Imphal Express',
    shipping_address: { full_name: 'Anita Devi', phone: '9876543210', street: 'Wangkhei', pincode: '795005' },
    promo_code: 'WELCOME7K9P2M',
    promo_discount_amount: 200,
    bxgy_discount_amount: 150,
    manual_discount_amount: 50,
    manual_discount_reason: 'Loyalty goodwill adjustment',
    gift_card_discount: 100,
    coin_discount_amount: 75,
    total: 925,
    offer_snapshot: {
      campaigns: [{ kind: 'bxgy', name: 'Summer Lip Duo Offer' }],
    },
    order_items: [
      {
        id: 'oi-1',
        product_variant_id: 'v1',
        product_name: 'Soft Matte Lipstick',
        variant_title: 'Rosewood',
        quantity: 1,
        unit_price: 1200,
        mrp: 1500,
      },
    ],
  }
  mocks.promoMeta = {
    code: 'WELCOME7K9P2M',
    description: 'Store QR app welcome offer: ₹200 off on ₹999+',
    welcome_source: 'app_signup',
    discount_type: 'fixed',
    discount_value: 200,
  }
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('Admin Order Detail discount & welcome breakdown', () => {
  it('renders App Welcome Offer classification, BXGY campaign name, manual reason, credits, and total savings clearly', async () => {
    await act(async () => {
      root.render(<OrderInvoicePage />)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(container.querySelector('[data-order-discounts-panel]')).toBeNull()
    const panel = container.querySelector('[data-order-totals-panel]')!
    expect(panel).toBeTruthy()
    expect(panel.textContent).toContain('App Welcome Offer')
    expect(panel.textContent).toContain('App Only')
    expect(panel.textContent).toContain('WELCOME7K9P2M')
    expect(panel.textContent).toContain('Summer Lip Duo Offer')
    expect(panel.textContent).toContain('Loyalty goodwill adjustment')
    expect(panel.textContent).toContain('Gift Card')
    expect(panel.textContent).toContain('M Coins')
    // 300 catalog savings + 200 welcome + 150 BXGY + 50 manual = 700
    expect(panel.textContent).toContain('Saved ₹700')
    expect(panel.textContent).toContain('₹925')
  })
})
