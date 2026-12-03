import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HomeDesktop } from './home-desktop'
import { HomeMobile } from './home-mobile'
import { HomeTablet } from './home-tablet'

const mocks = vi.hoisted(() => ({ native: false }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => mocks.native } }))
vi.mock('@/components/store/product-card', () => ({ ProductCard: () => null }))
vi.mock('@/components/store/fun-size-section', () => ({ FunSizeSection: () => null }))
vi.mock('@/hooks/use-recently-viewed', () => ({
  useRecentlyViewed: (selector: (state: { items: never[] }) => unknown) => selector({ items: [] }),
}))

const APP_STORE = 'https://apps.apple.com/in/app/the-makeup-store/id6807716530'
const GOOGLE_PLAY = 'https://play.google.com/store/apps/details?id=com.themakeupstorewangkhei.twa'
const props = { banner: null, categories: [], products: [], forever52Products: [], parentCategories: [], shelfProducts: {}, funSizeProducts: [] }
let container: HTMLDivElement
let root: Root

function device(userAgent: string, platform: string, maxTouchPoints = 0) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent)
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform)
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: maxTouchPoints })
}

async function render(element: React.ReactNode) {
  await act(async () => root.render(element))
}

function downloadLink(label: string) {
  const link = container.querySelector(`a[aria-label="${label}"]`)
  if (!link) throw new Error(`Download link missing: ${label}`)
  return link
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  mocks.native = false
  localStorage.clear()
  device('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36', 'Linux armv8l')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('homepage app downloads', () => {
  it.each([{ name: 'desktop', Component: HomeDesktop }, { name: 'tablet', Component: HomeTablet }])('shows both stores on $name without rating claims', async ({ Component }) => {
    await render(<Component {...props} />)
    expect(downloadLink('Download THE MAKEUP STORE on the App Store')).toHaveAttribute('href', APP_STORE)
    expect(downloadLink('Get THE MAKEUP STORE on Google Play')).toHaveAttribute('href', GOOGLE_PLAY)
    expect(downloadLink('Download THE MAKEUP STORE on the App Store')).toHaveAttribute('rel', 'noopener noreferrer')
    expect(container.textContent).not.toContain('120+ reviews')
  })

  it.each([
    { name: 'iPhone', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', platform: 'iPhone', touch: 0, href: APP_STORE },
    { name: 'iPadOS desktop user agent', ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/19.0 Safari/605.1.15', platform: 'MacIntel', touch: 5, href: APP_STORE },
    { name: 'Android', ua: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36', platform: 'Linux armv8l', touch: 0, href: GOOGLE_PLAY },
  ])('routes the mobile GET button to the correct store on $name', async ({ ua, platform, touch, href }) => {
    device(ua, platform, touch)
    await render(<HomeMobile {...props} showcaseItems={[]} />)
    const label = href === APP_STORE ? 'Download THE MAKEUP STORE on the App Store' : 'Get THE MAKEUP STORE on Google Play'
    expect(downloadLink(label)).toHaveAttribute('href', href)
  })

  it('dismisses and remembers the mobile banner', async () => {
    await render(<HomeMobile {...props} showcaseItems={[]} />)
    const dismiss = container.querySelector('button[aria-label="Dismiss app download banner"]') as HTMLButtonElement
    await act(async () => dismiss.click())
    expect(container.querySelector('a[aria-label="Get THE MAKEUP STORE on Google Play"]')).toBeNull()
    expect(localStorage.getItem('app-banner-hidden')).toBe('1')
  })

  it('does not advertise another download inside a native app', async () => {
    mocks.native = true
    await render(<HomeMobile {...props} showcaseItems={[]} />)
    expect(container.querySelector('a[aria-label="Get THE MAKEUP STORE on Google Play"]')).toBeNull()
    expect(container.querySelector('a[aria-label="Download THE MAKEUP STORE on the App Store"]')).toBeNull()
  })
})
