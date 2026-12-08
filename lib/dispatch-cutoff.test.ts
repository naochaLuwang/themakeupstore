import { describe, expect, it } from "vitest"
import { formatCountdown, getDispatchCutoffStatus } from "./dispatch-cutoff"

describe("dispatch-cutoff (IST)", () => {
    it("formats countdown durations cleanly", () => {
        expect(formatCountdown(2 * 3600 + 14 * 60 + 9)).toBe("2h 14m")
        expect(formatCountdown(42 * 60 + 5)).toBe("42m 05s")
        expect(formatCountdown(9)).toBe("9s")
        expect(formatCountdown(-10)).toBe("0s")
    })

    it("shows same-day dispatch countdown during store hours before 4:30 PM IST", () => {
        // 2:15 PM IST = 08:45 UTC
        const twoFifteenPmIst = Date.UTC(2026, 11, 8, 8, 45, 0)
        const status = getDispatchCutoffStatus(twoFifteenPmIst)

        expect(status.isSameDayActive).toBe(true)
        expect(status.isStoreOpen).toBe(true)
        expect(status.formattedRemaining).toBe("2h 15m")
        expect(status.headline).toContain("Order within 2h 15m for same-day Imphal dispatch")
        expect(status.pickupNote).toContain("~2 hours today")
    })

    it("handles early morning before 9:00 AM IST", () => {
        // 7:30 AM IST = 02:00 UTC
        const sevenThirtyAmIst = Date.UTC(2026, 11, 8, 2, 0, 0)
        const status = getDispatchCutoffStatus(sevenThirtyAmIst)

        expect(status.isSameDayActive).toBe(true)
        expect(status.isStoreOpen).toBe(false)
        expect(status.formattedRemaining).toBe("9h 00m")
        expect(status.pickupNote).toContain("opens 9:00 AM IST")
    })

    it("switches to next-day morning dispatch after 4:30 PM IST cutoff", () => {
        // 5:00 PM IST = 11:30 UTC (still in store open window until 6 PM, but past 4:30 cutoff)
        const fivePmIst = Date.UTC(2026, 11, 8, 11, 30, 0)
        const status = getDispatchCutoffStatus(fivePmIst)

        expect(status.isSameDayActive).toBe(false)
        expect(status.isStoreOpen).toBe(true)
        expect(status.headline).toContain("dispatches tomorrow morning")
        expect(status.pickupNote).toContain("9:00 AM IST")
    })
})
