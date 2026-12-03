import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Navbar from './navbar'

const mocks = vi.hoisted(() => ({
  user: null as { id: string; email: string; user_metadata: Record<string, string> } | null,
  profileName: null as string | null,
  pathname: '/',
}))

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: mocks.user } }) },
    from: (table: string) => table === 'profiles'
      ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: mocks.profileName } }) }) }) }
      : { select: () => ({ eq: async () => ({ count: 0 }) }) },
  }),
}))
vi.mock('next/navigation', () => ({ redirect: vi.fn(), usePathname: () => mocks.pathname }))
vi.mock('./header-scroll', () => ({ HeaderScroll: ({ children }: { children: ReactNode }) => <>{children}</> }))
vi.mock('./store-menu', () => ({ StoreMenu: () => null, StorePrimaryLinks: () => null }))
vi.mock('./cart-button', () => ({ CartButton: () => null }))
vi.mock('./sign-in-link', () => ({ SignInLink: () => null }))
vi.mock('../wishlist-counter', () => ({ WishlistCounter: () => null }))
vi.mock('@/components/nav-search', () => ({ NavSearch: () => null }))
vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuItem: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
}))

let container: HTMLDivElement
let root: Root

async function render() {
  await act(async () => root.render(await Navbar()))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  mocks.user = null
  mocks.profileName = null
  mocks.pathname = '/'
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('mobile account greeting', () => {
  it('links the monogram home and the logged-out greeting to login', async () => {
    await render()
    const home = container.querySelector('a[aria-label="THE MAKEUP STORE home"]')!
    expect(home).toHaveAttribute('href', '/')
    expect(home.querySelector('img')).toHaveAttribute('src', '/app-icon.svg')
    const login = container.querySelector('a[aria-label="Hello, Login or Sign up"]')!
    expect(login).toHaveAttribute('href', '/login')
    expect(login).toHaveTextContent('Login / Sign up')
    expect(container.querySelector('[data-store-logo]')).toHaveTextContent('THE MAKEUP STORE')
  })

  it('shows only the first profile name and links to the profile', async () => {
    mocks.user = { id: 'user', email: 'somo@example.com', user_metadata: {} }
    mocks.profileName = 'Somo Rambam'
    await render()
    const profile = container.querySelector('a[aria-label="Hello, Somo. Open your profile"]')!
    expect(profile).toHaveAttribute('href', '/profile')
    expect(profile).toHaveTextContent('Somo')
    expect(profile).not.toHaveTextContent('Somo Rambam')
  })

  it('falls back to auth metadata when a profile name is unavailable', async () => {
    mocks.user = { id: 'user', email: 'anita@example.com', user_metadata: { full_name: 'Anita Devi' } }
    await render()
    expect(container.querySelector('a[aria-label="Hello, Anita. Open your profile"]')).toHaveAttribute('href', '/profile')
  })

  it('uses Account when neither profile nor metadata contains a name', async () => {
    mocks.user = { id: 'user', email: 'customer@example.com', user_metadata: {} }
    await render()
    expect(container.querySelector('a[aria-label="Hello, Account. Open your profile"]')).toHaveTextContent('Account')
  })
})

describe('mobile homepage search', () => {
  it('replaces the homepage top-row icon with a large tap-to-open search bar', async () => {
    await render()
    expect(container.querySelector('[data-mobile-search]')).toBeNull()
    const search = container.querySelector('[data-home-search]')!
    expect(search).toHaveAttribute('href', '/search')
    expect(search).toHaveAttribute('aria-label', 'Search products and brands')
    expect(search).toHaveTextContent('Search for products & brands')
  })

  it('keeps the compact search icon on other mobile pages without the large bar', async () => {
    mocks.pathname = '/shop'
    await render()
    expect(container.querySelector('[data-home-search]')).toBeNull()
    expect(container.querySelector('[data-mobile-search]')).toHaveAttribute('href', '/search')
  })
})
