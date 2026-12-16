import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FunSizeSection } from './fun-size-section'

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}))
vi.mock('next/image', () => ({
  default: ({ alt, src }: { alt: string; src: string }) => <img alt={alt} src={src} />,
}))
vi.mock('@/components/store/product-card', () => ({
  ProductCard: ({ product }: { product: { id: string; name?: string } }) => (
    <div data-fun-card={product.id}>{product.name || product.id}</div>
  ),
}))

let host: HTMLDivElement
let root: Root

beforeEach(() => {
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

it('renders editorial Fun Size minis with Option A trial disclaimer and all 10 products', async () => {
  const products = Array.from({ length: 10 }, (_, idx) => ({
    id: `mini-${idx + 1}`,
    name: `Mini Edit ${idx + 1}`,
  }))

  await act(async () => root.render(<FunSizeSection products={products} />))

  expect(host.textContent).toContain('Fun Size Minis')
  expect(host.textContent).toContain('Try before full size:')
  expect(host.textContent).toContain('Trial / Not For Sale')
  expect(host.textContent).not.toContain('MINI MIGHTY CUTE')
  expect(host.textContent).not.toContain('♥')
  expect(host.querySelectorAll('[data-fun-card]')).toHaveLength(10)
})
