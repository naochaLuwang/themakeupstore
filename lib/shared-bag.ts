export interface SharedBagEntry {
  variantId: string
  quantity: number
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const MAX_SHARED_BAG_ITEMS = 12
export const MAX_SHARED_BAG_QTY = 10

function clampQty(qty: unknown): number {
  const n = Math.floor(Number(qty))
  if (!Number.isFinite(n) || n < 1) return 1
  return Math.min(MAX_SHARED_BAG_QTY, n)
}

/**
 * Encodes variant IDs and quantities (never prices) into a compact URL parameter:
 * `<variantId>:<qty>,<variantId>:<qty>,...`
 */
export function encodeSharedBagParam(entries: Array<{ variantId: string; quantity: number }>): string {
  const merged = new Map<string, number>()

  for (const entry of entries) {
    const variantId = typeof entry.variantId === "string" ? entry.variantId.trim() : ""
    if (!UUID_REGEX.test(variantId)) continue
    if (merged.size >= MAX_SHARED_BAG_ITEMS && !merged.has(variantId)) continue

    const prev = merged.get(variantId) ?? 0
    merged.set(variantId, clampQty(prev + clampQty(entry.quantity)))
  }

  return Array.from(merged.entries())
    .map(([variantId, quantity]) => `${variantId}:${quantity}`)
    .join(",")
}

/**
 * Parses and validates a `?bag=` URL parameter, dropping invalid UUIDs and
 * clamping quantities to safe storefront limits.
 */
export function parseSharedBagParam(raw: string | null | undefined): SharedBagEntry[] {
  if (!raw || typeof raw !== "string") return []

  const merged = new Map<string, number>()
  const parts = raw.split(",").slice(0, MAX_SHARED_BAG_ITEMS * 2)

  for (const part of parts) {
    const trimmed = part.trim()
    if (!trimmed) continue

    const [idPart, qtyPart] = trimmed.split(":")
    const variantId = (idPart || "").trim()
    if (!UUID_REGEX.test(variantId)) continue
    if (merged.size >= MAX_SHARED_BAG_ITEMS && !merged.has(variantId)) continue

    const qty = qtyPart === undefined ? 1 : clampQty(qtyPart)
    const prev = merged.get(variantId) ?? 0
    merged.set(variantId, clampQty(prev + qty))
  }

  return Array.from(merged.entries()).map(([variantId, quantity]) => ({
    variantId,
    quantity,
  }))
}
