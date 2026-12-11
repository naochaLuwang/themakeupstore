import { SKIN_TONES, type SkinToneOption } from "./beauty-profile"

export type ShadeUndertone = "Warm" | "Cool" | "Neutral"
export type ShadeDepth = "Fair" | "Light" | "Medium" | "Tan" | "Deep"

export interface ShadeInference {
    undertone: ShadeUndertone | null
    depth: ShadeDepth | null
}

export interface ShadeMatchResult {
    undertone: ShadeUndertone | null
    depth: ShadeDepth | null
    matchesUndertone: boolean
    matchesDepth: boolean
    label: string | null
}

const COOL_KEYWORDS = [
    "cool", "rose", "berry", "plum", "mauve", "pink", "ruby", "fuchsia",
    "crimson", "wine", "violet", "lilac", "magenta", "cherry", "burgundy", "icy",
]
const WARM_KEYWORDS = [
    "warm", "golden", "gold", "caramel", "honey", "peach", "coral", "terracotta",
    "bronze", "amber", "apricot", "copper", "cinnamon", "ochre", "sand", "brick", "rust",
]
const NEUTRAL_KEYWORDS = ["neutral", "nude", "beige", "taupe", "ivory", "buff", "natural"]

const DEPTH_RULES: Array<{ depth: ShadeDepth; keywords: string[] }> = [
    { depth: "Fair", keywords: ["fair", "porcelain", "alabaster", "ivory", "snow"] },
    { depth: "Light", keywords: ["light", "vanilla", "shell", "linen", "cream"] },
    { depth: "Medium", keywords: ["medium", "sand", "beige", "honey", "nude", "natural", "wheat"] },
    { depth: "Tan", keywords: ["tan", "caramel", "bronze", "amber", "terracotta", "toffee", "cinnamon"] },
    { depth: "Deep", keywords: ["deep", "mocha", "espresso", "cocoa", "chocolate", "dark", "ebony", "mahogany"] },
]

function parseHexRgb(hexCode?: string | null): { r: number; g: number; b: number } | null {
    if (!hexCode || typeof hexCode !== "string") return null
    const cleaned = hexCode.trim().replace(/^#/, "")
    if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null
    return {
        r: parseInt(cleaned.slice(0, 2), 16),
        g: parseInt(cleaned.slice(2, 4), 16),
        b: parseInt(cleaned.slice(4, 6), 16),
    }
}

export function inferShadeProfile(title?: string | null, hexCode?: string | null): ShadeInference {
    const lower = (title || "").toLowerCase()
    const rgb = parseHexRgb(hexCode)

    let undertone: ShadeUndertone | null = null
    if (COOL_KEYWORDS.some((kw) => lower.includes(kw))) {
        undertone = "Cool"
    } else if (WARM_KEYWORDS.some((kw) => lower.includes(kw))) {
        undertone = "Warm"
    } else if (NEUTRAL_KEYWORDS.some((kw) => lower.includes(kw))) {
        undertone = "Neutral"
    } else if (rgb) {
        const { r, g, b } = rgb
        if (b > r + 8 || (r > 130 && b > g + 15 && r - b < 55)) {
            undertone = "Cool"
        } else if (r - b >= 32 && g >= b) {
            undertone = "Warm"
        } else {
            undertone = "Neutral"
        }
    }

    let depth: ShadeDepth | null = null
    for (const rule of DEPTH_RULES) {
        if (rule.keywords.some((kw) => lower.includes(kw))) {
            depth = rule.depth
            break
        }
    }
    if (!depth && rgb) {
        const luminance = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b
        if (luminance >= 205) depth = "Fair"
        else if (luminance >= 170) depth = "Light"
        else if (luminance >= 125) depth = "Medium"
        else if (luminance >= 85) depth = "Tan"
        else depth = "Deep"
    }

    return { undertone, depth }
}

function parseSavedTone(skinTone?: string | null): { undertone: ShadeUndertone | null; depths: ShadeDepth[] } {
    if (!skinTone || typeof skinTone !== "string") return { undertone: null, depths: [] }
    const lower = skinTone.toLowerCase()

    let undertone: ShadeUndertone | null = null
    if (lower.includes("cool")) undertone = "Cool"
    else if (lower.includes("warm") || lower.includes("golden")) undertone = "Warm"
    else if (lower.includes("neutral")) undertone = "Neutral"

    const depths: ShadeDepth[] = []
    if (lower.includes("fair")) depths.push("Fair")
    if (lower.includes("light")) depths.push("Light")
    if (lower.includes("medium")) depths.push("Medium")
    if (lower.includes("tan")) depths.push("Tan")
    if (lower.includes("deep")) depths.push("Deep")

    return { undertone, depths }
}

export function matchShadeToSkinTone(
    title?: string | null,
    hexCode?: string | null,
    savedSkinTone?: string | null
): ShadeMatchResult {
    const { undertone, depth } = inferShadeProfile(title, hexCode)
    const userTone = parseSavedTone(savedSkinTone)
    if (!userTone.undertone) {
        return { undertone, depth, matchesUndertone: false, matchesDepth: false, label: null }
    }

    const matchesDepth = Boolean(depth && userTone.depths.includes(depth))
    const exactUndertone = Boolean(undertone && undertone === userTone.undertone)
    const neutralBridge = undertone === "Neutral" || userTone.undertone === "Neutral"
    const matchesUndertone = exactUndertone || Boolean(undertone && neutralBridge && matchesDepth)

    let label: string | null = null
    if (exactUndertone) {
        label = "Matches your undertone"
    } else if (matchesUndertone) {
        label = "Soft neutral match"
    }

    return { undertone, depth, matchesUndertone, matchesDepth, label }
}

export { SKIN_TONES, type SkinToneOption }
