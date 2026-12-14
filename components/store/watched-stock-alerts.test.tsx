import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { WatchedStockAlerts } from "./watched-stock-alerts"
import { useCart } from "./use-cart"

const mocks = vi.hoisted(() => ({
    removeMyStockAlert: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
}))

vi.mock("@/app/actions/stock-alerts", () => ({
    removeMyStockAlert: mocks.removeMyStockAlert,
}))

vi.mock("sonner", () => ({
    toast: {
        success: mocks.toastSuccess,
        error: mocks.toastError,
    },
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    useCart.getState().clearCart()
    mocks.removeMyStockAlert.mockResolvedValue({ ok: true })
    container = document.createElement("div")
    document.body.appendChild(container)
    root = createRoot(container)
})

afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
})

describe("WatchedStockAlerts", () => {
    const inStockAlert = {
        id: "11111111-1111-4111-8111-111111111111",
        productId: "p1",
        variantId: "v1",
        productName: "Velvet Lip Tint",
        productSlug: "velvet-lip-tint",
        brand: "Etude",
        categoryId: "c1",
            categoryIds: ["c1"],
        variantTitle: "Rose Fig",
        hexCode: "#b44c7a",
        price: 750,
        stock: 4,
        imageUrl: "/tint.jpg",
        isNotified: true,
        createdAt: "2026-12-10T09:00:00Z",
    }

    const waitingAlert = {
        ...inStockAlert,
        id: "22222222-2222-4222-8222-222222222222",
        variantId: "v2",
        productName: "Snail Cream",
        variantTitle: "100ml",
        hexCode: null,
        stock: 0,
        isNotified: false,
    }

    it("adds restocked alerts to bag and removes dismissed alerts", async () => {
        await act(async () => {
            root.render(<WatchedStockAlerts initialAlerts={[inStockAlert, waitingAlert]} />)
        })

        expect(container.textContent).toContain("In stock (4)")
        expect(container.textContent).toContain("Waiting for restock")

        const addBtn = [...container.querySelectorAll("button")].find((b) =>
            b.textContent?.includes("Add")
        )!
        await act(async () => {
            addBtn.click()
        })

        expect(useCart.getState().items.some((item) => item.variantId === "v1")).toBe(true)
        expect(mocks.toastSuccess).toHaveBeenCalledWith("Added Velvet Lip Tint (Rose Fig) to bag")
        expect(container.querySelector('[role="status"]')?.textContent).toContain("Added Velvet Lip Tint (Rose Fig) to bag")
        const cartLinks = [...container.querySelectorAll('a[href="/cart"]')]
        expect(cartLinks.some((a) => a.textContent?.includes("In bag"))).toBe(true)

        const removeBtn = container.querySelector(
            'button[aria-label="Remove restock alert for Snail Cream"]'
        ) as HTMLButtonElement
        await act(async () => {
            removeBtn.click()
            await Promise.resolve()
        })

        expect(mocks.removeMyStockAlert).toHaveBeenCalledWith(waitingAlert.id)
        expect(container.textContent).not.toContain("Snail Cream")
    })
})
