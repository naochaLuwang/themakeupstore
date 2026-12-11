import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { StoreQrPoster } from "./store-qr-poster"
import { STORE_SITE_URL } from "@/lib/growth-rewards"

let host: HTMLDivElement
let root: Root

describe("StoreQrPoster", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    host = document.createElement("div")
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("renders the matching boutique standee with dynamic amount, QR SVG, and print trigger", async () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {})

    await act(async () => {
      root.render(<StoreQrPoster discountAmount={250} minOrderAmount={1299} />)
    })

    expect(host.textContent).toContain("Scan & Get ₹250 Off")
    expect(host.textContent).toContain("Min. ₹1,299")
    expect(host.textContent).toContain(`${STORE_SITE_URL}/welcome`)
    expect(host.querySelector("svg")).toBeTruthy()
    expect(host.querySelector("style")?.textContent).toContain("size: A4 portrait")
    expect(host.querySelector("style")?.textContent).toContain("print-color-adjust: exact")

    const printBtn = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Print Standee")
    )!
    await act(async () => printBtn.click())
    expect(printSpy).toHaveBeenCalledOnce()
  })
})
