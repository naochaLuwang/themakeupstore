import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ShadeCompareModal } from "./shade-compare-modal"

vi.mock("@/components/ui/dialog", () => ({
    Dialog: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? <div role="dialog">{children}</div> : null),
    DialogContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    DialogHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
    DialogDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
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

describe("ShadeCompareModal", () => {
    const variants = [
        { id: "v1", title: "Shade 01", hex_code: "#C68B59", stock: 5, price: 799 },
        { id: "v2", title: "Shade 02", hex_code: "#B44C7A", stock: 3, price: 799 },
        { id: "v3", title: "Shade 03", hex_code: "#D8BEAA", stock: 0, price: 799 },
    ]

    it("compares shades side by side and supports quick add", async () => {
        const onSelectVariant = vi.fn()
        const onQuickAddVariant = vi.fn()
        const onClose = vi.fn()

        await act(async () => {
            root.render(
                <ShadeCompareModal
                    open={true}
                    onClose={onClose}
                    productName="Skin Tint"
                    variants={variants}
                    selectedVariantId="v1"
                    getVariantPrice={(v) => ({ salePrice: Number(v.price || 799), mrp: 899 })}
                    onSelectVariant={onSelectVariant}
                    onQuickAddVariant={onQuickAddVariant}
                />
            )
        })

        const dialog = container.querySelector('[role="dialog"]')!
        expect(dialog.textContent).toContain("Shade 01")
        expect(dialog.textContent).toContain("Shade 02")
        expect(dialog.textContent).toContain("Out of stock")
        expect(dialog.textContent).not.toContain("Matches your undertone")

        const addButtons = Array.from(dialog.querySelectorAll("button")).filter((btn) =>
            btn.textContent?.includes("Add")
        )
        await act(async () => {
            addButtons[0].click()
        })

        expect(onSelectVariant).toHaveBeenCalledWith("v1")
        expect(onQuickAddVariant).toHaveBeenCalledWith(variants[0])
        expect(onClose).toHaveBeenCalled()
    })

    it("highlights undertone match when saved skinTone is provided or selected", async () => {
        await act(async () => {
            root.render(
                <ShadeCompareModal
                    open={true}
                    onClose={() => {}}
                    productName="Skin Tint"
                    variants={variants}
                    selectedVariantId="v1"
                    skinTone="Medium · Warm"
                    orderedVariantIds={["v2"]}
                    getVariantPrice={(v) => ({ salePrice: Number(v.price || 799), mrp: 899 })}
                    onSelectVariant={() => {}}
                    onQuickAddVariant={() => {}}
                />
            )
        })

        const dialog = container.querySelector('[role="dialog"]')!
        expect(dialog.textContent).toContain("Matches your undertone")
        expect(dialog.textContent).toContain("Medium · Warm")
        expect(dialog.textContent).toContain("Ordered before")
    })
})
