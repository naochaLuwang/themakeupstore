const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PRINTABLE_BARCODE_RE = /^[\x21-\x7E]{3,64}$/

export function isValidUuid(value: string | null | undefined): boolean {
    return typeof value === "string" && UUID_RE.test(value.trim())
}

/**
 * Normalizes a scanned or typed retail barcode.
 * Returns null when empty (used to clear a variant's barcode).
 */
export function normalizeBarcode(raw: string | null | undefined): string | null {
    if (raw === null || raw === undefined) return null
    const cleaned = String(raw).replace(/[\r\n\t]+/g, "").trim()
    if (!cleaned) return null
    if (/\s/.test(cleaned)) {
        throw new Error("Barcode cannot contain spaces.")
    }
    if (!PRINTABLE_BARCODE_RE.test(cleaned)) {
        throw new Error("Barcode must be 3 to 64 standard characters (no spaces or symbols outside ASCII).")
    }
    return cleaned
}

export function classifyBarcodeFormat(code: string | null | undefined): string | null {
    if (!code) return null
    const trimmed = code.trim()
    if (/^\d{13}$/.test(trimmed)) return "EAN-13"
    if (/^\d{12}$/.test(trimmed)) return "UPC-A"
    if (/^\d{8}$/.test(trimmed)) return "EAN-8"
    if (/^\d{14}$/.test(trimmed)) return "ITF-14"
    return "Code / Custom"
}
