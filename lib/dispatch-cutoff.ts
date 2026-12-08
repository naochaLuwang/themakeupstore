const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000

export const STORE_OPEN_HOUR_IST = 9
export const STORE_CLOSE_HOUR_IST = 18
export const SAME_DAY_CUTOFF_HOUR_IST = 16
export const SAME_DAY_CUTOFF_MINUTE_IST = 30

export interface DispatchCutoffStatus {
    isSameDayActive: boolean
    isStoreOpen: boolean
    remainingSeconds: number
    formattedRemaining: string
    cutoffLabel: string
    headline: string
    pickupNote: string
}

export function formatCountdown(totalSeconds: number): string {
    const safeSeconds = Math.max(0, Math.floor(totalSeconds))
    const hours = Math.floor(safeSeconds / 3600)
    const minutes = Math.floor((safeSeconds % 3600) / 60)
    const seconds = safeSeconds % 60

    if (hours > 0) {
        return `${hours}h ${String(minutes).padStart(2, "0")}m`
    }
    if (minutes > 0) {
        return `${minutes}m ${String(seconds).padStart(2, "0")}s`
    }
    return `${seconds}s`
}

export function getDispatchCutoffStatus(now: Date | number = Date.now()): DispatchCutoffStatus {
    const nowMs = typeof now === "number" ? now : now.getTime()
    const istDate = new Date(nowMs + IST_OFFSET_MS)

    const year = istDate.getUTCFullYear()
    const month = istDate.getUTCMonth()
    const day = istDate.getUTCDate()
    const hour = istDate.getUTCHours()
    const minute = istDate.getUTCMinutes()

    const minutesOfDay = hour * 60 + minute
    const storeOpenMinutes = STORE_OPEN_HOUR_IST * 60
    const storeCloseMinutes = STORE_CLOSE_HOUR_IST * 60
    const cutoffMinutes = SAME_DAY_CUTOFF_HOUR_IST * 60 + SAME_DAY_CUTOFF_MINUTE_IST

    const isStoreOpen = minutesOfDay >= storeOpenMinutes && minutesOfDay < storeCloseMinutes
    const isSameDayActive = minutesOfDay < cutoffMinutes

    if (isSameDayActive) {
        const cutoffUtcMs =
            Date.UTC(year, month, day, SAME_DAY_CUTOFF_HOUR_IST, SAME_DAY_CUTOFF_MINUTE_IST, 0) -
            IST_OFFSET_MS
        const remainingSeconds = Math.max(0, Math.floor((cutoffUtcMs - nowMs) / 1000))
        const formattedRemaining = formatCountdown(remainingSeconds)

        return {
            isSameDayActive: true,
            isStoreOpen,
            remainingSeconds,
            formattedRemaining,
            cutoffLabel: "4:30 PM IST",
            headline: `Order within ${formattedRemaining} for same-day Imphal dispatch`,
            pickupNote: isStoreOpen
                ? "Wangkhei pickup ready in ~2 hours today (open until 6:00 PM IST)"
                : "Wangkhei pickup ready from 11:00 AM today (store opens 9:00 AM IST)",
        }
    }

    const nextMorningUtcMs =
        Date.UTC(year, month, day + 1, STORE_OPEN_HOUR_IST, 0, 0) - IST_OFFSET_MS
    const remainingSeconds = Math.max(0, Math.floor((nextMorningUtcMs - nowMs) / 1000))

    return {
        isSameDayActive: false,
        isStoreOpen,
        remainingSeconds,
        formattedRemaining: formatCountdown(remainingSeconds),
        cutoffLabel: "4:30 PM IST",
        headline: "Same-day 4:30 PM IST dispatch cutoff passed — dispatches tomorrow morning",
        pickupNote: isStoreOpen
            ? "Wangkhei pickup ready tomorrow morning from 9:00 AM IST"
            : "Wangkhei Store opens tomorrow at 9:00 AM IST for morning pickup",
    }
}
