import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BottomNav } from './bottom-nav'
import { BottomNavWrapper } from './bottom-nav-wrapper'

const mocks = vi.hoisted(() => ({
  pathname: '/',
  prefetch: vi.fn(),
  scrollTo: vi.fn(),
  hapticLight: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ prefetch: mocks.prefetch }),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, onClick, ...props }: { href: string; children: ReactNode; onClick?: (e: React.MouseEvent) => void }) => (
    <a href={href} onClick={(e) => { e.preventDefault(); onClick?.(e) }} {...props}>{children}</a>
  ),
}))
vi.mock('@/lib/haptics', () => ({
  hapticLight: mocks.hapticLight,
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('scrollTo', mocks.scrollTo)
  mocks.pathname = '/'
  mocks.prefetch.mockReset()
  mocks.scrollTo.mockReset()
  mocks.hapticLight.mockReset()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('BottomNav app behavior', () => {
  it('prefetches sibling tabs on idle and scrolls smoothly to top when re-tapping active tab', async () => {
    await act(async () => root.render(<BottomNav />))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })

    expect(mocks.prefetch).toHaveBeenCalledWith('/brands')
    expect(mocks.prefetch).toHaveBeenCalledWith('/categories')
    expect(mocks.prefetch).toHaveBeenCalledWith('/profile')

    const homeLink = container.querySelector('a[href="/"]') as HTMLAnchorElement
    await act(async () => {
      homeLink.click()
    })

    expect(mocks.hapticLight).toHaveBeenCalled()
    expect(mocks.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
  })

  it('marks active tab pill for primary and nested routes', async () => {
    mocks.pathname = '/exclusive/rare-beauty'
    await act(async () => root.render(<BottomNav />))
    expect(container.querySelector('a[href="/brands"]')?.getAttribute('aria-current')).toBe('page')
    expect(container.querySelector('a[href="/"]')?.getAttribute('aria-current')).toBeNull()

    mocks.pathname = '/categories'
    await act(async () => root.render(<BottomNav />))
    expect(container.querySelector('a[href="/categories"]')?.getAttribute('aria-current')).toBe('page')
  })

  it('hides bottom navigation on /fun-size so bottom filter and sort bar stays unobstructed', async () => {
    mocks.pathname = '/fun-size'
    await act(async () => root.render(<BottomNavWrapper />))
    expect(container.querySelector('nav[aria-label="Primary navigation"]')).toBeNull()
  })
})
