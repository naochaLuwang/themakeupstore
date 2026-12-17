import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import FunSizePage from "./page"

vi.mock("next/image", () => ({
  default: ({ alt, src }: { alt: string; src: string }) => <img alt={alt} src={src} />,
}))
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}))
vi.mock("@/components/store/catalog-listing", () => ({
  CatalogListing: ({ presentation, scope }: { presentation: string; scope: { category?: string } }) => (
    <div data-testid="catalog-listing" data-presentation={presentation} data-scope={scope.category} />
  ),
}))

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

it("renders full-bleed Fun Size hero, subtle disclaimer, and fun-size CatalogListing", async () => {
  const el = await FunSizePage({ searchParams: Promise.resolve({}) })
  await act(async () => root.render(el))

  expect(host.querySelector("h1")?.textContent).toBe("Fun Size")
  expect(host.querySelector("[data-fun-size-disclaimer]")?.textContent).toContain("Trial / Not For Sale")
  expect(host.querySelector('[data-testid="catalog-listing"]')).toHaveAttribute("data-presentation", "fun-size")
  expect(host.querySelector('[data-testid="catalog-listing"]')).toHaveAttribute("data-scope", "fun-size")
  expect(host.textContent).toContain("Ready to try full size?")
  expect(host.querySelector('a[href="/shop"]')?.textContent).toContain("Shop Full Collection")
})
