import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProfileInvitePage from './page'

const mocks = vi.hoisted(() => ({
  getMyGrowthSummary: vi.fn(),
  redirect: vi.fn(),
}))

vi.mock('@/app/actions/growth-rewards', () => ({
  getMyGrowthSummary: mocks.getMyGrowthSummary,
}))
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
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
  await act(async () => root.unmount())
  host?.remove()
  vi.unstubAllGlobals()
})

it('renders Invite & Earn and personal welcome voucher on /profile/invite', async () => {
  mocks.getMyGrowthSummary.mockResolvedValue({
    referralCode: 'TMW12345',
    referrals: { invitedCount: 3, pendingCount: 1, rewardedCount: 2, coinsEarned: 200 },
    welcomeVoucher: {
      code: 'WELCOME7K9P2M',
      source: 'app_signup',
      discountAmount: 200,
      minOrderAmount: 999,
      expiresAt: null,
      status: 'available',
    },
    settings: {
      invite_enabled: true,
      referrer_coins: 100,
      app_qr_welcome_enabled: true,
      welcome_discount_amount: 200,
      welcome_min_order: 999,
      welcome_expiry_days: 30,
    },
  })

  const ui = await ProfileInvitePage()
  await act(async () => root.render(ui))

  expect(host.querySelector('a[href="/profile"]')?.textContent).toContain('Back to Profile')
  expect(host.querySelector('[data-welcome-voucher-card]')?.textContent).toContain('WELCOME7K9P2M')
  expect(host.querySelector('[data-invite-earn-card]')?.textContent).toContain('TMW12345')
  expect(host.textContent).toContain('How Invite & Earn Works')
})
