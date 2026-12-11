import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HomePromoMarquee } from "./home-promo-marquee"

let container: HTMLDivElement
let root: Root

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    container = document.createElement("div")
    document.body.appendChild(container)
    root = createRoot(container)
})

afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
})

describe("HomePromoMarquee", () => {
    it("renders the 12/12 extra 12% off ₹12,000+ marquee linking to /shop", async () => {
        await act(async () => {
            root.render(<HomePromoMarquee />)
        })

        const link = container.querySelector('a[href="/shop"]')
        expect(link).toBeTruthy()
        expect(container.textContent).toContain("12/12")
        expect(container.textContent).toContain("₹12,000+")
        expect(container.textContent).toContain("12% OFF")
    })
})
