export const FREE_SHIPPING_THRESHOLD = 3000

export const CART_STORAGE_VERSION = 8

export const CART_SYNC_DEBOUNCE_MS = 2000

export const COD_MAX_MRP_LIMIT = 19999

export const COD_MRP_LIMIT_MESSAGE =
  "Cash on Delivery is unavailable for home delivery orders over ₹19,999 MRP. Please pay online or choose Store Pickup."

export function isCodDisabledByMrp(options: {
  mrpTotal: number
  fulfillmentType?: "delivery" | "pickup"
  payableTotal?: number
}): boolean {
  if (options.fulfillmentType === "pickup") return false
  if ((options.payableTotal ?? 1) <= 0) return false
  return Number(options.mrpTotal || 0) > COD_MAX_MRP_LIMIT
}
