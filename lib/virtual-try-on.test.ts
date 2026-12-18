import { describe, expect, it, vi } from "vitest"
import {
    LandmarkPhysicsFilter,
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
        bezierCurveTo: vi.fn(),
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
        createLinearGradient: vi.fn(() => ({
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

    it("uses 1-Euro smoothing when still, responds fast on movement, and coasts brief dropouts", () => {
        const filter = new LandmarkPhysicsFilter()
        const base = makeFakeLandmarks()
        base[33] = { x: 0.35, y: 0.4, z: 0 }
        base[263] = { x: 0.65, y: 0.4, z: 0 }

        const t0 = filter.update(base, 1000)
        expect(t0.detected).toBe(true)
        expect(t0.opacity).toBe(1)

        // Small jitter while still should be damped (< 65% of raw jitter)
        const jittered = base.map((p) => ({ ...p }))
        jittered[0] = { x: base[0].x + 0.002, y: base[0].y + 0.002, z: 0 }
        const t1 = filter.update(jittered, 1033)
        expect(Math.abs(t1.landmarks![0].x - base[0].x)).toBeLessThan(0.0014)

        // Fast jump should lock closely (>= 85% response on a sudden head turn)
        const moved = base.map((p) => ({ x: p.x + 0.25, y: p.y, z: 0 }))
        const t2 = filter.update(moved, 1066)
        expect(t2.landmarks![0].x - t1.landmarks![0].x).toBeGreaterThan(0.21)

        // First dropped frame holds smoothly at opacity 1; subsequent drop frames fade cleanly
        const drop1 = filter.update(null, 1120)
        expect(drop1.detected).toBe(true)
        expect(drop1.landmarks).not.toBeNull()
        expect(drop1.opacity).toBe(1)

        const drop2 = filter.update(null, 1150)
        expect(drop2.detected).toBe(true)
        expect(drop2.opacity).toBeGreaterThan(0.5)
        expect(drop2.opacity).toBeLessThan(1)

        // Prolonged dropout expires cleanly
        const dropExpired = filter.update(null, 1400)
        expect(dropExpired.detected).toBe(false)
        expect(dropExpired.landmarks).toBeNull()
        expect(dropExpired.opacity).toBe(0)
    })

    it("switches between solid closed-mouth fill and evenodd open-mouth teeth cutout", async () => {
        vi.resetModules()
        const { renderTryOnOverlay: renderFresh } = await import("./virtual-try-on")

        const fakeOffscreen = () => makeFakeCanvas()
        const origCreateElement = document.createElement.bind(document)
        const maskOps: string[] = []
        const spy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
            if (tag === "canvas") {
                const { ctx } = fakeOffscreen()
                const origFill = ctx.fill
                ctx.fill = ((rule?: CanvasFillRule) => {
                    maskOps.push(`fill:${rule || "nonzero"}`)
                    return (origFill as (r?: CanvasFillRule) => void)(rule)
                }) as typeof ctx.fill
                return {
                    width: 400,
                    height: 400,
                    getContext: () => ctx,
                } as unknown as HTMLCanvasElement
            }
            return origCreateElement(tag)
        })

        // Closed mouth (landmarks 13 & 14 nearly touching)
        const closedLandmarks = makeFakeLandmarks()
        closedLandmarks[0] = { x: 0.5, y: 0.6, z: 0 }
        closedLandmarks[13] = { x: 0.5, y: 0.64, z: 0 }
        closedLandmarks[14] = { x: 0.5, y: 0.642, z: 0 }
        closedLandmarks[17] = { x: 0.5, y: 0.7, z: 0 }

        const { ctx: closedCtx } = makeFakeCanvas()
        renderFresh(closedCtx, {
            width: 400,
            height: 400,
            landmarks: closedLandmarks,
            zone: "lip",
            finish: "matte",
            primaryHex: "#c94a5a",
            intensity: 0.75,
        })
        expect(maskOps).toContain("fill:nonzero")

        maskOps.length = 0

        // Open mouth (smiling/speaking)
        const openLandmarks = makeFakeLandmarks()
        openLandmarks[0] = { x: 0.5, y: 0.6, z: 0 }
        openLandmarks[13] = { x: 0.5, y: 0.63, z: 0 }
        openLandmarks[14] = { x: 0.5, y: 0.675, z: 0 }
        openLandmarks[17] = { x: 0.5, y: 0.72, z: 0 }

        const { ctx: openCtx } = makeFakeCanvas()
        renderFresh(openCtx, {
            width: 400,
            height: 400,
            landmarks: openLandmarks,
            zone: "lip",
            finish: "gloss",
            primaryHex: "#c94a5a",
            intensity: 0.75,
        })
        expect(maskOps).toContain("fill:evenodd")
        spy.mockRestore()
    })
})
