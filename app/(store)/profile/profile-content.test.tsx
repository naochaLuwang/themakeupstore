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
        loyaltyData={null}
      />
    )
  })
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
