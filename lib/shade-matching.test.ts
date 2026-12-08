import { describe, expect, it } from "vitest"
import {
    doesVariantMatchProfileUndertone,
    extractVariantFinish,
    inferVariantUndertone,
    parseBeautyProfileUndertone,
} from "./shade-matching"

describe("shade-matching helpers", () => {
    it("parses beauty profile skinTone values into undertones", () => {
        expect(parseBeautyProfileUndertone("Fair · Cool")).toBe("cool")
        expect(parseBeautyProfileUndertone("Light · Warm")).toBe("warm")
        expect(parseBeautyProfileUndertone("Tan · Golden")).toBe("warm")
        expect(parseBeautyProfileUndertone("Medium · Warm")).toBe("warm")
        expect(parseBeautyProfileUndertone("Deep · Neutral")).toBe("neutral")
        expect(parseBeautyProfileUndertone(null)).toBeNull()
    })

    it("infers undertone from explicit metadata, shade keywords, and hex colors", () => {
        expect(inferVariantUndertone({ title: "105 Shade", undertone: "cool" })).toBe("cool")
        expect(inferVariantUndertone({ title: "Warm Ivory 02" })).toBe("warm")
        expect(inferVariantUndertone({ title: "Rosy Berry" })).toBe("cool")
        expect(inferVariantUndertone({ title: "Natural Beige" })).toBe("neutral")
        expect(inferVariantUndertone({ title: "Shade 01", hex_code: "#D97736" })).toBe("warm")
        expect(inferVariantUndertone({ title: "Shade 02", hex_code: "#C95B8A" })).toBe("cool")
        expect(inferVariantUndertone({ title: "Shade 03", hex_code: "#8E8A87" })).toBe("neutral")
    })

    it("matches shades to user beauty profile undertone and extracts finish", () => {
        const profile = { skinType: "Combination", skinTone: "Medium · Warm", skinConcerns: [] }
        expect(doesVariantMatchProfileUndertone({ title: "Honey Caramel" }, profile)).toBe(true)
        expect(doesVariantMatchProfileUndertone({ title: "Cool Rose" }, profile)).toBe(false)
        expect(extractVariantFinish({ title: "Velvet Matte Rose" })).toBe("Velvet Matte")
        expect(extractVariantFinish({ title: "Bare Nude", finish: "Dewy" })).toBe("Dewy")
    })
})
