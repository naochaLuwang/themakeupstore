import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { PdpPincodeChecker } from "./pdp-pincode-checker"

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

describe("PdpPincodeChecker", () => {
    it("displays delivery date, zone area, and exact delivery fee when deliverable", async () => {
        const onOpenInput = vi.fn()
        await act(async () => {
            root.render(
                <PdpPincodeChecker
                    pincode="795008"
                    onPincodeChange={vi.fn()}
                    checking={false}
                    status="available"
                    showInput={false}
                    onOpenInput={onOpenInput}
                    onCheck={vi.fn()}
                    onOpenList={vi.fn()}
                    quote={{
                        pincode: "795008",
                        areaLabel: "Wangkhei",
                        methodName: "Local Courier",
                        baseFee: 60,
                        effectiveFee: 60,
                        qualifiesFreeDelivery: false,
                        remainingForFreeShipping: 1800,
                        deliveryEstimate: "Delivery by Thu, 10 Dec",
                    }}
                />
            )
        })

        expect(container.textContent).toContain("Delivery by Thu, 10 Dec")
        expect(container.textContent).toContain("PIN 795008 (Wangkhei)")
        expect(container.textContent).toContain("₹60")
        expect(container.textContent).toContain("See serviceable pincodes")
    })

    it("notes Wangkhei Store Pickup fallback when courier is unavailable", async () => {
        await act(async () => {
            root.render(
                <PdpPincodeChecker
                    pincode="795140"
                    onPincodeChange={vi.fn()}
                    checking={false}
                    status="unavailable"
                    showInput={false}
                    onOpenInput={vi.fn()}
                    onCheck={vi.fn()}
                    onOpenList={vi.fn()}
                    quote={null}
                />
            )
        })

        expect(container.textContent).toContain("Courier delivery unavailable for 795140")
        expect(container.textContent).toContain("Free Store Pickup available at Wangkhei Store")
    })
})
