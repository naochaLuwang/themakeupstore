import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ProfileContent } from './profile-content'

const mocks = vi.hoisted(() => ({
  signOut: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }))
vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }))
vi.mock('@/utils/supabase/client', () => ({
  createClient: () => ({
    auth: { signOut: mocks.signOut },
  }),
}))

let root: Root
let container: HTMLDivElement

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  mocks.signOut.mockResolvedValue({ error: null })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function renderProfile() {
  await act(async () => {
    root.render(
      <ProfileContent
        profile={{ full_name: 'Bina Devi', created_at: '2026-01-01T00:00:00.000Z', is_admin: false }}
        user={{ id: 'u1', email: 'bina@example.com' }}
        ordersCount={2}
        wishlistCount={3}
        addressesCount={1}
        totalSpent={2500}
        recentOrders={[]}
        thumbMap={{}}
        giftCards={[]}
        loyaltyData={{
          points: { balance: 240, tier: 'silver' },
          totalSpend: 6500,
          nextTier: { tier: 'gold', minSpend: 10000 },
        }}
      />
    )
  })

  const rewardsPass = container.querySelector('section[aria-label="M Beauty Rewards"]')!
  expect(rewardsPass).toBeTruthy()
  expect(rewardsPass.textContent).toContain('240')
  expect(rewardsPass.textContent).toContain('M Pro')
  expect(rewardsPass.textContent).toContain('Next tier: M Privé')
  expect(rewardsPass.textContent).toContain('₹3,500 away')
}

it('opens an animated accessible sign-out dialog, stays signed in on cancel, and signs out on confirmation', async () => {
  await renderProfile()
  const trigger = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Sign Out'))!
  await act(async () => trigger.click())

  const dialog = document.body.querySelector('[role="dialog"][data-state="open"]')!
  expect(dialog).toBeTruthy()
  expect(dialog.textContent).toContain('Sign out?')
  expect(dialog.textContent).toContain('Bina Devi')
  expect(dialog.textContent).toContain('bina@example.com')

  const stayBtn = [...dialog.querySelectorAll('button')].find(b => b.textContent?.includes('Stay Signed In'))!
  await act(async () => stayBtn.click())
  expect(document.body.querySelector('[role="dialog"][data-state="open"]')).toBeNull()
  expect(mocks.signOut).not.toHaveBeenCalled()

  await act(async () => trigger.click())
  const confirmDialog = document.body.querySelector('[role="dialog"][data-state="open"]')!
  const confirmBtn = [...confirmDialog.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Sign Out')!
  await act(async () => { confirmBtn.click(); await Promise.resolve() })
  expect(mocks.signOut).toHaveBeenCalledOnce()
  expect(mocks.push).toHaveBeenCalledWith('/login')
  expect(mocks.refresh).toHaveBeenCalledOnce()
})

it('shows the restock watchlist inline inside /profile and leaves updates to the notifications page', async () => {
  await act(async () => {
    root.render(
      <ProfileContent
        profile={{ full_name: 'Bina Devi', created_at: '2026-01-01T00:00:00.000Z', is_admin: false }}
        user={{ id: 'u1', email: 'bina@example.com' }}
        ordersCount={2}
        wishlistCount={3}
        addressesCount={1}
        unreadNotificationsCount={1}
        stockAlerts={[
          {
            id: '11111111-1111-4111-8111-111111111111',
            productId: 'p1',
            variantId: 'v1',
            productName: 'Soft Matte Balm',
            productSlug: 'soft-matte-balm',
            brand: 'Rom&nd',
            categoryId: 'c1',
            categoryIds: ['c1'],
            variantTitle: 'Nutmeg',
            hexCode: '#a85b4c',
            price: 699,
            stock: 3,
            imageUrl: null,
            isNotified: true,
            createdAt: '2026-12-10T09:00:00.000Z',
          },
        ]}
        totalSpent={2500}
        recentOrders={[]}
        thumbMap={{}}
        giftCards={[]}
        loyaltyData={{
          points: { balance: 240, tier: 'silver' },
          totalSpend: 6500,
          nextTier: { tier: 'gold', minSpend: 10000 },
        }}
      />
    )
  })

  const rewardsPass = container.querySelector('section[aria-label="M Beauty Rewards"]')!
  expect(rewardsPass).toBeTruthy()
  expect(rewardsPass.textContent).toContain('240')
  expect(rewardsPass.textContent).toContain('M Pro')
  expect(rewardsPass.textContent).toContain('Next tier: M Privé')
  expect(rewardsPass.textContent).toContain('₹3,500 away')

  const watchlistSection = container.querySelector('section[aria-label="Restock watchlist"]')!
  expect(watchlistSection).toBeTruthy()
  expect(watchlistSection.textContent).toContain('Soft Matte Balm')
  expect(watchlistSection.textContent).toContain('In stock (3)')
  expect(watchlistSection.querySelector('a[href="/profile/notifications"]')).toBeNull()
  expect(container.querySelector('section[aria-label="Recent updates"]')).toBeNull()
  expect(container.textContent).not.toContain('Recent Updates')
  expect(container.querySelector('a[href="/profile/notifications"]')).toBeTruthy()

  expect(container.textContent).not.toContain('Contact Us')
  expect(container.textContent).not.toContain('About Us')
  expect(container.textContent).not.toContain('Return Policy')
  expect(container.textContent).not.toContain('Privacy Policy')

  const mainText = container.querySelector('main')?.textContent || ''
  expect(mainText.indexOf('Recent Orders')).toBeLessThan(mainText.indexOf('Gift Cards'))
})

it('shows an inline error inside the sign-out dialog when signOut fails', async () => {
  mocks.signOut.mockResolvedValueOnce({ error: new Error('Network error') })
  await renderProfile()
  const trigger = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Sign Out'))!
  await act(async () => trigger.click())

  const confirmDialog = document.body.querySelector('[role="dialog"][data-state="open"]')!
  const confirmBtn = [...confirmDialog.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Sign Out')!
  await act(async () => { confirmBtn.click(); await Promise.resolve() })

  expect(document.body.textContent).toContain('Could not sign out. Please try again.')
})

it('features the latest pickup order and shows gift cards as wallet cards', async () => {
  await act(async () => {
    root.render(
      <ProfileContent
        profile={{ full_name: 'Bina Devi', created_at: '2026-01-01T00:00:00.000Z', is_admin: false }}
        user={{ id: 'u1', email: 'bina@example.com' }}
        ordersCount={1}
        wishlistCount={3}
        addressesCount={1}
        totalSpent={2500}
        recentOrders={[{
          id: '11111111-1111-4111-8111-111111111111',
          created_at: '2026-12-10T09:00:00.000Z',
          status: 'ready_for_pickup',
          order_type: 'pickup',
          total: 1299,
          order_items: [{ id: 'i1', product_id: 'p1', product_name: 'Soft Matte Balm', quantity: 1, unit_price: 1299 }],
        }]}
        thumbMap={{ p1: 'https://example.com/balm.jpg' }}
        giftCards={[{
          id: 'g1',
          code: 'GIFT-1234',
          status: 'active',
          remaining_balance: 500,
          original_balance: 1000,
          expires_at: '2027-12-10T00:00:00.000Z',
          gift_card_redemptions: [],
        }]}
        loyaltyData={{
          points: { balance: 240, tier: 'silver' },
          totalSpend: 6500,
          nextTier: { tier: 'gold', minSpend: 10000 },
        }}
      />
    )
  })

  expect(container.textContent).toContain('Latest order')
  expect(container.textContent).toContain('#11111111')
  expect(container.textContent).toContain('Soft Matte Balm')
  expect(container.textContent).toContain('Track order')
  expect(container.textContent).toContain('Ready for pickup')
  expect(container.textContent).not.toContain('Progress')
  expect(container.textContent).toContain('GIFT-1234')
  expect(container.textContent).toContain('₹500')
})

it('renders the 4-tile shortcut dock, Edit link, and copyable personal vouchers', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

  await act(async () => {
    root.render(
      <ProfileContent
        profile={{ full_name: 'Bina Devi', created_at: '2026-01-01T00:00:00.000Z', is_admin: false }}
        user={{ id: 'u1', email: 'bina@example.com' }}
        ordersCount={2}
        wishlistCount={3}
        addressesCount={1}
        personalVouchers={[{
          id: 'pv1',
          code: 'SPINABC123',
          discount_type: 'fixed',
          discount_value: 150,
          min_order_amount: 1299,
          expires_at: '2026-12-25T00:00:00.000Z',
          welcome_source: 'wheel',
        }]}
        totalSpent={2500}
        recentOrders={[]}
        thumbMap={{}}
        giftCards={[]}
        loyaltyData={{ points: { balance: 100, tier: 'bronze' }, totalSpend: 1000, nextTier: null }}
      />
    )
  })

  expect(container.querySelector('a[href="/profile/settings/edit"]')).toBeTruthy()
  const nav = container.querySelector('nav[aria-label="Account shortcuts"]')!
  expect(nav.querySelectorAll('a')).toHaveLength(4)

  const voucherSec = container.querySelector('section[aria-label="My vouchers"]')!
  expect(voucherSec.textContent).toContain('SPINABC123')
  expect(voucherSec.textContent).toContain('Spin Reward')
  const copyBtn = voucherSec.querySelector('button[aria-label="Copy voucher SPINABC123"]') as HTMLButtonElement
  await act(async () => { copyBtn.click() })
  expect(writeText).toHaveBeenCalledWith('SPINABC123')
  expect(copyBtn.textContent).toContain('Copied')
})
