import { afterEach, describe, expect, it, vi } from "vitest"
import {
    BarcodeConsensusTracker,
    HybridBarcodeDecoder,
    computeObjectCoverRoi,
    enhanceBarcodeContrast,
    isPlausibleBarcodeCandidate,
    isValidGtinCheckDigit,
} from "./barcode-decoder"

function validEan13(): string {
    // 890103089111 -> check digit: odd*1 + even*3 -> compute exact GS1 digit
    const base = "890103089111"
    let sum = 0
    for (let i = base.length - 1, pos = 1; i >= 0; i--, pos++) {
        sum += Number(base[i]) * (pos % 2 === 1 ? 3 : 1)
    }
    const cd = (10 - (sum % 10)) % 10
    return `${base}${cd}`
}

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("barcode decoder accuracy utilities", () => {
    it("validates GS1 Mod-10 check digits across EAN-13, UPC-A, and EAN-8", () => {
        const goodEan13 = validEan13()
        const badEan13 = `${goodEan13.slice(0, 12)}${(Number(goodEan13[12]) + 1) % 10}`

        expect(isValidGtinCheckDigit(goodEan13)).toBe(true)
        expect(isValidGtinCheckDigit(badEan13)).toBe(false)
        expect(isValidGtinCheckDigit("036000291452")).toBe(true) // valid UPC-A
        expect(isValidGtinCheckDigit("036000291459")).toBe(false)
        expect(isValidGtinCheckDigit("96385074")).toBe(true) // valid EAN-8
        expect(isValidGtinCheckDigit("96385070")).toBe(false)
        expect(isValidGtinCheckDigit("12345")).toBe(false)
    })

    it("rejects corrupted GTINs and short noisy 1D fragments", () => {
        const good = validEan13()
        expect(isPlausibleBarcodeCandidate(good, "EAN_13")).toBe(true)
        expect(isPlausibleBarcodeCandidate(`${good.slice(0, 12)}9`, "EAN_13")).toBe(false)
        expect(isPlausibleBarcodeCandidate("123", "ITF")).toBe(false)
        expect(isPlausibleBarcodeCandidate("123456", "ITF")).toBe(true)
        expect(isPlausibleBarcodeCandidate("AB", "CODE_39")).toBe(false)
    })

    it("accepts strong checksum-verified EAN-13 immediately while requiring 2-frame consensus for weaker 1D formats", () => {
        const tracker = new BarcodeConsensusTracker(600)
        const ean = validEan13()

        expect(tracker.accept({ text: ean, format: "EAN_13", engine: "native" }, 100)).toEqual({
            text: ean,
            format: "EAN_13",
            engine: "native",
        })

        // First ITF read waits for corroboration
        expect(tracker.accept({ text: "12345678", format: "ITF", engine: "zxing" }, 200)).toBeNull()
        // Mismatched read resets window
        expect(tracker.accept({ text: "87654321", format: "ITF", engine: "zxing" }, 350)).toBeNull()
        // Second matching ITF read within 600ms succeeds
        expect(tracker.accept({ text: "87654321", format: "ITF", engine: "zxing" }, 700)).toEqual({
            text: "87654321",
            format: "ITF",
            engine: "zxing",
        })
        // Expired consensus does not trigger
        expect(tracker.accept({ text: "55556666", format: "CODE_128", engine: "zxing" }, 1000)).toBeNull()
        expect(tracker.accept({ text: "55556666", format: "CODE_128", engine: "zxing" }, 1900)).toBeNull()
    })

    it("computes undistorted HD source ROI under object-cover mobile framing and zoom", () => {
        // Landscape 1920x1080 stream covered onto 390x844 portrait phone screen
        const wideRoi = computeObjectCoverRoi(1920, 1080, 390, 844, 300, 185, 1)
        const zoomedRoi = computeObjectCoverRoi(1920, 1080, 390, 844, 300, 185, 2)

        expect(wideRoi.sw).toBeGreaterThan(400)
        expect(wideRoi.sx).toBeGreaterThanOrEqual(0)
        expect(wideRoi.sx + wideRoi.sw).toBeLessThanOrEqual(1920)
        expect(zoomedRoi.sw).toBeLessThan(wideRoi.sw)
        expect(zoomedRoi.sh).toBeLessThan(wideRoi.sh)
    })

    it("stretches faded luminance contrast without failing on empty frames", () => {
        const pixels = new Uint8ClampedArray([
            90, 90, 90, 255,
            140, 140, 140, 255,
            95, 95, 95, 255,
            135, 135, 135, 255,
        ])
        const putImageData = vi.fn()
        const fakeCanvas = {
            width: 2,
            height: 2,
            getContext: () => ({
                getImageData: () => ({ data: pixels, width: 2, height: 2 }),
                putImageData,
            }),
        } as unknown as HTMLCanvasElement

        enhanceBarcodeContrast(fakeCanvas)
        expect(putImageData).toHaveBeenCalledTimes(1)
        expect(pixels[0]).toBe(0)
        expect(pixels[4]).toBe(255)
    })

    it("prefers valid native BarcodeDetector detections and ignores invalid GTIN misreads", async () => {
        const goodEan = validEan13()
        const badEan = `${goodEan.slice(0, 12)}${(Number(goodEan[12]) + 1) % 10}`

        class MockDetector {
            static async getSupportedFormats() {
                return ["ean_13", "qr_code"]
            }
            async detect() {
                return [
                    { rawValue: badEan, format: "ean_13", boundingBox: { width: 200, height: 80 } },
                    { rawValue: goodEan, format: "ean_13", boundingBox: { width: 140, height: 60 } },
                ]
            }
        }
        vi.stubGlobal("BarcodeDetector", MockDetector)

        const decoder = new HybridBarcodeDecoder()
        const fakeCanvas = {
            width: 320,
            height: 200,
            getContext: () => null,
        } as unknown as HTMLCanvasElement

        const result = await decoder.decodeCanvas(fakeCanvas, { runZxingFallback: false })
        expect(result).toEqual({
            text: goodEan,
            format: "EAN_13",
            engine: "native",
        })
    })
})
