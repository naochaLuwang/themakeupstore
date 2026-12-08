import type { BeautyProfileData } from "@/lib/beauty-profile"

export type ShadeUndertone = "warm" | "cool" | "neutral"

export interface ShadeVariantLike {
    id?: string
    title?: string | null
    hex_code?: string | null
    undertone?: string | null
    finish?: string | null
}

export const UNDERTONE_FILTER_OPTIONS: Array<{ value: "all" | ShadeUndertone; label: string }> = [
    { value: "all", label: "All Undertones" },
    { value: "warm", label: "Warm" },
    { value: "cool", label: "Cool" },
    { value: "neutral", label: "Neutral" },
]

export const UNDERTONE_LABELS: Record<ShadeUndertone, string> = {
    warm: "Warm Undertone",
    cool: "Cool Undertone",
    neutral: "Neutral Undertone",
}

const COOL_WORDS = [
    "cool",
    "rose",
    "rosy",
    "pink",
    "berry",
    "plum",
    "mauve",
    "wine",
    "cherry",
    "fuchsia",
    "lavender",
    "lilac",
    "crimson",
    "cranberry",
    "cassis",
    "magenta",
    "ruby",
    "burgundy",
    "alabaster",
]

const WARM_WORDS = [
    "warm",
    "gold",
    "golden",
    "peach",
    "peachy",
    "honey",
    "caramel",
    "amber",
    "apricot",
    "coral",
    "bronze",
    "terracotta",
    "copper",
    "olive",
    "ochre",
    "toffee",
    "cinnamon",
    "rust",
    "ginger",
    "sunlit",
    "tangerine",
    "mango",
    "butterscotch",
]

const NEUTRAL_WORDS = [
    "neutral",
    "natural",
    "balanced",
    "universal",
    "beige",
    "buff",
    "bisque",
    "taupe",
    "sand",
    "ivory",
    "porcelain",
    "ecru",
    "nude",
    "cocoa",
    "espresso",
    "chestnut",
    "mocha",
]

const FINISH_KEYWORDS: Array<{ keyword: string; label: string }> = [
    { keyword: "velvet matte", label: "Velvet Matte" },
    { keyword: "soft matte", label: "Soft Matte" },
    { keyword: "matte", label: "Matte" },
    { keyword: "velvet", label: "Velvet" },
    { keyword: "satin", label: "Satin" },
    { keyword: "dewy", label: "Dewy" },
    { keyword: "glossy", label: "Glossy" },
    { keyword: "gloss", label: "Glossy" },
    { keyword: "luminous", label: "Luminous" },
    { keyword: "shimmer", label: "Shimmer" },
    { keyword: "metallic", label: "Metallic" },
    { keyword: "sheer", label: "Sheer" },
    { keyword: "creamy", label: "Creamy" },
]

export function parseBeautyProfileUndertone(skinTone?: string | null): ShadeUndertone | null {
    const normalized = (skinTone || "").trim().toLowerCase()
    if (!normalized) return null
    if (normalized.includes("cool") || normalized.includes("rosy")) return "cool"
    if (
        normalized.includes("warm") ||
        normalized.includes("golden") ||
        normalized.includes("olive") ||
        normalized.includes("peach")
    ) {
        return "warm"
    }
    if (normalized.includes("neutral")) return "neutral"
    return null
}

function normalizeExplicitUndertone(raw?: string | null): ShadeUndertone | null {
    const value = (raw || "").trim().toLowerCase()
    if (!value) return null
    if (value === "warm" || value === "golden" || value === "peach" || value === "olive") return "warm"
    if (value === "cool" || value === "rosy" || value === "pink") return "cool"
    if (value === "neutral") return "neutral"
    return null
}

function classifyHexUndertone(hexCode?: string | null): ShadeUndertone | null {
    const hex = (hexCode || "").trim()
    const match = /^#([0-9a-f]{6})$/i.exec(hex)
    if (!match) return null

    const intVal = parseInt(match[1], 16)
    const r = (intVal >> 16) & 255
    const g = (intVal >> 8) & 255
    const b = intVal & 255

    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const delta = max - min
    if (delta < 16) return "neutral"

    let hue = 0
    if (max === r) {
        hue = ((g - b) / delta) % 6
    } else if (max === g) {
        hue = (b - r) / delta + 2
    } else {
        hue = (r - g) / delta + 4
    }
    hue = Math.round(hue * 60)
    if (hue < 0) hue += 360

    if (hue >= 240 && hue <= 348) return "cool"
    if (hue >= 10 && hue <= 72 && r - b >= 18) return "warm"
    if (hue < 10 && b >= g) return "cool"
    if (hue < 10 && r - b >= 24) return "warm"
    return "neutral"
}

function containsWord(haystack: string, keyword: string): boolean {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    return new RegExp(`\\b${escaped}\\b`, "i").test(haystack)
}

export function inferVariantUndertone(variant: ShadeVariantLike): ShadeUndertone {
    const explicit = normalizeExplicitUndertone(variant.undertone)
    if (explicit) return explicit

    const title = (variant.title || "").trim().toLowerCase()
    if (title) {
        // Explicit undertone labels win over broader shade color nouns
        if (containsWord(title, "cool")) return "cool"
        if (containsWord(title, "warm")) return "warm"
        if (containsWord(title, "neutral")) return "neutral"

        const hasCool = COOL_WORDS.some((w) => containsWord(title, w))
        const hasWarm = WARM_WORDS.some((w) => containsWord(title, w))
        if (hasCool && !hasWarm) return "cool"
        if (hasWarm && !hasCool) return "warm"
        if (NEUTRAL_WORDS.some((w) => containsWord(title, w))) return "neutral"
    }

    return classifyHexUndertone(variant.hex_code) ?? "neutral"
}

export function extractVariantFinish(variant: ShadeVariantLike): string | null {
    const explicit = (variant.finish || "").trim()
    if (explicit) return explicit
    const title = (variant.title || "").trim().toLowerCase()
    if (!title) return null
    const matched = FINISH_KEYWORDS.find((entry) => containsWord(title, entry.keyword))
    return matched ? matched.label : null
}

export function doesVariantMatchProfileUndertone(
    variant: ShadeVariantLike,
    beautyProfile?: BeautyProfileData | null
): boolean {
    const profileUndertone = parseBeautyProfileUndertone(beautyProfile?.skinTone)
    if (!profileUndertone) return false
    return inferVariantUndertone(variant) === profileUndertone
}
