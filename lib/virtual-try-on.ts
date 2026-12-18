export type TryOnZone = "lip" | "cheek" | "eye"
export type TryOnFinish = "matte" | "satin" | "gloss" | "sheer" | "shimmer"

export interface TryOnProfile {
    zone: TryOnZone
    finish: TryOnFinish
    defaultIntensity: number
}

export interface FaceLandmark {
    x: number
    y: number
    z?: number
}

export interface TryOnRenderOptions {
    width: number
    height: number
    landmarks: FaceLandmark[]
    zone: TryOnZone
    finish: TryOnFinish
    primaryHex: string
    intensity: number
    splitMode?: "single" | "before-after" | "compare"
    splitRatio?: number
    compareHex?: string | null
    mirrored?: boolean
}

const PLACEHOLDER_HEX = "#cbd5e1"
const HEX_6_RE = /^#[0-9a-f]{6}$/i
const HEX_3_RE = /^#[0-9a-f]{3}$/i

// Canonical MediaPipe FaceLandmarker 468/478 contour loops
export const OUTER_LIP_INDICES = [
    61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146,
] as const

export const INNER_LIP_INDICES = [
    78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95,
] as const

export const LEFT_UPPER_LID_INDICES = [
    33, 246, 161, 160, 159, 158, 157, 173, 133, 190, 56, 28, 27, 29, 30, 247, 226,
] as const

export const RIGHT_UPPER_LID_INDICES = [
    362, 398, 384, 385, 386, 387, 388, 466, 263, 446, 467, 260, 259, 257, 258, 286, 414,
] as const

const NON_COLOR_CATEGORIES = [
    "skincare",
    "cleansers",
    "serum",
    "sunscreen",
    "moisturiser",
    "sheet-mask",
    "face-mask",
    "brushes",
    "sponges",
    "remover",
    "mascara",
    "false-eyelashes",
    "lenses",
    "setting-spray",
    "face-primer",
]

const LIP_TOKENS = [
    "lipstick",
    "liquid-lipstick",
    "liquid lipstick",
    "lip-gloss",
    "lip gloss",
    "lip-tint",
    "lip tint",
    "lip stain",
    "lip-liner",
    "lip liner",
    "lip-balm",
    "lip balm",
    "lip oil",
    "lip creme",
    "lip cream",
    "lip butter",
    "lips",
]

const CHEEK_TOKENS = [
    "blush",
    "blusher",
    "cheek tint",
    "cheek",
    "bronzer",
    "contour",
    "highlighter",
    "illuminator",
]

const EYE_TOKENS = ["eye-shadow", "eye shadow", "eyeshadow", "kajal", "eyeliner"]

export function isValidTryOnHex(hex: string | null | undefined): boolean {
    if (!hex || typeof hex !== "string") return false
    const trimmed = hex.trim().toLowerCase()
    if (!trimmed || trimmed === PLACEHOLDER_HEX) return false
    return HEX_6_RE.test(trimmed) || HEX_3_RE.test(trimmed)
}

export function normalizeHex(hex: string): string {
    const clean = hex.trim()
    if (HEX_3_RE.test(clean)) {
        return (
            "#" +
            clean[1] +
            clean[1] +
            clean[2] +
            clean[2] +
            clean[3] +
            clean[3]
        ).toLowerCase()
    }
    return clean.toLowerCase()
}

export function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
    if (!isValidTryOnHex(hex)) return null
    const full = normalizeHex(hex).slice(1)
    return {
        r: parseInt(full.slice(0, 2), 16),
        g: parseInt(full.slice(2, 4), 16),
        b: parseInt(full.slice(4, 6), 16),
    }
}

export function inferTryOnFinish(text: string): { finish: TryOnFinish; defaultIntensity: number } {
    const lower = text.toLowerCase()
    if (/\b(gloss|lip oil|vinyl|plump|glaze|shine|lacquer)\b/.test(lower)) {
        return { finish: "gloss", defaultIntensity: 0.62 }
    }
    if (/\b(shimmer|metallic|glitter|highlighter|illuminator|pearl|frost|chrome)\b/.test(lower)) {
        return { finish: "shimmer", defaultIntensity: 0.65 }
    }
    if (/\b(sheer|tint|stain|balm|water|blur|serum)\b/.test(lower)) {
        return { finish: "sheer", defaultIntensity: 0.48 }
    }
    if (/\b(matte|velvet|liquid lipstick|powder|suede)\b/.test(lower)) {
        return { finish: "matte", defaultIntensity: 0.78 }
    }
    return { finish: "satin", defaultIntensity: 0.68 }
}

export function detectTryOnProfile(
    productName: string,
    categoryNamesOrSlugs: Array<string | null | undefined> = []
): TryOnProfile | null {
    const cats = categoryNamesOrSlugs
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .map((v) => v.toLowerCase().trim())
    const combinedText = `${productName.toLowerCase()} ${cats.join(" ")}`

    let zone: TryOnZone | null = null
    if (LIP_TOKENS.some((tok) => combinedText.includes(tok))) {
        zone = "lip"
    } else if (CHEEK_TOKENS.some((tok) => combinedText.includes(tok))) {
        zone = "cheek"
    } else if (EYE_TOKENS.some((tok) => combinedText.includes(tok))) {
        zone = "eye"
    }

    if (!zone) {
        if (cats.some((c) => NON_COLOR_CATEGORIES.some((skip) => c.includes(skip)))) {
            return null
        }
        return null
    }

    const { finish, defaultIntensity } = inferTryOnFinish(combinedText)
    const zoneIntensity =
        zone === "cheek" ? Math.min(defaultIntensity, 0.45) : zone === "eye" ? Math.min(defaultIntensity, 0.6) : defaultIntensity

    return { zone, finish, defaultIntensity: zoneIntensity }
}

function getLandmarkPoint(
    landmarks: FaceLandmark[],
    idx: number,
    width: number,
    height: number,
    mirrored: boolean
): { x: number; y: number } | null {
    const lm = landmarks[idx]
    if (!lm) return null
    const nx = mirrored ? 1 - lm.x : lm.x
    return { x: nx * width, y: lm.y * height }
}

function tracePolygon(
    ctx: CanvasRenderingContext2D,
    landmarks: FaceLandmark[],
    indices: readonly number[],
    width: number,
    height: number,
    mirrored: boolean
) {
    if (indices.length < 3) return
    const pts: { x: number; y: number }[] = []
    for (const idx of indices) {
        const pt = getLandmarkPoint(landmarks, idx, width, height, mirrored)
        if (pt) pts.push(pt)
    }
    if (pts.length < 3) return

    ctx.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1]
        const curr = pts[i]
        const mx = (prev.x + curr.x) / 2
        const my = (prev.y + curr.y) / 2
        ctx.quadraticCurveTo(prev.x, prev.y, mx, my)
    }
    const last = pts[pts.length - 1]
    ctx.quadraticCurveTo(last.x, last.y, pts[0].x, pts[0].y)
    ctx.closePath()
}

let offscreenMaskCanvas: HTMLCanvasElement | null = null
let offscreenPigmentCanvas: HTMLCanvasElement | null = null

function ensureCanvas(
    existing: HTMLCanvasElement | null,
    width: number,
    height: number
): HTMLCanvasElement {
    const c = existing || document.createElement("canvas")
    if (c.width !== width || c.height !== height) {
        c.width = width
        c.height = height
    }
    return c
}

function estimateAmbientExposure(
    ctx: CanvasRenderingContext2D,
    landmarks: FaceLandmark[],
    width: number,
    height: number,
    mirrored: boolean
): number {
    // Sample forehead/bridge landmarks to gauge room lighting without touching target makeup area
    const probeIndices = [10, 151, 9]
    let lumSum = 0
    let count = 0

    for (const idx of probeIndices) {
        const pt = getLandmarkPoint(landmarks, idx, width, height, mirrored)
        if (!pt) continue
        const px = Math.max(0, Math.min(width - 1, Math.round(pt.x)))
        const py = Math.max(0, Math.min(height - 1, Math.round(pt.y)))
        try {
            const pixel = ctx.getImageData(px, py, 1, 1).data
            const lum = (0.299 * pixel[0] + 0.587 * pixel[1] + 0.114 * pixel[2]) / 255
            lumSum += lum
            count++
        } catch {
            return 1
        }
    }

    if (count === 0) return 1
    const avgLum = lumSum / count
    // Gently adapt chroma weight for dim or bright scenes (bounded 0.78..1.18)
    return Math.max(0.78, Math.min(1.18, 0.72 + avgLum * 0.55))
}

function paintZoneMask(
    maskCtx: CanvasRenderingContext2D,
    landmarks: FaceLandmark[],
    zone: TryOnZone,
    width: number,
    height: number,
    mirrored: boolean,
    faceScale: number
) {
    maskCtx.clearRect(0, 0, width, height)
    maskCtx.save()

    if (zone === "lip") {
        const blurPx = Math.max(1.2, Math.min(4.5, faceScale * 0.012))
        maskCtx.filter = `blur(${blurPx.toFixed(1)}px)`
        maskCtx.beginPath()
        tracePolygon(maskCtx, landmarks, OUTER_LIP_INDICES, width, height, mirrored)
        tracePolygon(maskCtx, landmarks, INNER_LIP_INDICES, width, height, mirrored)
        maskCtx.fillStyle = "#ffffff"
        maskCtx.fill("evenodd")
    } else if (zone === "cheek") {
        const drawCheekBlob = (centerIndices: number[], anchorIdx: number) => {
            let cx = 0
            let cy = 0
            let valid = 0
            for (const idx of centerIndices) {
                const pt = getLandmarkPoint(landmarks, idx, width, height, mirrored)
                if (pt) {
                    cx += pt.x
                    cy += pt.y
                    valid++
                }
            }
            const anchor = getLandmarkPoint(landmarks, anchorIdx, width, height, mirrored)
            if (valid === 0) return
            cx /= valid
            cy /= valid

            const radiusX = Math.max(18, faceScale * 0.145)
            const radiusY = Math.max(14, faceScale * 0.105)
            const angle = anchor ? Math.atan2(cy - anchor.y, cx - anchor.x) : 0

            maskCtx.save()
            maskCtx.translate(cx, cy)
            maskCtx.rotate(angle * 0.45)
            maskCtx.scale(1, radiusY / radiusX)
            const grad = maskCtx.createRadialGradient(0, 0, radiusX * 0.12, 0, 0, radiusX)
            grad.addColorStop(0, "rgba(255,255,255,0.95)")
            grad.addColorStop(0.55, "rgba(255,255,255,0.45)")
            grad.addColorStop(1, "rgba(255,255,255,0)")
            maskCtx.fillStyle = grad
            maskCtx.beginPath()
            maskCtx.arc(0, 0, radiusX, 0, Math.PI * 2)
            maskCtx.fill()
            maskCtx.restore()
        }

        drawCheekBlob([50, 123, 205], 116)
        drawCheekBlob([280, 352, 425], 345)
    } else if (zone === "eye") {
        const blurPx = Math.max(2.5, Math.min(7, faceScale * 0.022))
        maskCtx.filter = `blur(${blurPx.toFixed(1)}px)`
        maskCtx.fillStyle = "#ffffff"
        maskCtx.beginPath()
        tracePolygon(maskCtx, landmarks, LEFT_UPPER_LID_INDICES, width, height, mirrored)
        maskCtx.fill()
        maskCtx.beginPath()
        tracePolygon(maskCtx, landmarks, RIGHT_UPPER_LID_INDICES, width, height, mirrored)
        maskCtx.fill()
    }

    maskCtx.restore()
}

function applyPigmentPass(
    targetCtx: CanvasRenderingContext2D,
    maskCanvas: HTMLCanvasElement,
    pigmentCanvas: HTMLCanvasElement,
    hex: string,
    zone: TryOnZone,
    finish: TryOnFinish,
    intensity: number,
    exposureFactor: number,
    clipBounds: { x: number; y: number; w: number; h: number }
) {
    const rgb = parseHexRgb(hex)
    if (!rgb) return

    const { width, height } = targetCtx.canvas
    const pigCtx = pigmentCanvas.getContext("2d")
    if (!pigCtx) return

    pigCtx.clearRect(0, 0, width, height)
    pigCtx.save()
    pigCtx.drawImage(maskCanvas, 0, 0)
    pigCtx.globalCompositeOperation = "source-in"
    pigCtx.fillStyle = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
    pigCtx.fillRect(0, 0, width, height)
    pigCtx.restore()

    const clamped = Math.max(0.1, Math.min(1, intensity))
    const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255
    const chromaBoost = luminance > 0.55 ? 0.22 : 0.12

    targetCtx.save()
    targetCtx.beginPath()
    targetCtx.rect(clipBounds.x, clipBounds.y, clipBounds.w, clipBounds.h)
    targetCtx.clip()

    // 1. Multiply pass: adds authentic pigment depth while retaining lip creases & skin pores
    const multiplyAlpha = Math.min(0.9, clamped * (zone === "lip" ? 0.72 : 0.55) * exposureFactor)
    targetCtx.globalCompositeOperation = "multiply"
    targetCtx.globalAlpha = multiplyAlpha
    targetCtx.drawImage(pigmentCanvas, 0, 0)

    // 2. Color + soft-light chroma pass: keeps light/bright corals & nudes accurate on natural skin
    targetCtx.globalCompositeOperation = "color"
    targetCtx.globalAlpha = Math.min(0.85, clamped * (0.48 + chromaBoost))
    targetCtx.drawImage(pigmentCanvas, 0, 0)

    if (finish === "matte" || finish === "satin") {
        targetCtx.globalCompositeOperation = "soft-light"
        targetCtx.globalAlpha = Math.min(0.45, clamped * 0.35)
        targetCtx.drawImage(pigmentCanvas, 0, 0)
    }

    targetCtx.restore()
}

function drawSpecularHighlights(
    targetCtx: CanvasRenderingContext2D,
    landmarks: FaceLandmark[],
    zone: TryOnZone,
    finish: TryOnFinish,
    intensity: number,
    width: number,
    height: number,
    mirrored: boolean,
    faceScale: number,
    clipBounds: { x: number; y: number; w: number; h: number }
) {
    if (finish !== "gloss" && finish !== "shimmer") return
    if (zone !== "lip") return

    const leftInner = getLandmarkPoint(landmarks, 87, width, height, mirrored)
    const centerInner = getLandmarkPoint(landmarks, 14, width, height, mirrored)
    const rightInner = getLandmarkPoint(landmarks, 317, width, height, mirrored)
    const centerOuter = getLandmarkPoint(landmarks, 17, width, height, mirrored)
    if (!leftInner || !centerInner || !rightInner || !centerOuter) return

    const shineY = (centerInner.y + centerOuter.y) * 0.5
    const shineWidth = Math.hypot(rightInner.x - leftInner.x, rightInner.y - leftInner.y) * 0.75
    const shineHeight = Math.max(2, Math.abs(centerOuter.y - centerInner.y) * 0.28)

    targetCtx.save()
    targetCtx.beginPath()
    targetCtx.rect(clipBounds.x, clipBounds.y, clipBounds.w, clipBounds.h)
    targetCtx.clip()

    targetCtx.globalCompositeOperation = "screen"
    targetCtx.filter = `blur(${Math.max(1.5, faceScale * 0.012).toFixed(1)}px)`
    targetCtx.fillStyle =
        finish === "gloss"
            ? `rgba(255, 255, 255, ${(0.28 + intensity * 0.22).toFixed(2)})`
            : `rgba(255, 245, 250, ${(0.18 + intensity * 0.16).toFixed(2)})`

    targetCtx.beginPath()
    targetCtx.ellipse(centerInner.x, shineY, Math.max(4, shineWidth * 0.45), shineHeight, 0, 0, Math.PI * 2)
    targetCtx.fill()
    targetCtx.restore()
}

export function renderTryOnOverlay(
    targetCtx: CanvasRenderingContext2D,
    options: TryOnRenderOptions
) {
    const {
        width,
        height,
        landmarks,
        zone,
        finish,
        primaryHex,
        intensity,
        splitMode = "single",
        splitRatio = 0.5,
        compareHex = null,
        mirrored = false,
    } = options

    if (!landmarks || landmarks.length < 450 || width <= 0 || height <= 0) return

    const leftEye = getLandmarkPoint(landmarks, 33, width, height, mirrored)
    const rightEye = getLandmarkPoint(landmarks, 263, width, height, mirrored)
    const faceScale =
        leftEye && rightEye
            ? Math.max(60, Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y) * 2.2)
            : Math.min(width, height) * 0.4

    offscreenMaskCanvas = ensureCanvas(offscreenMaskCanvas, width, height)
    offscreenPigmentCanvas = ensureCanvas(offscreenPigmentCanvas, width, height)

    const maskCtx = offscreenMaskCanvas.getContext("2d")
    if (!maskCtx) return

    const exposureFactor = estimateAmbientExposure(targetCtx, landmarks, width, height, mirrored)
    paintZoneMask(maskCtx, landmarks, zone, width, height, mirrored, faceScale)

    if (splitMode === "compare" && compareHex && isValidTryOnHex(compareHex)) {
        const noseTip = getLandmarkPoint(landmarks, 1, width, height, mirrored)
        const midX = Math.round(noseTip ? noseTip.x : width * 0.5)

        const leftClip = { x: 0, y: 0, w: midX, h: height }
        const rightClip = { x: midX, y: 0, w: width - midX, h: height }

        applyPigmentPass(
            targetCtx,
            offscreenMaskCanvas,
            offscreenPigmentCanvas,
            primaryHex,
            zone,
            finish,
            intensity,
            exposureFactor,
            leftClip
        )
        drawSpecularHighlights(targetCtx, landmarks, zone, finish, intensity, width, height, mirrored, faceScale, leftClip)

        applyPigmentPass(
            targetCtx,
            offscreenMaskCanvas,
            offscreenPigmentCanvas,
            compareHex,
            zone,
            finish,
            intensity,
            exposureFactor,
            rightClip
        )
        drawSpecularHighlights(targetCtx, landmarks, zone, finish, intensity, width, height, mirrored, faceScale, rightClip)
        return
    }

    const startX =
        splitMode === "before-after"
            ? Math.max(0, Math.min(width, Math.round(width * splitRatio)))
            : 0
    const clip = { x: startX, y: 0, w: width - startX, h: height }

    if (clip.w <= 0) return

    applyPigmentPass(
        targetCtx,
        offscreenMaskCanvas,
        offscreenPigmentCanvas,
        primaryHex,
        zone,
        finish,
        intensity,
        exposureFactor,
        clip
    )
    drawSpecularHighlights(targetCtx, landmarks, zone, finish, intensity, width, height, mirrored, faceScale, clip)
}
