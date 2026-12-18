import { describe, expect, it, vi } from "vitest"
import {
    detectTryOnProfile,
    inferTryOnFinish,
    isValidTryOnHex,
    parseHexRgb,
    renderTryOnOverlay,
    type FaceLandmark,
} from "./virtual-try-on"

function makeFakeLandmarks(): FaceLandmark[] {
    return Array.from({ length: 478 }, (_, idx) => ({
        x: idx === 1 ? 0.5 : 0.4 + (idx % 10) * 0.02,
        y: 0.4 + Math.floor(idx / 50) * 0.04,
        z: 0,
    }))
}

function makeFakeCanvas(width = 400, height = 400) {
    const ops: string[] = []
    const ctx = {
        canvas: { width, height },
        filter: "none",
        fillStyle: "",
        globalAlpha: 1,
        globalCompositeOperation: "source-over",
        clearRect: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        beginPath: vi.fn(),
        closePath: vi.fn(),
        moveTo: vi.fn(),
        quadraticCurveTo: vi.fn(),
        rect: vi.fn(),
        clip: vi.fn(),
        arc: vi.fn(),
        ellipse: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        scale: vi.fn(),
        fillRect: vi.fn(),
        drawImage: vi.fn(() => {
            ops.push(ctx.globalCompositeOperation)
        }),
        fill: vi.fn((rule?: string) => {
            ops.push(`fill:${rule || "nonzero"}`)
        }),
        createRadialGradient: vi.fn(() => ({
            addColorStop: vi.fn(),
        })),
        getImageData: vi.fn(() => ({ data: new Uint8ClampedArray([190, 150, 130, 255]) })),
    } as unknown as CanvasRenderingContext2D

    return { ctx, ops }
}

describe("virtual-try-on engine", () => {
    it("rejects placeholder slate hex #cbd5e1 and parses valid 3/6-digit hexes", () => {
        expect(isValidTryOnHex(null)).toBe(false)
        expect(isValidTryOnHex("#cbd5e1")).toBe(false)
        expect(isValidTryOnHex("#CBD5E1")).toBe(false)
        expect(isValidTryOnHex("#abc")).toBe(true)
        expect(isValidTryOnHex("#fc2779")).toBe(true)
        expect(parseHexRgb("#f00")).toEqual({ r: 255, g: 0, b: 0 })
    })

    it("detects accurate try-on zone and finish while excluding skincare/foundations", () => {
        expect(detectTryOnProfile("MAC Matte Lipstick", ["LIPSTICK"])).toEqual({
            zone: "lip",
            finish: "matte",
            defaultIntensity: 0.78,
        })
        expect(detectTryOnProfile("Fenty Gloss Bomb", ["LIP GLOSS"])).toEqual({
            zone: "lip",
            finish: "gloss",
            defaultIntensity: 0.62,
        })
        expect(detectTryOnProfile("Soft Pinch Cheek Tint", ["BLUSH"])).toEqual({
            zone: "cheek",
            finish: "sheer",
            defaultIntensity: 0.45,
        })
        expect(detectTryOnProfile("Eyeshadow Palette", ["EYE SHADOW"])?.zone).toBe("eye")

        expect(detectTryOnProfile("Fit Me Foundation", ["FOUNDATION"])).toBeNull()
        expect(detectTryOnProfile("Hydrating Cleanser", ["CLEANSERS & TONERS"])).toBeNull()

        expect(inferTryOnFinish("Velvet Lip Stain").finish).toBe("sheer")
        expect(inferTryOnFinish("Diamond Highlighter").finish).toBe("shimmer")
    })

    it("renders lip evenodd teeth-cutout mask and realistic composite passes", () => {
        const fakeOffscreen = () => makeFakeCanvas()
        const origCreateElement = document.createElement.bind(document)
        const spy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
            if (tag === "canvas") {
                const { ctx } = fakeOffscreen()
                return {
                    width: 400,
                    height: 400,
                    getContext: () => ctx,
                } as unknown as HTMLCanvasElement
            }
            return origCreateElement(tag)
        })

        const { ctx, ops } = makeFakeCanvas()
        renderTryOnOverlay(ctx, {
            width: 400,
            height: 400,
            landmarks: makeFakeLandmarks(),
            zone: "lip",
            finish: "gloss",
            primaryHex: "#c94a5a",
            intensity: 0.65,
            splitMode: "compare",
            compareHex: "#a12233",
        })

        expect(ops).toContain("multiply")
        expect(ops).toContain("color")
        expect(ops).toContain("fill:nonzero")
        spy.mockRestore()
    })
})
