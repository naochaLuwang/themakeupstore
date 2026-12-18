import { parseHexRgb } from "@/lib/virtual-try-on"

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

export const SKIN_TYPE_KEYWORDS: Record<SkinTypeOption, string[]> = {
    Oily: ["matte", "oil-free", "oil control", "salicylic", "niacinamide", "clay", "lightweight", "gel", "sebum"],
    Dry: ["hydrat", "hyaluronic", "ceramide", "dewy", "moistur", "cream", "shea", "squalane", "rich", "nourish"],
    Combination: ["balanc", "niacinamide", "lightweight", "hydrat", "matte"],
    Sensitive: ["gentle", "fragrance-free", "sooth", "centella", "calming", "ceramide", "aloe", "hypoallergenic", "barrier"],
    Normal: ["everyday", "balanced", "glow", "vitamin c", "hyaluronic"],
}

export const CONCERN_KEYWORDS: Record<BeautyConcernOption, string[]> = {
    "Acne & Blemishes": ["salicylic", "acne", "blemish", "niacinamide", "tea tree", "breakout", "clog"],
    "Dark Spots": ["vitamin c", "alpha arbutin", "niacinamide", "brighten", "pigment", "dark spot", "kojic"],
    Dryness: ["hyaluronic", "ceramide", "hydrat", "moistur", "dehydrat", "squalane", "nourish"],
    "Pores & Texture": ["pore", "blur", "primer", "bha", "aha", "niacinamide", "exfoliat", "clarify"],
    Dullness: ["glow", "brighten", "vitamin c", "illuminat", "radiance", "dull", "exfoliat"],
    "Fine Lines": ["retinol", "peptide", "collagen", "firm", "anti-aging", "aging", "wrinkle"],
    "Sun Protection": ["spf", "sunscreen", "uv", "pa+++"],
}

// Target lightness (0 dark – 1 light) and warmth (red minus blue, 0–1) for each tone
const TONE_TARGETS: Record<SkinToneOption, { lightness: number; warmth: number }> = {
    "Fair · Cool": { lightness: 0.86, warmth: 0.08 },
    "Light · Warm": { lightness: 0.78, warmth: 0.2 },
    "Light-Medium · Neutral": { lightness: 0.7, warmth: 0.14 },
    "Medium · Warm": { lightness: 0.6, warmth: 0.24 },
    "Tan · Golden": { lightness: 0.5, warmth: 0.3 },
    "Deep · Neutral": { lightness: 0.33, warmth: 0.16 },
}

const TONE_MATCH_THRESHOLD = 0.3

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

/** Keyword must start a word: "gel" does not match "angel", "rich" does not match "enrich". */
export function hasKeyword(text: string, keyword: string): boolean {
    const escaped = keyword.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    return new RegExp(`(^|[^a-z])${escaped}`).test(text.toLowerCase())
}

export interface BeautyFitInput {
    name?: string | null
    description?: string | null
    ingredients?: string | null
    how_to_use?: string | null
    categoryNames?: string[]
    skin_types?: string[] | null
    fragrance_free?: boolean | null
}

export interface BeautyFit {
    status: "match" | "caution" | "unknown"
    headline: string
    reasons: string[]
    score: number
}

/** Explains how a product fits the saved profile. Null when there is no profile to check against. */
export function evaluateBeautyFit(input: BeautyFitInput, profile: BeautyProfileData | null | undefined): BeautyFit | null {
    if (!profile || (!profile.skinType && !profile.skinTone && profile.skinConcerns.length === 0)) return null

    const text = [input.name, input.description, input.ingredients, input.how_to_use, ...(input.categoryNames || [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
    const tags = input.skin_types ?? []
    const reasons: string[] = []
    let score = 0
    let caution: string | null = null

    if (profile.skinType) {
        if (tags.length > 0) {
            // Structured tags are authoritative when the admin has set them
            if (tags.includes(profile.skinType)) {
                score += 3
                reasons.push(`Suited for ${profile.skinType} skin`)
            } else {
                caution = `Formulated for ${tags.join(" & ")} skin`
            }
        } else if (SKIN_TYPE_KEYWORDS[profile.skinType as SkinTypeOption]?.some((kw) => hasKeyword(text, kw))) {
            score += 2
            reasons.push(`Suited for ${profile.skinType} skin`)
        }
    }

    if (profile.skinType === "Sensitive") {
        if (input.fragrance_free === false) {
            caution = "Contains fragrance, which can irritate sensitive skin"
            score -= 3
        } else if (input.fragrance_free === true) {
            score += 1
            reasons.push("Fragrance-free")
        }
    }

    for (const concern of profile.skinConcerns) {
        const keywords = CONCERN_KEYWORDS[concern as BeautyConcernOption] || []
        if (keywords.some((kw) => hasKeyword(text, kw))) {
            score += 2
            reasons.push(`Targets ${concern}`)
        }
    }

    const status = caution ? "caution" : score > 0 ? "match" : "unknown"
    const headline =
        status === "caution"
            ? (caution ?? "Not ideal for your skin")
            : status === "match"
              ? "Good match for your skin"
              : "We don't have enough details to check this against your skin yet"

    return { status, headline, reasons: reasons.slice(0, 2), score }
}

/** Best fit first; products that conflict with the profile (caution) go last. Stable within a rank. */
export function rankByBeautyFit<T extends { name?: string | null; skin_types?: string[] | null; fragrance_free?: boolean | null }>(
    rows: T[],
    profile: BeautyProfileData | null | undefined
): T[] {
    if (!profile) return rows
    return rows
        .map((row, index) => {
            const fit = evaluateBeautyFit(row, profile)
            const rank = !fit ? 0 : fit.status === "caution" ? -1 : fit.score
            return { row, index, rank }
        })
        .sort((a, b) => b.rank - a.rank || a.index - b.index)
        .map((entry) => entry.row)
}

/**
 * Returns personalized beauty-match reasons for a product based on the customer's
 * saved skin type and concerns. Used by routine and pairing features.
 */
export function matchBeautyProfileReasons(
    text: string,
    profile: BeautyProfileData | null | undefined,
): string[] {
    return evaluateBeautyFit({ description: text }, profile)?.reasons ?? []
}

/** Starting-point tags for the admin to review; keyword matches are approximate. */
export function suggestBeautyTags(input: BeautyFitInput): { skin_types: SkinTypeOption[]; fragrance_free: "unknown" | "yes" | "no" } {
    const text = [input.name, input.description, input.ingredients, input.how_to_use, ...(input.categoryNames || [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
    // Normal and Combination match too many generic words to suggest safely; the admin sets those
    const SPECIFIC_TYPES: SkinTypeOption[] = ["Oily", "Dry", "Sensitive"]
    const skin_types = SPECIFIC_TYPES.filter((t) => SKIN_TYPE_KEYWORDS[t].some((kw) => hasKeyword(text, kw)))
    const fragrance_free = /fragrance[- ]free|unscented|no fragrance/.test(text)
        ? "yes"
        : /\bfragrance\b|\bparfum\b|\bperfume\b/.test(text)
          ? "no"
          : "unknown"
    return { skin_types, fragrance_free }
}

/** Face-shade products (foundation, concealer, powder...) are where skin tone decides the shade. */
export function isFaceShadeProduct(names: string[]): boolean {
    return names.some((n) => /\b(foundation|concealer|powder|cushion|bb|cc|tint|complexion)\b/i.test(n || ""))
}

/** Closest variant by lightness and undertone. Null when no shade is reasonably near the tone. */
export function closestVariantForTone<T extends { id: string; hex_code?: string | null }>(
    variants: T[],
    skinTone: string | null | undefined
): string | null {
    const target = skinTone ? TONE_TARGETS[skinTone as SkinToneOption] : undefined
    if (!target) return null
    let bestId: string | null = null
    let bestDistance = Infinity
    for (const v of variants) {
        const rgb = parseHexRgb(v.hex_code || "")
        if (!rgb) continue
        const lightness = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255
        const warmth = (rgb.r - rgb.b) / 255
        const distance = Math.abs(lightness - target.lightness) + 0.8 * Math.abs(warmth - target.warmth)
        if (distance < bestDistance) {
            bestDistance = distance
            bestId = v.id
        }
    }
    return bestDistance <= TONE_MATCH_THRESHOLD ? bestId : null
}
