import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WelcomeQrClient } from './welcome-qr-client'
import { APP_STORE_URL, GOOGLE_PLAY_URL } from '@/lib/growth-rewards'

const mocks = vi.hoisted(() => ({ native: false }))

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => mocks.native } }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}))

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  mocks.native = false
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host?.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('shows App Store download link on iOS Safari and Google Play on Android web', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('iPhone')

  await act(async () =>
    root.render(<WelcomeQrClient discountAmount={200} minOrderAmount={999} isSignedIn={false} welcomeCode={null} />)
  )

  const links = [...host.querySelectorAll('a')].map((a) => ({ text: a.textContent, href: a.getAttribute('href') }))
  expect(links[0]).toEqual({ text: 'Download on the App Store', href: APP_STORE_URL })
  expect(links[1]?.href).toBe(GOOGLE_PLAY_URL)
})

it('shows signup CTA or unlocked ₹200 code when opened inside the native app', async () => {
  mocks.native = true
  await act(async () =>
    root.render(<WelcomeQrClient discountAmount={200} minOrderAmount={999} isSignedIn={false} welcomeCode={null} />)
  )
  expect(host.textContent).toContain('Sign Up & Claim ₹200 Off')

  await act(async () =>
    root.render(
      <WelcomeQrClient
        discountAmount={250}
        minOrderAmount={999}
        isSignedIn={true}
        welcomeCode="WELCOME7K9P2M"
        welcomeExpiresAt="2026-12-25T18:00:00Z"
      />
    )
  )
  expect(host.textContent).toContain('WELCOME7K9P2M')
  expect(host.textContent).toContain('Your ₹250 Welcome Code is Ready')
  expect(host.textContent).toContain('Valid until')

  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const copyBtn = host.querySelector('button[aria-label="Copy welcome code"]') as HTMLButtonElement
  expect(copyBtn).toBeTruthy()
  await act(async () => { copyBtn.click(); await Promise.resolve() })
  expect(writeText).toHaveBeenCalledWith('WELCOME7K9P2M')
})
