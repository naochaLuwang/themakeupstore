export const SKIN_TYPES = ["Oily", "Dry", "Combination", "Sensitive", "Normal"] as const
export type SkinTypeOption = (typeof SKIN_TYPES)[number]

export const SKIN_TONES = [
    "Fair · Cool",
    "Light · Warm",
    "Light-Medium · Neutral",
    "Medium · Warm",
    "Tan · Golden",
    "Deep · Neutral",
] as const
export type SkinToneOption = (typeof SKIN_TONES)[number]

export const BEAUTY_CONCERNS = [
    "Acne & Blemishes",
    "Dark Spots",
    "Dryness",
    "Pores & Texture",
    "Dullness",
    "Fine Lines",
    "Sun Protection",
] as const
export type BeautyConcernOption = (typeof BEAUTY_CONCERNS)[number]

export interface BeautyProfileData {
    skinType: string | null
    skinTone: string | null
    skinConcerns: string[]
}

const SKIN_TYPE_KEYWORDS: Record<string, string[]> = {
    Oily: ["matte", "oil-free", "oil control", "salicylic", "niacinamide", "clay", "lightweight", "gel"],
    Dry: ["hydrat", "hyaluronic", "ceramide", "dewy", "moistur", "cream", "shea", "squalane", "rich"],
    Combination: ["balanc", "niacinamide", "lightweight", "hydrat", "matte"],
    Sensitive: ["gentle", "fragrance-free", "sooth", "centella", "calming", "ceramide", "aloe", "hypoallergenic"],
    Normal: ["everyday", "balanced", "glow", "vitaminc", "vitamin c", "hyaluronic"],
}

const CONCERN_KEYWORDS: Record<string, string[]> = {
    "Acne & Blemishes": ["salicylic", "acne", "blemish", "niacinamide", "tea tree", "pore"],
    "Dark Spots": ["vitamin c", "alpha arbutin", "niacinamide", "bright", "pigment", "dark spot", "kojic"],
    Dryness: ["hyaluronic", "ceramide", "hydrat", "moistur", "butter", "squalane"],
    "Pores & Texture": ["pore", "blur", "primer", "bha", "aha", "niacinamide", "exfoliat"],
    Dullness: ["glow", "bright", "vitamin c", "illuminat", "radiance", "dewy"],
    "Fine Lines": ["retinol", "peptide", "collagen", "firm", "anti-aging"],
    "Sun Protection": ["spf", "sunscreen", "uv", "pa+++"],
}

export function sanitizeBeautyProfile(input: {
    skinType?: string | null
    skinTone?: string | null
    skinConcerns?: string[] | null
}): BeautyProfileData {
    const skinType = SKIN_TYPES.includes(input.skinType as SkinTypeOption) ? (input.skinType as string) : null
    const skinTone = SKIN_TONES.includes(input.skinTone as SkinToneOption) ? (input.skinTone as string) : null
    const skinConcerns = [...new Set(input.skinConcerns || [])]
        .filter((c): c is BeautyConcernOption => BEAUTY_CONCERNS.includes(c as BeautyConcernOption))
        .slice(0, 5)
    return { skinType, skinTone, skinConcerns }
}

/**
 * Returns personalized beauty-match reasons for a product based on the customer's
 * saved skin type and concerns.
 */
export function matchBeautyProfileReasons(
    text: string,
    profile: BeautyProfileData | null | undefined,
): string[] {
    if (!profile || (!profile.skinType && profile.skinConcerns.length === 0)) return []
    const lower = text.toLowerCase()
    const reasons: string[] = []

    if (profile.skinType) {
        const keywords = SKIN_TYPE_KEYWORDS[profile.skinType] || []
        if (keywords.some((kw) => lower.includes(kw))) {
            reasons.push(`Suited for ${profile.skinType} skin`)
        }
    }

    for (const concern of profile.skinConcerns) {
        const keywords = CONCERN_KEYWORDS[concern] || []
        if (keywords.some((kw) => lower.includes(kw))) {
            reasons.push(`Targets ${concern}`)
        }
        if (reasons.length >= 2) break
    }

    return reasons.slice(0, 2)
}
