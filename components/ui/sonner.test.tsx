import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Toaster } from './sonner'

const mocks = vi.hoisted(() => ({ pathname: '/' }))

vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname }))
vi.mock('next-themes', () => ({ useTheme: () => ({ theme: 'light' }) }))
vi.mock('sonner', () => ({
  Toaster: () => <div data-testid="sonner-toaster" />,
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('Toaster', () => {
  it('suppresses toast notifications on customer storefront routes', async () => {
    for (const route of ['/', '/products/123', '/cart', '/checkout', '/profile']) {
      mocks.pathname = route
      await act(async () => root.render(<Toaster />))
      expect(container.querySelector('[data-testid="sonner-toaster"]')).toBeNull()
    }
  })

  it('renders toast notifications on admin and POS staff routes', async () => {
    for (const route of ['/admin/orders', '/pos']) {
      mocks.pathname = route
      await act(async () => root.render(<Toaster />))
      expect(container.querySelector('[data-testid="sonner-toaster"]')).toBeTruthy()
    }
  })
})
