import * as ZXing from "html5-qrcode/third_party/zxing-js.umd"

export type DecodedBarcodeFormat =
    | "EAN_13"
    | "EAN_8"
    | "UPC_A"
    | "UPC_E"
    | "CODE_128"
    | "CODE_39"
    | "CODE_93"
    | "CODABAR"
    | "ITF"
    | "QR_CODE"
    | "DATA_MATRIX"
    | "AZTEC"
    | "PDF_417"
    | "UNKNOWN"

export interface DecodedBarcodeResult {
    text: string
    format: DecodedBarcodeFormat
    engine: "native" | "zxing"
}

export interface VideoRoiRect {
    sx: number
    sy: number
    sw: number
    sh: number
}

interface NativeDetectedBarcode {
    rawValue?: string
    format?: string
    boundingBox?: { width: number; height: number }
}

interface NativeBarcodeDetectorInstance {
    detect: (source: ImageBitmapSource) => Promise<NativeDetectedBarcode[]>
}

interface NativeBarcodeDetectorCtor {
    new (options?: { formats?: string[] }): NativeBarcodeDetectorInstance
    getSupportedFormats?: () => Promise<string[]>
}

const NATIVE_FORMAT_MAP: Record<string, DecodedBarcodeFormat> = {
    ean_13: "EAN_13",
    ean_8: "EAN_8",
    upc_a: "UPC_A",
    upc_e: "UPC_E",
    code_128: "CODE_128",
    code_39: "CODE_39",
    code_93: "CODE_93",
    codabar: "CODABAR",
    itf: "ITF",
    qr_code: "QR_CODE",
    data_matrix: "DATA_MATRIX",
    aztec: "AZTEC",
    pdf417: "PDF_417",
}

const ZXING_FORMAT_REVERSE: Map<number, DecodedBarcodeFormat> = new Map([
    [ZXing.BarcodeFormat.EAN_13, "EAN_13"],
    [ZXing.BarcodeFormat.EAN_8, "EAN_8"],
    [ZXing.BarcodeFormat.UPC_A, "UPC_A"],
    [ZXing.BarcodeFormat.UPC_E, "UPC_E"],
    [ZXing.BarcodeFormat.CODE_128, "CODE_128"],
    [ZXing.BarcodeFormat.CODE_39, "CODE_39"],
    [ZXing.BarcodeFormat.CODE_93, "CODE_93"],
    [ZXing.BarcodeFormat.CODABAR, "CODABAR"],
    [ZXing.BarcodeFormat.ITF, "ITF"],
    [ZXing.BarcodeFormat.QR_CODE, "QR_CODE"],
    [ZXing.BarcodeFormat.DATA_MATRIX, "DATA_MATRIX"],
    [ZXing.BarcodeFormat.AZTEC, "AZTEC"],
    [ZXing.BarcodeFormat.PDF_417, "PDF_417"],
])

const RETAIL_NATIVE_FORMATS = [
    "ean_13",
    "ean_8",
    "upc_a",
    "upc_e",
    "code_128",
    "code_39",
    "code_93",
    "itf",
    "qr_code",
    "data_matrix",
]

const RETAIL_ZXING_FORMATS = [
    ZXing.BarcodeFormat.EAN_13,
    ZXing.BarcodeFormat.EAN_8,
    ZXing.BarcodeFormat.UPC_A,
    ZXing.BarcodeFormat.UPC_E,
    ZXing.BarcodeFormat.CODE_128,
    ZXing.BarcodeFormat.CODE_39,
    ZXing.BarcodeFormat.CODE_93,
    ZXing.BarcodeFormat.ITF,
    ZXing.BarcodeFormat.QR_CODE,
    ZXing.BarcodeFormat.DATA_MATRIX,
]

/**
 * Validates standard GS1 Mod-10 check digits (EAN-13, UPC-A, EAN-8, ITF-14)
 * so noisy camera frames never emit corrupted partial digits.
 */
export function isValidGtinCheckDigit(code: string): boolean {
    if (!/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(code)) {
        return false
    }
    const digits = code.split("").map((ch) => Number(ch))
    const checkDigit = digits[digits.length - 1]
    let sum = 0
    for (let i = digits.length - 2, posFromRight = 1; i >= 0; i--, posFromRight++) {
        sum += digits[i] * (posFromRight % 2 === 1 ? 3 : 1)
    }
    const expected = (10 - (sum % 10)) % 10
    return checkDigit === expected
}

/**
 * Validates a decoded barcode candidate before passing to lookup:
 * - Rejects malformed GTIN check digits on EAN-13 / UPC-A / EAN-8
 * - Rejects short 1-3 character ghost noise from 1D formats like ITF/CODE_39
 */
export function isPlausibleBarcodeCandidate(
    text: string,
    format: DecodedBarcodeFormat
): boolean {
    const clean = text.trim()
    if (clean.length < 3) return false

    if (format === "EAN_13" || format === "UPC_A" || format === "EAN_8") {
        return isValidGtinCheckDigit(clean)
    }
    if (format === "ITF" || format === "CODABAR" || format === "CODE_39" || format === "CODE_93") {
        return clean.length >= 4
    }
    return true
}

/**
 * Requires either an instant checksum-verified retail GTIN / 2D code OR 2 matching
 * reads within `windowMs` for error-prone 1D symbologies (ITF, CODE_39, CODE_128, etc.).
 */
export class BarcodeConsensusTracker {
    private lastText = ""
    private lastFormat: DecodedBarcodeFormat = "UNKNOWN"
    private lastAtMs = 0
    private readonly windowMs: number

    constructor(windowMs = 750) {
        this.windowMs = windowMs
    }

    reset() {
        this.lastText = ""
        this.lastFormat = "UNKNOWN"
        this.lastAtMs = 0
    }

    accept(candidate: DecodedBarcodeResult, nowMs: number): DecodedBarcodeResult | null {
        const cleanText = candidate.text.trim()
        if (!isPlausibleBarcodeCandidate(cleanText, candidate.format)) {
            return null
        }

        const isStrongFormat =
            candidate.format === "EAN_13" ||
            candidate.format === "UPC_A" ||
            candidate.format === "QR_CODE" ||
            candidate.format === "DATA_MATRIX" ||
            candidate.format === "AZTEC" ||
            candidate.format === "PDF_417"

        if (isStrongFormat) {
            this.reset()
            return { ...candidate, text: cleanText }
        }

        // EAN-8 / CODE_128 / ITF / CODE_39: require 2 agreeing reads within windowMs
        if (
            this.lastText === cleanText &&
            this.lastFormat === candidate.format &&
            nowMs - this.lastAtMs <= this.windowMs
        ) {
            this.reset()
            return { ...candidate, text: cleanText }
        }

        this.lastText = cleanText
        this.lastFormat = candidate.format
        this.lastAtMs = nowMs
        return null
    }
}

/**
 * Computes an undistorted 1:1 source crop rectangle in native camera pixels
 * matching an `object-cover` preview viewport and centered scan reticle.
 */
export function computeObjectCoverRoi(
    videoWidth: number,
    videoHeight: number,
    viewportWidth: number,
    viewportHeight: number,
    reticleWidth: number,
    reticleHeight: number,
    digitalZoom = 1
): VideoRoiRect {
    if (videoWidth <= 0 || videoHeight <= 0) {
        return { sx: 0, sy: 0, sw: 0, sh: 0 }
    }

    const zoom = Math.max(1, digitalZoom)
    if (viewportWidth <= 0 || viewportHeight <= 0) {
        const sw = Math.round(videoWidth / zoom)
        const sh = Math.round(videoHeight / zoom)
        return {
            sx: Math.round((videoWidth - sw) * 0.5),
            sy: Math.round((videoHeight - sh) * 0.5),
            sw,
            sh,
        }
    }

    const displayScale = Math.max(viewportWidth / videoWidth, viewportHeight / videoHeight) * zoom
    const boxW = Math.min(viewportWidth, Math.max(140, reticleWidth))
    const boxH = Math.min(viewportHeight, Math.max(100, reticleHeight))

    // Add generous 18% pad around reticle in source sensor coordinates so edges never clip quiet zones
    const sw = Math.min(videoWidth, Math.max(240, Math.round((boxW / displayScale) * 1.18)))
    const sh = Math.min(videoHeight, Math.max(160, Math.round((boxH / displayScale) * 1.25)))

    return {
        sx: Math.max(0, Math.round((videoWidth - sw) * 0.5)),
        sy: Math.max(0, Math.round((videoHeight - sh) * 0.5)),
        sw,
        sh,
    }
}

/**
 * Applies fast percentile-like luminance contrast stretching on a canvas to make
 * glossy, faded, or shrink-wrapped cosmetic barcodes sharply legible.
 */
export function enhanceBarcodeContrast(canvas: HTMLCanvasElement): void {
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx || canvas.width <= 0 || canvas.height <= 0) return

    const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const data = img.data

    let minLum = 255
    let maxLum = 0
    const step = data.length > 4096 ? 8 : 4
    for (let i = 0; i < data.length; i += step) {
        const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8
        if (lum < minLum) minLum = lum
        if (lum > maxLum) maxLum = lum
    }

    const span = maxLum - minLum
    if (span < 12 || (minLum <= 18 && maxLum >= 235)) {
        return
    }

    const scale = 255 / Math.max(1, span)
    for (let i = 0; i < data.length; i += 4) {
        const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8
        const stretched = Math.max(0, Math.min(255, Math.round((lum - minLum) * scale)))
        data[i] = stretched
        data[i + 1] = stretched
        data[i + 2] = stretched
    }
    ctx.putImageData(img, 0, 0)
}

export class HybridBarcodeDecoder {
    private nativeDetector: NativeBarcodeDetectorInstance | null = null
    private nativeChecked = false
    private zxingHints: Map<ZXing.DecodeHintType, unknown> | null = null

    private async ensureNativeDetector(): Promise<NativeBarcodeDetectorInstance | null> {
        if (this.nativeChecked) return this.nativeDetector
        this.nativeChecked = true

        const ctor = (
            globalThis as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }
        ).BarcodeDetector
        if (!ctor) return null

        try {
            let formats = RETAIL_NATIVE_FORMATS
            if (typeof ctor.getSupportedFormats === "function") {
                const supported = await ctor.getSupportedFormats()
                const filtered = formats.filter((f) => supported.includes(f))
                if (filtered.length === 0) return null
                formats = filtered
            }
            this.nativeDetector = new ctor({ formats })
            return this.nativeDetector
        } catch {
            return null
        }
    }

    private ensureZxingHints(): Map<ZXing.DecodeHintType, unknown> {
        if (!this.zxingHints) {
            const hints = new Map<ZXing.DecodeHintType, unknown>()
            hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, RETAIL_ZXING_FORMATS)
            hints.set(ZXing.DecodeHintType.TRY_HARDER, true)
            this.zxingHints = hints
        }
        return this.zxingHints
    }

    private decodeWithZxing(canvas: HTMLCanvasElement): DecodedBarcodeResult | null {
        try {
            const reader = new ZXing.MultiFormatReader(false, this.ensureZxingHints())
            const lum = new ZXing.HTMLCanvasElementLuminanceSource(canvas)
            const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(lum))
            const result = reader.decode(bitmap)
            if (!result?.text) return null
            const fmt = ZXING_FORMAT_REVERSE.get(result.format) || "UNKNOWN"
            return {
                text: String(result.text),
                format: fmt,
                engine: "zxing",
            }
        } catch {
            return null
        }
    }

    async decodeCanvas(
        canvas: HTMLCanvasElement,
        options: { tryContrastEnhance?: boolean; runZxingFallback?: boolean } = {}
    ): Promise<DecodedBarcodeResult | null> {
        const { tryContrastEnhance = false, runZxingFallback = true } = options
        const native = await this.ensureNativeDetector()

        if (native) {
            try {
                const detected = await native.detect(canvas)
                if (detected && detected.length > 0) {
                    const sorted = [...detected].sort((a, b) => {
                        const areaA = (a.boundingBox?.width || 0) * (a.boundingBox?.height || 0)
                        const areaB = (b.boundingBox?.width || 0) * (b.boundingBox?.height || 0)
                        return areaB - areaA
                    })
                    for (const item of sorted) {
                        const raw = item.rawValue?.trim()
                        if (!raw) continue
                        const fmt =
                            NATIVE_FORMAT_MAP[String(item.format || "").toLowerCase()] || "UNKNOWN"
                        if (isPlausibleBarcodeCandidate(raw, fmt)) {
                            return { text: raw, format: fmt, engine: "native" }
                        }
                    }
                }
            } catch {
                // Fall through to ZXing
            }
        }

        if (!native || runZxingFallback) {
            const zxingDirect = this.decodeWithZxing(canvas)
            if (zxingDirect && isPlausibleBarcodeCandidate(zxingDirect.text, zxingDirect.format)) {
                return zxingDirect
            }
        }

        if (tryContrastEnhance) {
            enhanceBarcodeContrast(canvas)
            if (native) {
                try {
                    const detected = await native.detect(canvas)
                    for (const item of detected || []) {
                        const raw = item.rawValue?.trim()
                        if (!raw) continue
                        const fmt =
                            NATIVE_FORMAT_MAP[String(item.format || "").toLowerCase()] || "UNKNOWN"
                        if (isPlausibleBarcodeCandidate(raw, fmt)) {
                            return { text: raw, format: fmt, engine: "native" }
                        }
                    }
                } catch {
                    // Ignore contrast native errors
                }
            }
            const zxingEnhanced = this.decodeWithZxing(canvas)
            if (zxingEnhanced && isPlausibleBarcodeCandidate(zxingEnhanced.text, zxingEnhanced.format)) {
                return zxingEnhanced
            }
        }

        return null
    }
}
