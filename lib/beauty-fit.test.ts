import { describe, expect, it } from "vitest"
import {
    closestVariantForTone,
    evaluateBeautyFit,
    hasKeyword,
    isFaceShadeProduct,
    rankByBeautyFit,
    type BeautyProfileData,
} from "./beauty-profile"

const oily: BeautyProfileData = { skinType: "Oily", skinTone: null, skinConcerns: [] }
const sensitive: BeautyProfileData = { skinType: "Sensitive", skinTone: null, skinConcerns: [] }

describe("hasKeyword", () => {
    it("matches whole word starts only", () => {
        expect(hasKeyword("a gel cleanser", "gel")).toBe(true)
        expect(hasKeyword("angel dust", "gel")).toBe(false)
        expect(hasKeyword("enriched formula", "rich")).toBe(false)
        expect(hasKeyword("hydrating serum", "hydrat")).toBe(true)
    })
})

describe("evaluateBeautyFit", () => {
    it("returns null without a profile", () => {
        expect(evaluateBeautyFit({ name: "Gel" }, null)).toBeNull()
    })

    it("uses structured tags over keywords when set", () => {
        const fit = evaluateBeautyFit({ name: "Matte gel", skin_types: ["Dry"] }, oily)
        expect(fit?.status).toBe("caution")
        expect(fit?.headline).toBe("Formulated for Dry skin")
    })

    it("warns when a fragrance-containing product is used for sensitive skin", () => {
        const fit = evaluateBeautyFit({ name: "Rose cream", fragrance_free: false }, sensitive)
        expect(fit?.status).toBe("caution")
        expect(fit?.headline).toMatch(/fragrance/i)
    })

    it("reports unknown when the product has no usable detail", () => {
        expect(evaluateBeautyFit({ name: "Lipstick" }, oily)?.status).toBe("unknown")
    })

    it("reports a match with reasons", () => {
        const fit = evaluateBeautyFit({ name: "Matte primer" }, oily)
        expect(fit?.status).toBe("match")
        expect(fit?.reasons).toEqual(["Suited for Oily skin"])
    })
})

describe("rankByBeautyFit", () => {
    it("puts matches first and caution last, keeping order otherwise", () => {
        const rows = [
            { id: "a", name: "Rose cream", fragrance_free: false },
            { id: "b", name: "Lipstick" },
            { id: "c", name: "Matte primer" },
        ]
        const ranked = rankByBeautyFit(rows, sensitive).map((r) => r.id)
        expect(ranked[ranked.length - 1]).toBe("a")
        expect(rankByBeautyFit(rows, null)).toBe(rows)
    })
})

describe("closestVariantForTone", () => {
    const shades = [
        { id: "fair", hex_code: "#F3D6CC" },
        { id: "deep", hex_code: "#5A3520" },
    ]

    it("picks the shade nearest the tone", () => {
        expect(closestVariantForTone(shades, "Deep · Neutral")).toBe("deep")
        expect(closestVariantForTone(shades, "Fair · Cool")).toBe("fair")
    })

    it("returns null without a tone or usable hex", () => {
        expect(closestVariantForTone(shades, null)).toBeNull()
        expect(closestVariantForTone([{ id: "x", hex_code: null }], "Fair · Cool")).toBeNull()
    })
})

describe("suggestBeautyTags", () => {
    it("suggests skin types from keywords and fragrance from wording", async () => {
        const { suggestBeautyTags } = await import("./beauty-profile")
        expect(suggestBeautyTags({ name: "Fragrance-free hyaluronic cream", description: "Hydrating and gentle" })).toEqual({
            skin_types: ["Dry", "Sensitive"],
            fragrance_free: "yes",
        })
        expect(suggestBeautyTags({ name: "Rose parfum serum" }).fragrance_free).toBe("no")
        expect(suggestBeautyTags({ name: "Lipstick" })).toEqual({ skin_types: [], fragrance_free: "unknown" })
    })
})

describe("isFaceShadeProduct", () => {
    it("recognises complexion products only", () => {
        expect(isFaceShadeProduct(["Matte Foundation"])).toBe(true)
        expect(isFaceShadeProduct(["Velvet Lipstick", "Lips"])).toBe(false)
    })
})
