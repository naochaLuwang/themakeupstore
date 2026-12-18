import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import BarcodeManager, { type BarcodeCategory, type BarcodeProduct } from "./barcode-manager"

const mocks = vi.hoisted(() => ({
    updateVariantBarcode: vi.fn(),
    lookupAdminBarcode: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
    toastInfo: vi.fn(),
}))

vi.mock("@/app/actions/barcodes", () => ({
    updateVariantBarcode: mocks.updateVariantBarcode,
    lookupAdminBarcode: mocks.lookupAdminBarcode,
}))

vi.mock("sonner", () => ({
    toast: {
        success: mocks.toastSuccess,
        error: mocks.toastError,
        info: mocks.toastInfo,
    },
}))

vi.mock("@/components/pos/barcode-scanner", () => ({
    default: ({
        onDetect,
        triggerLabel,
        triggerTitle,
        continuous,
        continuousTarget,
    }: {
        onDetect: (value: string) => void
        triggerLabel?: string
        triggerTitle?: string
        continuous?: boolean
        continuousTarget?: { title: string; subtitle?: string } | null
    }) => (
        <button
            type="button"
            aria-label={triggerTitle || "Scan barcode"}
            data-continuous={continuous ? "true" : "false"}
            data-target={continuousTarget ? `${continuousTarget.title} :: ${continuousTarget.subtitle || ""}` : ""}
            onClick={() => onDetect("8901030891111")}
        >
            {triggerLabel || "Scan"}
        </button>
    ),
}))

const sampleProducts: BarcodeProduct[] = [
    {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        name: "Fit Me Matte Foundation",
        brand: "Maybelline",
        slug: "fit-me-matte-foundation",
        status: "active",
        thumbnail_url: null,
        has_variants: true,
        product_categories: [{ category_id: "cat-1" }],
        product_variants: [
            {
                id: "11111111-1111-4111-8111-111111111111",
                title: "115 Ivory",
                sku: "fit-me-115",
                barcode: null,
                stock: 6,
                price: 549,
                hex_code: "#f1cfb8",
                image_url: null,
                is_default: false,
            },
            {
                id: "22222222-2222-4222-8222-222222222222",
                title: "128 Warm Nude",
                sku: "fit-me-128",
                barcode: "8901030899999",
                stock: 4,
                price: 549,
                hex_code: "#dfb195",
                image_url: null,
                is_default: false,
            },
        ],
    },
]

const sampleCategories: BarcodeCategory[] = [{ id: "cat-1", name: "Face" }]

let container: HTMLDivElement
let root: Root

beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
})

afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
})

async function renderManager() {
    await act(async () => {
        root.render(
            <BarcodeManager initialProducts={sampleProducts} categories={sampleCategories} />
        )
    })
}

describe("BarcodeManager", () => {
    it("shows mapped/missing counts and saves a scanned barcode on camera detect", async () => {
        mocks.updateVariantBarcode.mockResolvedValueOnce({
            success: true,
            variantId: "11111111-1111-4111-8111-111111111111",
            barcode: "8901030891111",
        })

        await renderManager()
        expect(container).toHaveTextContent(/1\s*\/\s*2/)
        expect(container).toHaveTextContent("Fit Me Matte Foundation")
        expect(container).toHaveTextContent("115 Ivory")
        const headers = [...container.querySelectorAll("thead th")].map((th) => th.textContent?.trim())
        expect(headers).toEqual(["Product", "Shade / Variant", "Barcode", "Actions"])
        const productLinks = [...container.querySelectorAll('a[href^="/admin/products/edit/"]')]
        expect(productLinks.length).toBeGreaterThan(0)
        for (const link of productLinks) {
            expect(link.className).not.toContain("truncate")
            expect(link.className).not.toContain("line-clamp-1")
        }

        const scanBtn = container.querySelector<HTMLButtonElement>(
            'button[aria-label="Mobile scan for Fit Me Matte Foundation 115 Ivory"]'
        )!
        await act(async () => {
            scanBtn.click()
        })

        expect(mocks.updateVariantBarcode).toHaveBeenCalledWith(
            "11111111-1111-4111-8111-111111111111",
            "8901030891111",
            { forceReassign: false }
        )
        expect(container).toHaveTextContent(/2\s*\/\s*2/)
    })

    it("supports Rapid Scan Queue continuous camera mode on phone", async () => {
        await renderManager()

        const rapidBtn = [...container.querySelectorAll("button")].find((btn) =>
            btn.textContent?.includes("Rapid Scan Queue")
        )!
        await act(async () => {
            rapidBtn.click()
        })

        const continuousCamBtn = container.querySelector<HTMLButtonElement>(
            'button[aria-label="Scan continuously with phone camera"]'
        )!
        expect(continuousCamBtn).not.toBeNull()
        expect(continuousCamBtn.getAttribute("data-continuous")).toBe("true")
        expect(continuousCamBtn.getAttribute("data-target")).toContain("115 Ivory")
    })

    it("prompts confirmation on duplicate conflict and reassigns when confirmed", async () => {
        mocks.updateVariantBarcode
            .mockResolvedValueOnce({
                success: false,
                error: "Already assigned",
                conflict: {
                    variantId: "22222222-2222-4222-8222-222222222222",
                    productId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                    productName: "Fit Me Matte Foundation",
                    variantTitle: "128 Warm Nude",
                    sku: "fit-me-128",
                },
            })
            .mockResolvedValueOnce({
                success: true,
                variantId: "11111111-1111-4111-8111-111111111111",
                barcode: "8901030899999",
                clearedFromVariantId: "22222222-2222-4222-8222-222222222222",
            })

        await renderManager()

        const scanBtn = container.querySelector<HTMLButtonElement>(
            'button[aria-label="Camera scan for Fit Me Matte Foundation 115 Ivory"]'
        )!
        await act(async () => {
            scanBtn.click()
        })

        expect(document.body).toHaveTextContent("Barcode Already Assigned")
        expect(document.body).toHaveTextContent("128 Warm Nude")

        const moveBtn = [...document.body.querySelectorAll("button")].find(
            (btn) => btn.textContent?.trim() === "Move Barcode Here"
        )!
        await act(async () => {
            moveBtn.click()
        })

        expect(mocks.updateVariantBarcode).toHaveBeenLastCalledWith(
            "11111111-1111-4111-8111-111111111111",
            "8901030891111",
            { forceReassign: true }
        )
    })
})
