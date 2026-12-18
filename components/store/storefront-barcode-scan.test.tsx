import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { StorefrontBarcodeScan } from "./storefront-barcode-scan"

const mocks = vi.hoisted(() => ({
    navigate: vi.fn(),
    fetch: vi.fn(),
}))

vi.mock("next/dynamic", () => ({
    default: () => {
        return function MockScanner({
            onDetect,
            triggerTitle,
        }: {
            onDetect: (value: string) => void
            triggerTitle?: string
        }) {
            return (
                <button
                    type="button"
                    aria-label={triggerTitle || "Scan product barcode"}
                    onClick={() => onDetect("8901030891111")}
                >
                    Scan
                </button>
            )
        }
    },
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    vi.stubGlobal("fetch", mocks.fetch)
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
})

afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
})

describe("StorefrontBarcodeScan", () => {
    it("routes directly to the matched product variant and records history", async () => {
        const productId = "10000000-0000-4000-8000-000000000001"
        mocks.fetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                found: true,
                code: "8901030891111",
                url: `/products/${productId}?variant=var-1`,
                product: {
                    id: productId,
                    name: "Fit Me Matte Foundation",
                    thumbnail_url: null,
                },
            }),
        })

        await act(async () => {
            root.render(<StorefrontBarcodeScan source="search" onNavigate={mocks.navigate} />)
        })

        const btn = container.querySelector<HTMLButtonElement>(
            'button[aria-label="Scan product barcode"]'
        )!
        await act(async () => {
            btn.click()
        })

        expect(mocks.fetch).toHaveBeenCalledWith("/api/products/barcode?code=8901030891111")
        expect(mocks.navigate).toHaveBeenCalledWith(`/products/${productId}?variant=var-1`)
        expect(localStorage.getItem("tms:viewed:v1")).toContain("Fit Me Matte Foundation")
    })

    it("shows an actionable fallback dialog when barcode is not linked yet", async () => {
        const onSearchFallback = vi.fn()
        mocks.fetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                found: false,
                code: "8901030891111",
            }),
        })

        await act(async () => {
            root.render(
                <StorefrontBarcodeScan
                    source="search"
                    onNavigate={mocks.navigate}
                    onSearchFallback={onSearchFallback}
                />
            )
        })

        const btn = container.querySelector<HTMLButtonElement>(
            'button[aria-label="Scan product barcode"]'
        )!
        await act(async () => {
            btn.click()
        })

        expect(mocks.navigate).not.toHaveBeenCalled()
        expect(document.body).toHaveTextContent("Product not linked yet")
        expect(document.body).toHaveTextContent("8901030891111")

        const fallbackBtn = [...document.body.querySelectorAll("button")].find((b) =>
            b.textContent?.includes("Search by Name")
        )!
        await act(async () => {
            fallbackBtn.click()
        })
        expect(onSearchFallback).toHaveBeenCalledOnce()
    })
})
