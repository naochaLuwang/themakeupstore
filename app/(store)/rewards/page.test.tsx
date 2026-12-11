import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import RewardsPage from './page'

const mocks = vi.hoisted(() => ({
  getLoyaltyData: vi.fn(),
  setAdminLoyaltyTierOverride: vi.fn(),
  redirect: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('@/app/actions/loyalty', () => ({
  getLoyaltyData: mocks.getLoyaltyData,
  setAdminLoyaltyTierOverride: mocks.setAdminLoyaltyTierOverride,
}))
vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ refresh: mocks.refresh }),
}))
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
  if (root) await act(async () => root.unmount())
  host?.remove()
  vi.unstubAllGlobals()
})

it('renders benefits for all three tiers and marks current, unlocked, and locked tiers', async () => {
  mocks.getLoyaltyData.mockResolvedValue({
    points: { balance: 120, lifetime_earned: 240, tier: 'silver' },
    totalSpend: 15000,
    nextTier: { tier: 'gold', label: 'M Privé', minSpend: 25000 },
    transactions: [{ id: 't1', status: 'available' }],
    adminTierOverride: null,
  })

  const ui = await RewardsPage()
  await act(async () => root.render(ui))

  expect(host.querySelector('[data-admin-tier-switcher]')).toBeNull()
  expect(host.textContent).not.toContain('How It Works')

  const fullText = host.textContent || ''
  expect(fullText).toContain('120')
  expect(fullText).toContain('Worth ₹120 off at checkout')
  expect(fullText).toContain('240 coins')
  expect(fullText.indexOf('Transaction History')).toBeGreaterThan(-1)
  expect(fullText.indexOf('Transaction History')).toBeLessThan(fullText.indexOf('Your Tier'))
  expect(fullText.indexOf('Your Tier')).toBeLessThan(fullText.indexOf('Tier Benefits'))

  const benefitsSection = host.querySelector('[aria-labelledby="tier-benefits-heading"]')!
  expect(benefitsSection).toBeTruthy()
  expect(benefitsSection.textContent).toContain('Tier Benefits')

  const bronzeCard = benefitsSection.querySelector('[data-tier-benefit="bronze"]')!
  const silverCard = benefitsSection.querySelector('[data-tier-benefit="silver"]')!
  const goldCard = benefitsSection.querySelector('[data-tier-benefit="gold"]')!

  expect(bronzeCard.textContent).toContain('M Insider')
  expect(bronzeCard.textContent).toContain('Unlocked')
  expect(bronzeCard.textContent).toContain('Earn 1 M Coin per ₹100 spent')

  expect(silverCard.textContent).toContain('M Pro')
  expect(silverCard.textContent).toContain('Current')
  expect(silverCard.textContent).toContain('Priority early access on select flash sale campaigns')

  expect(goldCard.textContent).toContain('M Privé')
  expect(goldCard.textContent).toContain('Unlocks at ₹25,000')
  expect(goldCard.textContent).toContain('First early access to flash sales')

  expect(host.querySelector('[data-invite-earn-card]')).toBeNull()
})

it('keeps the Glow Wheel hidden from rewards', async () => {
  mocks.getLoyaltyData.mockResolvedValue({
    points: { balance: 120, lifetime_earned: 240, tier: 'silver' },
    totalSpend: 15000,
    nextTier: { tier: 'gold', label: 'M Privé', minSpend: 25000 },
    transactions: [],
    adminTierOverride: null,
  })

  const ui = await RewardsPage()
  await act(async () => root.render(ui))
  expect(host.querySelector('[data-reward-wheel]')).toBeNull()
  expect(host.querySelector('a[href="/rewards/wheel"]')).toBeNull()
  const text = host.textContent || ''
  expect(text.indexOf('Transaction History')).toBeLessThan(text.indexOf('Your Tier'))
  expect(text.indexOf('Your Tier')).toBeLessThan(text.indexOf('Tier Benefits'))
  expect(host.querySelector('[data-invite-earn-card]')).toBeNull()
})

it('shows the admin tier switcher and invokes tier override for admin accounts', async () => {
  mocks.getLoyaltyData.mockResolvedValue({
    points: { balance: 0, lifetime_earned: 0, tier: 'gold' },
    totalSpend: 0,
    nextTier: null,
    transactions: [],
    adminTierOverride: { mode: 'gold', effectiveTier: 'gold', actualTier: 'bronze' },
  })
  mocks.setAdminLoyaltyTierOverride.mockResolvedValue({ mode: 'silver' })

  const ui = await RewardsPage()
  await act(async () => root.render(ui))

  const switcher = host.querySelector('[data-admin-tier-switcher]')!
  expect(switcher).toBeTruthy()
  expect(switcher.textContent).toContain('Viewing as M Privé')
  expect(switcher.textContent).toContain('real order tier: M Insider')

  const proButton = [...switcher.querySelectorAll('button')].find((b) => b.textContent === 'M Pro')!
  await act(async () => proButton.click())
  expect(mocks.setAdminLoyaltyTierOverride).toHaveBeenCalledWith('silver')
  expect(mocks.refresh).toHaveBeenCalled()
})
