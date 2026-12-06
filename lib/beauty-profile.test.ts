import { describe, expect, it } from "vitest"
import { matchBeautyProfileReasons, sanitizeBeautyProfile } from "./beauty-profile"

describe("beauty profile utilities", () => {
    it("sanitizes invalid options and caps concerns to five entries", () => {
        const cleaned = sanitizeBeautyProfile({
            skinType: "Oily",
            skinTone: "InvalidTone",
            skinConcerns: ["Dark Spots", "Dark Spots", "Dryness", "Dullness", "Fine Lines", "Sun Protection", "Acne & Blemishes"],
        })
        expect(cleaned.skinType).toBe("Oily")
        expect(cleaned.skinTone).toBeNull()
        expect(cleaned.skinConcerns).toEqual(["Dark Spots", "Dryness", "Dullness", "Fine Lines", "Sun Protection"])
    })

    it("matches skin type and concerns against product text", () => {
        const reasons = matchBeautyProfileReasons(
            "Lightweight Niacinamide Oil-Free Matte Serum for dark spots",
            { skinType: "Oily", skinTone: "Medium · Warm", skinConcerns: ["Dark Spots", "Fine Lines"] }
        )
        expect(reasons).toEqual(["Suited for Oily skin", "Targets Dark Spots"])
    })
})
