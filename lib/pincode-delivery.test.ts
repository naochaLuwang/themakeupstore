import { describe, expect, it } from "vitest"
import { buildPincodeQuote, formatEstimatedDeliveryDate } from "./pincode-delivery"

describe("pincode-delivery", () => {
    it("formats estimated delivery date for same-day and day-range labels", () => {
        const base = new Date(2026, 11, 8, 11, 0, 0) // Tue, 8 Dec 2026
        expect(formatEstimatedDeliveryDate("Same day", base)).toContain("Delivery by")
        expect(formatEstimatedDeliveryDate("1-2 days", base)).toContain("10 Dec")
        expect(formatEstimatedDeliveryDate("2 days", base)).toContain("10 Dec")
    })

    it("computes zone delivery fee below free-shipping threshold and waives at threshold", () => {
        const below = buildPincodeQuote({
            pincode: "795008",
            areaName: "Wangkhei",
            methodName: "Local Courier",
            methodPrice: 60,
            deliveryTimeLabel: "1-2 days",
            itemPrice: 1200,
            cartSubtotal: 1200,
            now: new Date(2026, 11, 8, 11, 0, 0),
        })

        expect(below.areaLabel).toBe("Wangkhei")
        expect(below.effectiveFee).toBe(60)
        expect(below.qualifiesFreeDelivery).toBe(false)
        expect(below.remainingForFreeShipping).toBe(1800)

        const above = buildPincodeQuote({
            pincode: "795008",
            areaName: "Wangkhei",
            methodName: "Local Courier",
            methodPrice: 60,
            deliveryTimeLabel: "1-2 days",
            itemPrice: 3200,
            cartSubtotal: 1200,
            now: new Date(2026, 11, 8, 11, 0, 0),
        })

        expect(above.effectiveFee).toBe(0)
        expect(above.qualifiesFreeDelivery).toBe(true)
        expect(above.remainingForFreeShipping).toBe(0)
    })
})
