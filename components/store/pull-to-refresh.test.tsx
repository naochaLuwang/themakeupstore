import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { PullToRefresh } from "./pull-to-refresh"

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  reload: vi.fn(),
  refreshPromotions: vi.fn(),
  hapticLight: vi.fn(),
  pathname: "/",
  isDesktop: false,
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  usePathname: () => mocks.pathname,
}))
vi.mock("@/lib/haptics", () => ({
  hapticLight: mocks.hapticLight,
}))
vi.mock("@/lib/promotion-client", () => ({
  refreshPromotions: mocks.refreshPromotions,
}))

function touchEvent(type: string, target: EventTarget, clientX: number, clientY: number) {
  const event = new Event(type, { bubbles: true, cancelable: true }) as unknown as TouchEvent
  Object.defineProperty(event, "touches", {
    value: type === "touchend" || type === "touchcancel" ? [] : [{ clientX, clientY }],
  })
  Object.defineProperty(event, "target", { value: target })
  return event
}

let host: HTMLDivElement
let scroller: HTMLDivElement
let child: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  mocks.refresh.mockReset()
  mocks.reload.mockReset()
  mocks.refreshPromotions.mockReset()
  mocks.hapticLight.mockReset()
  mocks.pathname = "/"
  mocks.isDesktop = false

  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("768px") ? mocks.isDesktop : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))

  scroller = document.createElement("div")
  scroller.id = "app-scroller"
  scroller.scrollTop = 0
  child = document.createElement("div")
  scroller.append(child)
  host = document.createElement("div")
  scroller.append(host)
  document.body.append(scroller)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  scroller.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("PullToRefresh", () => {
  it("ignores pulls when #app-scroller is scrolled down even if window.scrollY is 0", async () => {
    await act(async () => root.render(<PullToRefresh />))
    scroller.scrollTop = 320

    await act(async () => {
      window.dispatchEvent(touchEvent("touchstart", child, 100, 100))
      window.dispatchEvent(touchEvent("touchmove", child, 100, 340))
      window.dispatchEvent(touchEvent("touchend", child, 100, 340))
    })

    expect(host.textContent).toBe("")
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it("ignores small downward nudges within the deadzone and desktop/tablet viewports", async () => {
    await act(async () => root.render(<PullToRefresh />))

    await act(async () => {
      window.dispatchEvent(touchEvent("touchstart", child, 100, 100))
      window.dispatchEvent(touchEvent("touchmove", child, 100, 122))
      window.dispatchEvent(touchEvent("touchend", child, 100, 122))
    })
    expect(host.textContent).toBe("")

    mocks.isDesktop = true
    await act(async () => {
      window.dispatchEvent(touchEvent("touchstart", child, 100, 100))
      window.dispatchEvent(touchEvent("touchmove", child, 100, 340))
      window.dispatchEvent(touchEvent("touchend", child, 100, 340))
    })
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it("refreshes live promos, router, and reloads page data when pulled past threshold", async () => {
    await act(async () => root.render(<PullToRefresh onReload={mocks.reload} />))

    await act(async () => {
      window.dispatchEvent(touchEvent("touchstart", child, 100, 100))
      window.dispatchEvent(touchEvent("touchmove", child, 100, 320))
    })
    expect(host.textContent).toContain("Release to refresh")
    const indicator = host.querySelector('[aria-live="polite"]') as HTMLElement
    expect(indicator.className).toContain("inset-x-0")
    expect(indicator.className).toContain("justify-center")
    expect(indicator.className).not.toContain("-translate-x-1/2")

    await act(async () => {
      window.dispatchEvent(touchEvent("touchend", child, 100, 320))
    })
    expect(mocks.refreshPromotions).toHaveBeenCalledTimes(1)
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
    expect(host.textContent).toContain("Refreshing")

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(mocks.reload).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600)
    })
    expect(host.textContent).toBe("")
  })

  it("refreshes offers without wiping form inputs via full reload on /checkout", async () => {
    mocks.pathname = "/checkout"
    await act(async () => root.render(<PullToRefresh onReload={mocks.reload} />))

    await act(async () => {
      window.dispatchEvent(touchEvent("touchstart", child, 100, 100))
      window.dispatchEvent(touchEvent("touchmove", child, 100, 320))
      window.dispatchEvent(touchEvent("touchend", child, 100, 320))
      await vi.advanceTimersByTimeAsync(750)
    })
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
    expect(mocks.reload).not.toHaveBeenCalled()
  })
})
