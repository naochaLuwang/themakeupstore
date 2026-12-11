import { describe, expect, it } from "vitest"
import { inferShadeProfile, matchShadeToSkinTone } from "./shade-matcher"

describe("shade-matcher", () => {
    it("infers cool, warm, and neutral undertones from shade titles and hex", () => {
        expect(inferShadeProfile("Berry Rose", "#B44C7A").undertone).toBe("Cool")
        expect(inferShadeProfile("Warm Caramel", "#C68B59").undertone).toBe("Warm")
        expect(inferShadeProfile("Shade 01", "#C68B59").undertone).toBe("Warm")
        expect(inferShadeProfile("Neutral Nude", "#D8BEAA").undertone).toBe("Neutral")
    })

    it("returns null match label when customer skin tone is absent", () => {
        const res = matchShadeToSkinTone("Berry Rose", "#B44C7A", null)
        expect(res.matchesUndertone).toBe(false)
        expect(res.label).toBeNull()
    })

    it("matches undertone when saved skin tone aligns", () => {
        const warmMatch = matchShadeToSkinTone("Golden Honey", "#C68B59", "Medium · Warm")
        expect(warmMatch.matchesUndertone).toBe(true)
        expect(warmMatch.label).toBe("Matches your undertone")

        const goldenProfile = matchShadeToSkinTone("Terracotta Sunset", "#B56242", "Tan · Golden")
        expect(goldenProfile.matchesUndertone).toBe(true)
        expect(goldenProfile.matchesDepth).toBe(true)
    })
})
