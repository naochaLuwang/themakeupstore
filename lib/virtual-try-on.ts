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
    opacity?: number
}

export interface LandmarkFilterOptions {
    minCutoff?: number
    beta?: number
    dCutoff?: number
    coastMs?: number
}

export interface LandmarkFilterResult {
    landmarks: FaceLandmark[] | null
    opacity: number
    detected: boolean
}

function smoothingFactor(dt: number, cutoffHz: number): number {
    const r = 2 * Math.PI * cutoffHz * dt
    return r / (r + 1)
}

/**
 * Adaptive 1-Euro landmark filter normalized to face scale with damped coasting
 * on brief detection dropouts so live makeup stays rock-steady when still yet
 * locked without lag during fast smiles or head turns.
 */
export class LandmarkPhysicsFilter {
    private readonly minCutoff: number
    private readonly beta: number
    private readonly dCutoff: number
    private readonly coastMs: number
    private prevPos: FaceLandmark[] | null = null
    private prevVel: { x: number; y: number; z: number }[] = []
    private lastTimestampMs = 0
    private missStartedAt: number | null = null

    constructor(options: LandmarkFilterOptions = {}) {
        this.minCutoff = options.minCutoff ?? 2.0
        this.beta = options.beta ?? 35.0
        this.dCutoff = options.dCutoff ?? 8.0
        this.coastMs = options.coastMs ?? 90
    }

    reset() {
        this.prevPos = null
        this.prevVel = []
        this.lastTimestampMs = 0
        this.missStartedAt = null
    }

    update(raw: FaceLandmark[] | null | undefined, timestampMs: number): LandmarkFilterResult {
        if (raw && raw.length >= 450) {
            this.missStartedAt = null
            if (!this.prevPos || this.prevPos.length !== raw.length || this.lastTimestampMs === 0) {
                this.prevPos = raw.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z ?? 0 }))
                this.prevVel = raw.map(() => ({ x: 0, y: 0, z: 0 }))
                this.lastTimestampMs = timestampMs
                return { landmarks: this.prevPos, opacity: 1, detected: true }
            }

            const dt = Math.max(1 / 120, Math.min(0.08, (timestampMs - this.lastTimestampMs) / 1000))
            this.lastTimestampMs = timestampMs

            const leftEye = raw[33]
            const rightEye = raw[263]
            const faceScaleNorm =
                leftEye && rightEye
                    ? Math.max(0.05, Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y))
                    : 0.15

            const alphaD = smoothingFactor(dt, this.dCutoff)
            const nextPos: FaceLandmark[] = new Array(raw.length)
            const nextVel: { x: number; y: number; z: number }[] = new Array(raw.length)

            for (let i = 0; i < raw.length; i++) {
                const curr = raw[i]
                const prev = this.prevPos[i]
                const prevV = this.prevVel[i]
                const currZ = curr.z ?? 0
                const prevZ = prev.z ?? 0

                const dx = (curr.x - prev.x) / dt
                const dy = (curr.y - prev.y) / dt
                const dz = (currZ - prevZ) / dt

                const edx = prevV.x + (dx - prevV.x) * alphaD
                const edy = prevV.y + (dy - prevV.y) * alphaD
                const edz = prevV.z + (dz - prevV.z) * alphaD

                const speed = Math.hypot(edx, edy) / faceScaleNorm
                const cutoff = this.minCutoff + this.beta * speed
                const alpha = smoothingFactor(dt, cutoff)

                nextPos[i] = {
                    x: prev.x + (curr.x - prev.x) * alpha,
                    y: prev.y + (curr.y - prev.y) * alpha,
                    z: prevZ + (currZ - prevZ) * alpha,
                }
                nextVel[i] = { x: edx, y: edy, z: edz }
            }

            this.prevPos = nextPos
            this.prevVel = nextVel
            return { landmarks: nextPos, opacity: 1, detected: true }
        }

        // Brief tracking loss (e.g. fast turn or motion blur): gently coast and fade instead of snapping off
        if (!this.prevPos) {
            return { landmarks: null, opacity: 0, detected: false }
        }

        if (this.missStartedAt === null) {
            this.missStartedAt = timestampMs
        }
        const elapsed = Math.max(0, timestampMs - this.missStartedAt)
        if (elapsed >= this.coastMs) {
            this.reset()
            return { landmarks: null, opacity: 0, detected: false }
        }

        const dt = Math.max(1 / 120, Math.min(0.05, (timestampMs - this.lastTimestampMs) / 1000))
        this.lastTimestampMs = timestampMs
        void dt
        const opacity = Math.max(0, 1 - elapsed / this.coastMs)

        // Hold last steady pose gently during brief drops without extrapolating overshoot
        return { landmarks: this.prevPos, opacity, detected: true }
    }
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

    const n = pts.length
    ctx.moveTo(pts[0].x, pts[0].y)
    if (typeof ctx.bezierCurveTo === "function") {
        // Closed Catmull-Rom spline passing directly through every landmark vertex (zero inward corner shrink)
        const tension = 0.45
        for (let i = 0; i < n; i++) {
            const p0 = pts[(i - 1 + n) % n]
            const p1 = pts[i]
            const p2 = pts[(i + 1) % n]
            const p3 = pts[(i + 2) % n]

            const cp1x = p1.x + ((p2.x - p0.x) * tension) / 3
            const cp1y = p1.y + ((p2.y - p0.y) * tension) / 3
            const cp2x = p2.x - ((p3.x - p1.x) * tension) / 3
            const cp2y = p2.y - ((p3.y - p1.y) * tension) / 3

            ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y)
        }
    } else {
        for (let i = 1; i < n; i++) {
            const prev = pts[i - 1]
            const curr = pts[i]
            const mx = (prev.x + curr.x) / 2
            const my = (prev.y + curr.y) / 2
            ctx.quadraticCurveTo(prev.x, prev.y, mx, my)
        }
        const last = pts[n - 1]
        ctx.quadraticCurveTo(last.x, last.y, pts[0].x, pts[0].y)
    }
    ctx.closePath()
}

let offscreenMaskCanvas: HTMLCanvasElement | null = null
let offscreenPigmentCanvas: HTMLCanvasElement | null = null
let smoothedExposureEma: number | null = null
let smoothedLipLumEma: number | null = null
let lightingFrameCounter = 0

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

interface FacePose {
    faceScale: number
    rollAngle: number
    yaw: number
    noseX: number
}

function computeFacePose(
    landmarks: FaceLandmark[],
    width: number,
    height: number,
    mirrored: boolean
): FacePose {
    const leftEyeRaw = getLandmarkPoint(landmarks, 33, width, height, mirrored)
    const rightEyeRaw = getLandmarkPoint(landmarks, 263, width, height, mirrored)
    const nose = getLandmarkPoint(landmarks, 1, width, height, mirrored)
    const leftEdge = getLandmarkPoint(landmarks, 234, width, height, mirrored)
    const rightEdge = getLandmarkPoint(landmarks, 454, width, height, mirrored)

    let faceScale = Math.min(width, height) * 0.4
    let rollAngle = 0
    if (leftEyeRaw && rightEyeRaw) {
        const screenLeft = leftEyeRaw.x <= rightEyeRaw.x ? leftEyeRaw : rightEyeRaw
        const screenRight = leftEyeRaw.x <= rightEyeRaw.x ? rightEyeRaw : leftEyeRaw
        const eyeDist = Math.hypot(screenRight.x - screenLeft.x, screenRight.y - screenLeft.y)
        faceScale = Math.max(60, eyeDist * 2.2)
        rollAngle = Math.atan2(screenRight.y - screenLeft.y, screenRight.x - screenLeft.x)
    }

    const noseX = nose ? nose.x : width * 0.5
    let yaw = 0
    if (nose && leftEdge && rightEdge) {
        const minX = Math.min(leftEdge.x, rightEdge.x)
        const maxX = Math.max(leftEdge.x, rightEdge.x)
        const midX = (minX + maxX) * 0.5
        const halfW = Math.max(12, (maxX - minX) * 0.5)
        yaw = Math.max(-0.85, Math.min(0.85, (nose.x - midX) / halfW))
    }

    return { faceScale, rollAngle, yaw, noseX }
}

function sampleIndicesLuminance(
    ctx: CanvasRenderingContext2D,
    landmarks: FaceLandmark[],
    indices: readonly number[],
    width: number,
    height: number,
    mirrored: boolean
): number | null {
    let lumSum = 0
    let count = 0

    for (const idx of indices) {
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
            return null
        }
    }

    return count > 0 ? lumSum / count : null
}

function estimateSceneLighting(
    getCtx: () => CanvasRenderingContext2D,
    landmarks: FaceLandmark[],
    width: number,
    height: number,
    mirrored: boolean
): { exposureFactor: number; lipLuminance: number } {
    // Sample every 16 frames to avoid synchronous GPU->CPU getImageData stalls on mobile live video
    const shouldSample = smoothedExposureEma === null || lightingFrameCounter % 16 === 0
    lightingFrameCounter = (lightingFrameCounter + 1) % 1024

    if (shouldSample) {
        const ctx = getCtx()
        const skinAvg = sampleIndicesLuminance(ctx, landmarks, [10, 151, 9, 50, 280], width, height, mirrored)
        const rawExposure =
            skinAvg !== null ? Math.max(0.78, Math.min(1.18, 0.72 + skinAvg * 0.55)) : 1
        smoothedExposureEma =
            smoothedExposureEma === null ? rawExposure : smoothedExposureEma + (rawExposure - smoothedExposureEma) * 0.35

        const rawLipLum = sampleIndicesLuminance(ctx, landmarks, [13, 14, 17, 0], width, height, mirrored) ?? 0.45
        smoothedLipLumEma =
            smoothedLipLumEma === null ? rawLipLum : smoothedLipLumEma + (rawLipLum - smoothedLipLumEma) * 0.3
    }

    return {
        exposureFactor: smoothedExposureEma ?? 1,
        lipLuminance: smoothedLipLumEma ?? 0.45,
    }
}

function paintZoneMask(
    maskCtx: CanvasRenderingContext2D,
    landmarks: FaceLandmark[],
    zone: TryOnZone,
    width: number,
    height: number,
    mirrored: boolean,
    pose: FacePose
): { isMouthClosed: boolean } {
    const { faceScale, yaw, noseX } = pose
    maskCtx.clearRect(0, 0, width, height)
    maskCtx.save()

    let isMouthClosed = false

    if (zone === "lip") {
        const outerTop = getLandmarkPoint(landmarks, 0, width, height, mirrored)
        const outerBottom = getLandmarkPoint(landmarks, 17, width, height, mirrored)
        const innerTop = getLandmarkPoint(landmarks, 13, width, height, mirrored)
        const innerBottom = getLandmarkPoint(landmarks, 14, width, height, mirrored)

        const outerH = outerTop && outerBottom ? Math.max(4, outerBottom.y - outerTop.y) : faceScale * 0.14
        const innerGap = innerTop && innerBottom ? Math.max(0, innerBottom.y - innerTop.y) : 0
        isMouthClosed = innerGap / outerH < 0.085

        const blurPx = Math.max(0.6, Math.min(2.3, faceScale * 0.0055))
        maskCtx.filter = `blur(${blurPx.toFixed(1)}px)`
        maskCtx.beginPath()
        tracePolygon(maskCtx, landmarks, OUTER_LIP_INDICES, width, height, mirrored)
        maskCtx.fillStyle = "#ffffff"
        if (isMouthClosed) {
            maskCtx.fill("nonzero")
        } else {
            tracePolygon(maskCtx, landmarks, INNER_LIP_INDICES, width, height, mirrored)
            maskCtx.fill("evenodd")
        }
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

            // 3D yaw foreshortening: receding cheek narrows horizontally and tucks inward
            const sideSign = cx >= noseX ? 1 : -1
            const foreshorten = Math.max(0.38, 1 - Math.max(0, sideSign * yaw) * 0.58)
            cx -= (cx - noseX) * (1 - foreshorten) * 0.22

            const radiusX = Math.max(16, faceScale * 0.145 * foreshorten)
            const radiusY = Math.max(14, faceScale * 0.105)
            const angle = anchor ? Math.atan2(cy - anchor.y, cx - anchor.x) : 0

            maskCtx.save()
            maskCtx.translate(cx, cy)
            maskCtx.rotate(angle * 0.45)
            maskCtx.scale(1, radiusY / radiusX)
            const grad = maskCtx.createRadialGradient(0, 0, radiusX * 0.12, 0, 0, radiusX)
            grad.addColorStop(0, "rgba(255,255,255,0.92)")
            grad.addColorStop(0.55, "rgba(255,255,255,0.42)")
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
        const blurPx = Math.max(2.2, Math.min(6.5, faceScale * 0.019))
        maskCtx.filter = `blur(${blurPx.toFixed(1)}px)`

        const fillLid = (indices: readonly number[], topIdx: number, lashIdx: number) => {
            const topPt = getLandmarkPoint(landmarks, topIdx, width, height, mirrored)
            const lashPt = getLandmarkPoint(landmarks, lashIdx, width, height, mirrored)
            if (
                topPt &&
                lashPt &&
                typeof maskCtx.createLinearGradient === "function" &&
                Math.abs(lashPt.y - topPt.y) > 2
            ) {
                const grad = maskCtx.createLinearGradient(0, topPt.y, 0, lashPt.y)
                grad.addColorStop(0, "rgba(255,255,255,0.22)")
                grad.addColorStop(0.6, "rgba(255,255,255,0.85)")
                grad.addColorStop(1, "rgba(255,255,255,1)")
                maskCtx.fillStyle = grad
            } else {
                maskCtx.fillStyle = "#ffffff"
            }
            maskCtx.beginPath()
            tracePolygon(maskCtx, landmarks, indices, width, height, mirrored)
            maskCtx.fill("nonzero")
        }

        fillLid(LEFT_UPPER_LID_INDICES, 27, 159)
        fillLid(RIGHT_UPPER_LID_INDICES, 257, 386)
    }

    maskCtx.restore()
    return { isMouthClosed }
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
    lipLuminance: number,
    opacity: number,
    clipBounds: { x: number; y: number; w: number; h: number }
) {
    const rgb = parseHexRgb(hex)
    if (!rgb || opacity <= 0.01) return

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
    const shadeLuminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255
    const chromaBoost = shadeLuminance > 0.55 ? 0.24 : 0.12

    targetCtx.save()
    targetCtx.beginPath()
    targetCtx.rect(clipBounds.x, clipBounds.y, clipBounds.w, clipBounds.h)
    targetCtx.clip()

    // 0. Adaptive sheer coverage veil when light nudes/pastels sit over deeper natural lips
    if (zone === "lip" && shadeLuminance > lipLuminance + 0.06 && finish !== "sheer") {
        const lift = Math.min(0.24, (shadeLuminance - lipLuminance) * 0.45)
        targetCtx.globalCompositeOperation = "source-over"
        targetCtx.globalAlpha = lift * clamped * opacity
        targetCtx.drawImage(pigmentCanvas, 0, 0)
    }

    // 1. Multiply pass: adds authentic pigment depth while retaining lip creases & skin pores
    const finishMultiplyBias = finish === "matte" ? 1.06 : finish === "sheer" ? 0.72 : 1
    const multiplyAlpha = Math.min(
        0.92,
        clamped * (zone === "lip" ? 0.72 : 0.55) * exposureFactor * finishMultiplyBias * opacity
    )
    targetCtx.globalCompositeOperation = "multiply"
    targetCtx.globalAlpha = multiplyAlpha
    targetCtx.drawImage(pigmentCanvas, 0, 0)

    // 2. Color pass: locks accurate undertone across warm/cool skin tones
    targetCtx.globalCompositeOperation = "color"
    targetCtx.globalAlpha = Math.min(0.86, clamped * (0.48 + chromaBoost) * opacity)
    targetCtx.drawImage(pigmentCanvas, 0, 0)

    // 3. Soft-light integration: velvety texture for matte/satin, delicate tint meld otherwise
    const softLightWeight = finish === "matte" ? 0.38 : finish === "satin" ? 0.32 : 0.14
    targetCtx.globalCompositeOperation = "soft-light"
    targetCtx.globalAlpha = Math.min(0.45, clamped * softLightWeight * opacity)
    targetCtx.drawImage(pigmentCanvas, 0, 0)

    targetCtx.restore()
}

function drawLipDepthAndSpeculars(
    targetCtx: CanvasRenderingContext2D,
    landmarks: FaceLandmark[],
    zone: TryOnZone,
    finish: TryOnFinish,
    intensity: number,
    width: number,
    height: number,
    mirrored: boolean,
    pose: FacePose,
    isMouthClosed: boolean,
    opacity: number,
    clipBounds: { x: number; y: number; w: number; h: number }
) {
    if (opacity <= 0.01) return
    const { faceScale, rollAngle } = pose

    if (zone === "lip") {
        const leftInner = getLandmarkPoint(landmarks, 87, width, height, mirrored)
        const centerInner = getLandmarkPoint(landmarks, 14, width, height, mirrored)
        const centerUpperInner = getLandmarkPoint(landmarks, 13, width, height, mirrored)
        const rightInner = getLandmarkPoint(landmarks, 317, width, height, mirrored)
        const centerOuter = getLandmarkPoint(landmarks, 17, width, height, mirrored)
        if (!leftInner || !centerInner || !rightInner || !centerOuter) return

        targetCtx.save()
        targetCtx.beginPath()
        targetCtx.rect(clipBounds.x, clipBounds.y, clipBounds.w, clipBounds.h)
        targetCtx.clip()

        // Subtle lip parting seam AO when mouth is closed so top/bottom lips keep 3D definition
        if (isMouthClosed && centerUpperInner) {
            const seamX = (centerUpperInner.x + centerInner.x) * 0.5
            const seamY = (centerUpperInner.y + centerInner.y) * 0.5
            const seamW = Math.hypot(rightInner.x - leftInner.x, rightInner.y - leftInner.y) * 0.42
            const seamH = Math.max(1.2, faceScale * 0.008)
            targetCtx.save()
            targetCtx.translate(seamX, seamY)
            targetCtx.rotate(rollAngle)
            targetCtx.globalCompositeOperation = "multiply"
            targetCtx.filter = `blur(${Math.max(1, faceScale * 0.008).toFixed(1)}px)`
            targetCtx.fillStyle = `rgba(38, 12, 18, ${(0.18 * intensity * opacity).toFixed(2)})`
            targetCtx.beginPath()
            targetCtx.ellipse(0, 0, Math.max(6, seamW), seamH, 0, 0, Math.PI * 2)
            targetCtx.fill()
            targetCtx.restore()
        }

        // Subtle hydrated gloss sheen clipped strictly inside the lip mask (no artificial white blobs on matte/satin)
        if (finish === "gloss" && offscreenMaskCanvas && offscreenPigmentCanvas) {
            const pigCtx = offscreenPigmentCanvas.getContext("2d")
            if (pigCtx) {
                const shineY = (centerInner.y + centerOuter.y) * 0.48
                const shineWidth = Math.hypot(rightInner.x - leftInner.x, rightInner.y - leftInner.y) * 0.65
                const shineHeight = Math.max(1.5, Math.abs(centerOuter.y - centerInner.y) * 0.22)

                pigCtx.clearRect(0, 0, width, height)
                pigCtx.save()
                pigCtx.translate(centerInner.x, shineY)
                pigCtx.rotate(rollAngle)
                pigCtx.filter = `blur(${Math.max(1.6, faceScale * 0.012).toFixed(1)}px)`
                pigCtx.fillStyle = `rgba(255, 250, 252, ${((0.08 + intensity * 0.08) * opacity).toFixed(2)})`
                pigCtx.beginPath()
                pigCtx.ellipse(0, 0, Math.max(4, shineWidth * 0.42), shineHeight, 0, 0, Math.PI * 2)
                pigCtx.fill()
                pigCtx.restore()

                // Mask highlight strictly to lip boundaries so teeth/skin stay untouched
                pigCtx.save()
                pigCtx.globalCompositeOperation = "destination-in"
                pigCtx.drawImage(offscreenMaskCanvas, 0, 0)
                pigCtx.restore()

                targetCtx.globalCompositeOperation = "screen"
                targetCtx.drawImage(offscreenPigmentCanvas, 0, 0)
            }
        }

        targetCtx.restore()
    }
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
        opacity = 1,
    } = options

    if (!landmarks || landmarks.length < 450 || width <= 0 || height <= 0 || opacity <= 0.01) return

    const pose = computeFacePose(landmarks, width, height, mirrored)

    offscreenMaskCanvas = ensureCanvas(offscreenMaskCanvas, width, height)
    offscreenPigmentCanvas = ensureCanvas(offscreenPigmentCanvas, width, height)

    const maskCtx = offscreenMaskCanvas.getContext("2d")
    if (!maskCtx) return

    const { exposureFactor, lipLuminance } = estimateSceneLighting(() => targetCtx, landmarks, width, height, mirrored)
    const { isMouthClosed } = paintZoneMask(maskCtx, landmarks, zone, width, height, mirrored, pose)

    if (splitMode === "compare" && compareHex && isValidTryOnHex(compareHex)) {
        const midX = Math.round(pose.noseX)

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
            lipLuminance,
            opacity,
            leftClip
        )
        drawLipDepthAndSpeculars(
            targetCtx,
            landmarks,
            zone,
            finish,
            intensity,
            width,
            height,
            mirrored,
            pose,
            isMouthClosed,
            opacity,
            leftClip
        )

        applyPigmentPass(
            targetCtx,
            offscreenMaskCanvas,
            offscreenPigmentCanvas,
            compareHex,
            zone,
            finish,
            intensity,
            exposureFactor,
            lipLuminance,
            opacity,
            rightClip
        )
        drawLipDepthAndSpeculars(
            targetCtx,
            landmarks,
            zone,
            finish,
            intensity,
            width,
            height,
            mirrored,
            pose,
            isMouthClosed,
            opacity,
            rightClip
        )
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
        lipLuminance,
        opacity,
        clip
    )
    drawLipDepthAndSpeculars(
        targetCtx,
        landmarks,
        zone,
        finish,
        intensity,
        width,
        height,
        mirrored,
        pose,
        isMouthClosed,
        opacity,
        clip
    )
}

// ---- GPU path: the same effects expressed as per-pixel parameters for lib/try-on-gl.ts ----

export interface TryOnGLColor {
    rgb: [number, number, number] // 0..1
    veil: number // source-over lift (lip, light shades)
    multiply: number
    color: number
    softLight: number
}

export interface TryOnGLEllipse {
    on: boolean
    cx: number
    cy: number
    axisX: number // cos(roll)
    axisY: number // sin(roll)
    rx: number
    ry: number
    alpha: number
    soft: number // blur radius in px
}

export interface TryOnGLParams {
    mode: 0 | 1 | 2 // 0 single, 1 before/after split, 2 compare
    splitX: number
    colorA: TryOnGLColor
    colorB: TryOnGLColor
    seam: TryOnGLEllipse
    gloss: TryOnGLEllipse
}

/** Pigment strengths; mirrors the globalAlpha values in applyPigmentPass. */
export function pigmentStrengths(
    hex: string,
    zone: TryOnZone,
    finish: TryOnFinish,
    intensity: number,
    exposureFactor: number,
    lipLuminance: number,
    opacity: number
): TryOnGLColor | null {
    const rgb = parseHexRgb(hex)
    if (!rgb || opacity <= 0.01) return null
    const clamped = Math.max(0.1, Math.min(1, intensity))
    const shadeLuminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255
    const chromaBoost = shadeLuminance > 0.55 ? 0.24 : 0.12
    const veil =
        zone === "lip" && shadeLuminance > lipLuminance + 0.06 && finish !== "sheer"
            ? Math.min(0.24, (shadeLuminance - lipLuminance) * 0.45) * clamped * opacity
            : 0
    const multiplyBias = finish === "matte" ? 1.06 : finish === "sheer" ? 0.72 : 1
    const multiply = Math.min(
        0.92,
        clamped * (zone === "lip" ? 0.72 : 0.55) * exposureFactor * multiplyBias * opacity
    )
    const color = Math.min(0.86, clamped * (0.48 + chromaBoost) * opacity)
    const softWeight = finish === "matte" ? 0.38 : finish === "satin" ? 0.32 : 0.14
    const softLight = Math.min(0.45, clamped * softWeight * opacity)
    return { rgb: [rgb.r / 255, rgb.g / 255, rgb.b / 255], veil, multiply, color, softLight }
}

/** Builds GPU params for one live frame. Paints the zone mask into maskCanvas (2D, low-res). */
export function buildTryOnGLParams(
    options: TryOnRenderOptions,
    maskCanvas: HTMLCanvasElement,
    getSampleCtx: () => CanvasRenderingContext2D
): TryOnGLParams | null {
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
        opacity = 1,
    } = options

    if (!landmarks || landmarks.length < 450 || width <= 0 || height <= 0 || opacity <= 0.01) return null
    const maskCtx = (() => {
        if (maskCanvas.width !== width || maskCanvas.height !== height) {
            maskCanvas.width = width
            maskCanvas.height = height
        }
        return maskCanvas.getContext("2d")
    })()
    if (!maskCtx) return null

    const pose = computeFacePose(landmarks, width, height, mirrored)
    const { exposureFactor, lipLuminance } = estimateSceneLighting(getSampleCtx, landmarks, width, height, mirrored)
    const { isMouthClosed } = paintZoneMask(maskCtx, landmarks, zone, width, height, mirrored, pose)

    const colorA = pigmentStrengths(primaryHex, zone, finish, intensity, exposureFactor, lipLuminance, opacity)
    if (!colorA) return null
    const colorB =
        splitMode === "compare" && compareHex && isValidTryOnHex(compareHex)
            ? pigmentStrengths(compareHex, zone, finish, intensity, exposureFactor, lipLuminance, opacity)
            : null
    const mode: 0 | 1 | 2 = colorB ? 2 : splitMode === "before-after" ? 1 : 0
    const splitX =
        mode === 2
            ? Math.round(pose.noseX)
            : mode === 1
              ? Math.max(0, Math.min(width, Math.round(width * splitRatio)))
              : 0

    const off: TryOnGLEllipse = { on: false, cx: 0, cy: 0, axisX: 1, axisY: 0, rx: 1, ry: 1, alpha: 0, soft: 1 }
    let seam = off
    let gloss = off
    if (zone === "lip") {
        const leftInner = getLandmarkPoint(landmarks, 87, width, height, mirrored)
        const centerInner = getLandmarkPoint(landmarks, 14, width, height, mirrored)
        const centerUpperInner = getLandmarkPoint(landmarks, 13, width, height, mirrored)
        const rightInner = getLandmarkPoint(landmarks, 317, width, height, mirrored)
        const centerOuter = getLandmarkPoint(landmarks, 17, width, height, mirrored)
        if (leftInner && centerInner && rightInner && centerOuter) {
            const { faceScale, rollAngle } = pose
            const axisX = Math.cos(rollAngle)
            const axisY = Math.sin(rollAngle)
            const lipWidth = Math.hypot(rightInner.x - leftInner.x, rightInner.y - leftInner.y)
            if (isMouthClosed && centerUpperInner) {
                seam = {
                    on: true,
                    cx: (centerUpperInner.x + centerInner.x) * 0.5,
                    cy: (centerUpperInner.y + centerInner.y) * 0.5,
                    axisX,
                    axisY,
                    rx: Math.max(6, lipWidth * 0.42),
                    ry: Math.max(1.2, faceScale * 0.008),
                    alpha: 0.18 * intensity * opacity,
                    soft: Math.max(1, faceScale * 0.008),
                }
            }
            if (finish === "gloss") {
                gloss = {
                    on: true,
                    cx: centerInner.x,
                    cy: (centerInner.y + centerOuter.y) * 0.48,
                    axisX,
                    axisY,
                    rx: Math.max(4, lipWidth * 0.65 * 0.42),
                    ry: Math.max(1.5, Math.abs(centerOuter.y - centerInner.y) * 0.22),
                    alpha: (0.08 + intensity * 0.08) * opacity,
                    soft: Math.max(1.6, faceScale * 0.012),
                }
            }
        }
    }

    return { mode, splitX, colorA, colorB: colorB ?? colorA, seam, gloss }
}
