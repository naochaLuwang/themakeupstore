import { describe, expect, it } from "vitest"
import { buildTryOnGLParams, pigmentStrengths, type FaceLandmark } from "./virtual-try-on"

describe("pigmentStrengths", () => {
    it("rejects invalid shades and hidden overlays", () => {
        expect(pigmentStrengths("not-a-hex", "lip", "matte", 0.7, 1, 0.45, 1)).toBeNull()
        expect(pigmentStrengths("#c2185b", "lip", "matte", 0.7, 1, 0.45, 0)).toBeNull()
    })

    it("normalises rgb to 0..1 and keeps strengths within their caps", () => {
        const c = pigmentStrengths("#ffffff", "lip", "gloss", 0.95, 1.18, 0.1, 1)!
        expect(c.rgb).toEqual([1, 1, 1])
        expect(c.multiply).toBeLessThanOrEqual(0.92)
        expect(c.color).toBeLessThanOrEqual(0.86)
        expect(c.softLight).toBeLessThanOrEqual(0.45)
    })

    it("adds a veil only for light lip shades over deeper natural lips", () => {
        const light = pigmentStrengths("#f5d0c5", "lip", "satin", 0.7, 1, 0.3, 1)!
        const dark = pigmentStrengths("#3b0a1a", "lip", "satin", 0.7, 1, 0.3, 1)!
        expect(light.veil).toBeGreaterThan(0)
        expect(dark.veil).toBe(0)
        expect(pigmentStrengths("#f5d0c5", "lip", "sheer", 0.7, 1, 0.3, 1)!.veil).toBe(0)
    })

    it("uses the lower multiply bias for sheer finishes", () => {
        const sheer = pigmentStrengths("#c2185b", "lip", "sheer", 0.7, 1, 0.45, 1)!
        const matte = pigmentStrengths("#c2185b", "lip", "matte", 0.7, 1, 0.45, 1)!
        expect(sheer.multiply).toBeLessThan(matte.multiply)
    })
})

describe("buildTryOnGLParams", () => {
    it("returns null without a usable face", () => {
        const canvas = { width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement
        const params = buildTryOnGLParams(
            {
                width: 540,
                height: 960,
                landmarks: [] as FaceLandmark[],
                zone: "lip",
                finish: "matte",
                primaryHex: "#c2185b",
                intensity: 0.7,
            },
            canvas,
            () => ({}) as CanvasRenderingContext2D
        )
        expect(params).toBeNull()
    })
})
