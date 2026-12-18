import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { StorefrontBarcodeScan } from "./storefront-barcode-scan"
import { useCart } from "@/components/store/use-cart"

const mocks = vi.hoisted(() => ({
    navigate: vi.fn(),
    fetch: vi.fn(),
    toastSuccess: vi.fn(),
    toastInfo: vi.fn(),
}))

vi.mock("sonner", () => ({
    toast: {
        success: mocks.toastSuccess,
        info: mocks.toastInfo,
    },
}))

vi.mock("@/lib/haptics", () => ({
    hapticLight: vi.fn(),
}))

vi.mock("next/dynamic", () => ({
    default: () => {
        return function MockScanner({
            onDetect,
            triggerTitle,
            theme,
        }: {
            onDetect: (value: string) => void
            triggerTitle?: string
            theme?: string
        }) {
            return (
                <button
                    type="button"
                    data-theme={theme}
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
    useCart.getState().clearCart()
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

const productId = "10000000-0000-4000-8000-000000000001"
const matchedResponse = (stock = 5, hexCode: string | null = "#c94a5a") => ({
    found: true,
    code: "8901030891111",
    url: `/products/${productId}?variant=var-1`,
    product: {
        id: productId,
        name: "Color Riche Matte Lipstick",
        brand: "L'Oreal",
        slug: "color-riche-matte-lipstick",
        thumbnail_url: "https://cdn.test/lip.jpg",
        has_variants: true,
        category_id: "cat-1",
        category_ids: ["cat-1"],
        category_tokens: ["LIPSTICK", "lipstick"],
        discount_type: "none",
        discount_value: 0,
    },
    variant: {
        id: "var-1",
        title: "115 Ivory",
        price: 549,
        stock,
        hex_code: hexCode,
        image_url: null,
        discount_type: "amount",
        discount_value: 50,
    },
})

describe("StorefrontBarcodeScan", () => {
    it("opens the boutique scanner and shows View Product + Add to Bag dialog on match", async () => {
        mocks.fetch.mockResolvedValueOnce({
            ok: true,
            json: async () => matchedResponse(5),
        })

        await act(async () => {
            root.render(<StorefrontBarcodeScan source="search" onNavigate={mocks.navigate} />)
        })

        const btn = container.querySelector<HTMLButtonElement>(
            'button[aria-label="Scan product barcode"]'
        )!
        expect(btn.getAttribute("data-theme")).toBe("boutique")

        await act(async () => {
            btn.click()
        })

        expect(mocks.fetch).toHaveBeenCalledWith("/api/products/barcode?code=8901030891111")
        expect(mocks.navigate).not.toHaveBeenCalled()
        expect(localStorage.getItem("tms:viewed:v1")).toContain("Color Riche Matte Lipstick")

        expect(document.body).toHaveTextContent("Barcode Matched")
        expect(document.body).toHaveTextContent("Color Riche Matte Lipstick")
        expect(document.body).toHaveTextContent("Try On Shade Live")
        expect(document.body).toHaveTextContent("115 Ivory")
        expect(document.body).toHaveTextContent("₹499")

        const addToBagBtn = [...document.body.querySelectorAll("button")].find((b) =>
            b.textContent?.includes("Add to Bag")
        )!
        await act(async () => {
            addToBagBtn.click()
        })

        expect(useCart.getState().items).toHaveLength(1)
        expect(useCart.getState().items[0]).toMatchObject({
            productId,
            variantId: "var-1",
            price: 499,
            mrp: 549,
            variantTitle: "115 Ivory",
        })
        expect(document.body).toHaveTextContent("View Bag")
    })

    it("navigates to the matched product when clicking View Product", async () => {
        mocks.fetch.mockResolvedValueOnce({
            ok: true,
            json: async () => matchedResponse(5),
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

        const viewBtn = [...document.body.querySelectorAll("button")].find((b) =>
            b.textContent?.includes("View Product")
        )!
        await act(async () => {
            viewBtn.click()
        })

        expect(mocks.navigate).toHaveBeenCalledWith(`/products/${productId}?variant=var-1`)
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
