import { describe, expect, it } from "vitest"
import { classifyBarcodeFormat, isValidUuid, normalizeBarcode } from "./barcodes"

describe("barcode helpers", () => {
    it("normalizes scanned strings and returns null for blank inputs", () => {
        expect(normalizeBarcode(null)).toBeNull()
        expect(normalizeBarcode(undefined)).toBeNull()
        expect(normalizeBarcode("   \r\n\t ")).toBeNull()
        expect(normalizeBarcode(" 8901030891234\r\n")).toBe("8901030891234")
    })

    it("rejects invalid barcode formats with clear errors", () => {
        expect(() => normalizeBarcode("12")).toThrow(/3 to 64/)
        expect(() => normalizeBarcode("8901 0308")).toThrow(/spaces/)
        expect(() => normalizeBarcode("a".repeat(65))).toThrow(/3 to 64/)
    })

    it("validates UUIDs and classifies common retail barcode lengths", () => {
        expect(isValidUuid("11111111-1111-4111-8111-111111111111")).toBe(true)
        expect(isValidUuid("not-a-uuid")).toBe(false)

        expect(classifyBarcodeFormat("8901030891234")).toBe("EAN-13")
        expect(classifyBarcodeFormat("012345678905")).toBe("UPC-A")
        expect(classifyBarcodeFormat("12345670")).toBe("EAN-8")
        expect(classifyBarcodeFormat("10012345678902")).toBe("ITF-14")
        expect(classifyBarcodeFormat("MAYB-01")).toBe("Code / Custom")
        expect(classifyBarcodeFormat(null)).toBeNull()
    })
})
