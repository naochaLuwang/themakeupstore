export const COD_PREPAID_BONUS_COINS = 25

export interface CodPrepaidOrderCandidate {
    status?: string | null
    payment_method?: string | null
    payment_status?: string | null
    edit_version?: number | null
    total?: number | null
    cancellation_started_at?: string | null
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isValidUuid(value: string | null | undefined): value is string {
    return Boolean(value && UUID_REGEX.test(value.trim()))
}

export function isEligibleForCodPrepaid(order: CodPrepaidOrderCandidate | null | undefined): boolean {
    if (!order) return false
    const status = String(order.status || "").toLowerCase()
    const method = String(order.payment_method || "").toLowerCase()
    const paymentStatus = String(order.payment_status || "").toLowerCase()

    if (method !== "cod") return false
    if (paymentStatus !== "unpaid") return false
    if (["cancelled", "delivered", "picked_up"].includes(status)) return false
    if (order.cancellation_started_at) return false
    if (Number(order.edit_version || 0) > 0) return false
    if (Number(order.total || 0) < 1) return false

    return true
}
