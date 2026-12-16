import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AuthPage from './page'
const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
  onAuth: vi.fn(),
  oauth: vi.fn(),
  signInWithIdToken: vi.fn(),
  nativeGoogleSignIn: vi.fn(),
  hardNavigate: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh, prefetch: mocks.prefetch }) }))
vi.mock('@/utils/supabase/client', () => ({ createClient: () => ({ auth: { onAuthStateChange: mocks.onAuth, signInWithOAuth: mocks.oauth, signInWithIdToken: mocks.signInWithIdToken } }) }))
vi.mock('@/lib/capacitor-google-auth', () => ({ nativeGoogleSignIn: mocks.nativeGoogleSignIn }))
vi.mock('@/lib/storefront-navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storefront-navigation')>()
  return { ...actual, hardNavigate: mocks.hardNavigate }
})
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
let root: Root, host: HTMLDivElement
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  mocks.onAuth.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
  mocks.oauth.mockResolvedValue({ error: null })
  window.history.replaceState(null, '', '/login?next=%2Fcheckout%3Fstep%3Ddelivery')
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/') })
it('continues a password/native SIGNED_IN event at the saved checkout destination', async () => {
  await act(async () => root.render(<AuthPage />))
  const callback = mocks.onAuth.mock.calls.at(-1)![0]
  await act(async () => callback('SIGNED_IN', { user: { id: 'customer' } }))
  expect(mocks.replace).toHaveBeenCalledWith('/checkout?step=delivery')
  expect(mocks.refresh).toHaveBeenCalledTimes(1)
})
it('retains the return path without changing the allowlisted OAuth callback URL', async () => {
  await act(async () => root.render(<AuthPage />))
  const button = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('Google'))!
  await act(async () => button.click())
  const call = mocks.oauth.mock.calls[0][0]
  const url = new URL(call.options.redirectTo)
  expect(url.pathname).toBe('/auth/callback'); expect(url.search).toBe('')
  expect(document.cookie).toContain('tms-auth-return-v1=%2Fcheckout%3Fstep%3Ddelivery')
})
it('hard-navigates once after Capacitor Android Google sign-in so server components see the new session', async () => {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true, getPlatform: () => 'android' })
  mocks.nativeGoogleSignIn.mockResolvedValue({ idToken: 'tok', email: 'u@example.com', nonce: 'n1' })
  mocks.signInWithIdToken.mockResolvedValue({ error: null })

  await act(async () => root.render(<AuthPage />))
  const button = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('Google'))!
  await act(async () => button.click())

  expect(mocks.hardNavigate).toHaveBeenCalledTimes(1)
  expect(mocks.hardNavigate).toHaveBeenCalledWith('/checkout?step=delivery')
  expect(mocks.replace).not.toHaveBeenCalled()
  expect(host.querySelector('[data-auth-redirecting]')?.textContent).toContain('Signed in!')

  // Subsequent duplicate SIGNED_IN auth listener event does not trigger double redirect
  const callback = mocks.onAuth.mock.calls.at(-1)![0]
  await act(async () => callback('SIGNED_IN', { user: { id: 'customer' } }))
  expect(mocks.hardNavigate).toHaveBeenCalledTimes(1)
  expect([...host.querySelectorAll('button')].find(b => b.textContent?.includes('Apple'))).toBeUndefined()
})

it('switches Login/Signup pill modes and populates referral code from query string', async () => {
  window.history.replaceState(null, '', '/login?ref=glam20')
  await act(async () => root.render(<AuthPage />))

  const passwordInput = host.querySelector('input[name="password"]') as HTMLInputElement
  expect(passwordInput.getAttribute('autocomplete')).toBe('current-password')

  const signUpTab = [...host.querySelectorAll('button[role="tab"]')].find(b => b.textContent === 'Sign Up') as HTMLButtonElement
  await act(async () => signUpTab.click())

  expect(host.querySelector('input[name="fullName"]')?.getAttribute('autocomplete')).toBe('name')
  expect(host.querySelector('input[name="phone"]')?.getAttribute('autocomplete')).toBe('tel')
  expect((host.querySelector('input[name="referralCode"]') as HTMLInputElement).value).toBe('GLAM20')
  expect(host.querySelector('input[name="password"]')?.getAttribute('autocomplete')).toBe('new-password')
})
