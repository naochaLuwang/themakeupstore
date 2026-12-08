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
        { id: "v1", title: "Warm Honey", hex_code: "#C68B59", stock: 5, price: 799 },
        { id: "v2", title: "Cool Berry", hex_code: "#B44C7A", stock: 3, price: 799 },
        { id: "v3", title: "Neutral Beige", hex_code: "#D8BEAA", stock: 4, price: 799 },
    ]

    it("filters by undertone and highlights Beauty Profile undertone matches", async () => {
        await act(async () => {
            root.render(
                <ShadeCompareModal
                    open={true}
                    onClose={vi.fn()}
                    productName="Skin Tint"
                    variants={variants}
                    selectedVariantId="v1"
                    beautyProfile={{ skinType: "Combination", skinTone: "Medium · Warm", skinConcerns: [] }}
                    getVariantPrice={(v) => ({ salePrice: Number(v.price || 799), mrp: 899 })}
                    onSelectVariant={vi.fn()}
                    onQuickAddVariant={vi.fn()}
                />
            )
        })

        const dialog = container.querySelector('[role="dialog"]')!
        expect(dialog.textContent).toContain("Matches your undertone")
        expect(dialog.textContent).toContain("Your Tone: Medium · Warm")
        expect(dialog.textContent).toContain("Warm (1)")
        expect(dialog.textContent).toContain("Cool (1)")
        expect(dialog.textContent).toContain("Neutral (1)")

        const coolFilterBtn = Array.from(dialog.querySelectorAll("button")).find((btn) =>
            btn.textContent?.includes("Cool (1)")
        ) as HTMLButtonElement
        await act(async () => {
            coolFilterBtn.click()
        })

        expect(dialog.textContent).toContain("Cool Berry")
        expect(dialog.textContent).not.toContain("Warm Honey")
    })
})
