import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CartButton } from "./cart-button"

const mocks = vi.hoisted(() => ({
  pathname: "/",
  openDrawer: vi.fn(),
}))

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }))
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}))
vi.mock("@/components/store/use-cart", () => ({
  useCart: (selector: (state: { totalItems: () => number; openDrawer: () => void }) => unknown) =>
    selector({ totalItems: () => 2, openDrawer: mocks.openDrawer }),
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  mocks.pathname = "/"
  mocks.openDrawer.mockClear()
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

async function render() {
  await act(async () => root.render(<CartButton />))
}

describe("cart button", () => {
  it("opens the side drawer on product pages", async () => {
    mocks.pathname = "/products/abc"
    await render()
    const button = container.querySelector('button[aria-label="Shopping bag, 2 items"]')!
    await act(async () => (button as HTMLButtonElement).click())
    expect(mocks.openDrawer).toHaveBeenCalledOnce()
  })

  it.each(["/", "/shop", "/cart", "/checkout"])("navigates to the cart from %s", async (pathname) => {
    mocks.pathname = pathname
    await render()
    expect(container.querySelector('a[href="/cart"]')).toHaveAttribute("aria-label", "Shopping bag, 2 items")
    expect(container.querySelector("button[aria-label]")).toBeNull()
  })
})
