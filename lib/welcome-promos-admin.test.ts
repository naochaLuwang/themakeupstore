import { describe, expect, it } from "vitest"
import {
  buildWelcomeVouchersCSV,
  filterBlockedDeviceAttempts,
  normalizeWelcomeFilters,
  resolveWelcomeStatus,
  summarizeAndFilterWelcomeVouchers,
  type BlockedDeviceAttemptRecord,
  type WelcomeVoucherRecord,
} from "./welcome-promos-admin"

const NOW = Date.parse("2026-12-09T12:00:00+05:30")

function sampleRow(partial: Partial<WelcomeVoucherRecord>): WelcomeVoucherRecord {
  return {
    id: "v1",
    voucherId: "v1",
    promoCodeId: "pc1",
    code: "WELCOME-AB12CD",
    source: "app_signup",
    userId: "u1",
    customerName: "Ananya Devi",
    customerEmail: "ananya@example.com",
    customerPhone: "9876543210",
    deviceId: "dev-android-111",
    devicePlatform: "android",
    deviceModel: "Samsung SM-S918B",
    deviceOs: "Android 14",
    pushPlatforms: ["android"],
    pushTokenCount: 1,
    referralCode: null,
    referrerName: null,
    referrerId: null,
    discountValue: 200,
    minOrderAmount: 999,
    isActive: true,
    usedCount: 0,
    usageLimit: 1,
    startsAt: "2026-12-08T10:00:00+05:30",
    expiresAt: "2026-12-30T10:00:00+05:30",
    issuedAt: "2026-12-09T10:30:00+05:30",
    redeemedAt: null,
    orderId: null,
    orderTotal: 0,
    promoDiscountAmount: 0,
    orderStatus: null,
    ...partial,
  }
}

describe("welcome-promos-admin helpers", () => {
  it("normalizes IST date presets and filters vouchers across date, device, status, and query", () => {
    const todayFilters = normalizeWelcomeFilters({ preset: "today", platform: "android" }, NOW)
    expect(todayFilters.from).toBe("2026-12-09")
    expect(todayFilters.to).toBe("2026-12-09")

    const records = [
      sampleRow({
        id: "1",
        code: "WELCOME-TODAY1",
        usedCount: 1,
        issuedAt: "2026-12-09T09:00:00+05:30",
        redeemedAt: "2026-12-09T11:15:00+05:30",
        orderId: "ord-1",
        orderTotal: 1499,
        promoDiscountAmount: 200,
      }),
      sampleRow({
        id: "2",
        code: "WELCOME-OLD2",
        deviceId: "dev-ios-222",
        devicePlatform: "ios",
        pushPlatforms: ["ios"],
        issuedAt: "2026-12-01T14:00:00+05:30",
      }),
    ]

    const result = summarizeAndFilterWelcomeVouchers(records, todayFilters, NOW)
    expect(result.totalCount).toBe(1)
    expect(result.pagedRows[0].code).toBe("WELCOME-TODAY1")
    expect(result.summary.redeemedCount).toBe(1)
    expect(result.summary.conversionRate).toBe(100)
    expect(result.summary.totalRevenue).toBe(1499)

    const allWithQuery = summarizeAndFilterWelcomeVouchers(
      records,
      normalizeWelcomeFilters({ preset: "all", q: "dev-ios-222" }, NOW),
      NOW
    )
    expect(allWithQuery.totalCount).toBe(1)
    expect(allWithQuery.pagedRows[0].code).toBe("WELCOME-OLD2")
    expect(resolveWelcomeStatus(records[0], NOW)).toBe("redeemed")
  })

  it("filters blocked duplicate device attempts and neutralizes spreadsheet formulas in CSV", () => {
    const attempts: BlockedDeviceAttemptRecord[] = [
      {
        id: "a1",
        userId: "u2",
        customerName: "=HYPERLINK(\"bad\")",
        customerEmail: "second@example.com",
        customerPhone: "9999900000",
        deviceId: "dev-android-111",
        devicePlatform: "android",
        deviceModel: "Pixel 8",
        deviceOs: "Android 15",
        source: "app_signup",
        existingUserId: "u1",
        existingUserName: "Ananya Devi",
        outcome: "blocked_duplicate_device",
        createdAt: "2026-12-09T11:00:00+05:30",
      },
    ]

    const filtered = filterBlockedDeviceAttempts(
      attempts,
      normalizeWelcomeFilters({ tab: "blocked", preset: "today", q: "Pixel 8" }, NOW)
    )
    expect(filtered.totalCount).toBe(1)

    const csv = buildWelcomeVouchersCSV([sampleRow({ customerName: "=1+1" })], NOW)
    expect(csv).toContain('"\'=1+1"')
  })
})
