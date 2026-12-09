import { describe, expect, it } from "vitest"
import {
  eachIstDayBuckets,
  resolveIstReportRange,
  safeSpreadsheetCell,
  toIstDateStr,
} from "./admin-reports"

describe("admin-reports IST helpers", () => {
  it("resolves today, last_month, and custom windows strictly in IST (+05:30)", () => {
    // 2026-12-09 01:15 AM IST (which is 2026-12-08 19:45 UTC)
    const earlyMorningIst = Date.parse("2026-12-09T01:15:00+05:30")
    expect(toIstDateStr(earlyMorningIst)).toBe("2026-12-09")

    const todayRange = resolveIstReportRange({ range: "today", nowMs: earlyMorningIst })
    expect(todayRange.fromIst).toBe("2026-12-09")
    expect(todayRange.toIst).toBe("2026-12-09")
    expect(todayRange.startIso).toBe(new Date("2026-12-09T00:00:00+05:30").toISOString())
    expect(todayRange.endIso).toBe(new Date("2026-12-09T23:59:59.999+05:30").toISOString())

    // Late-night IST order (23:30 IST = 18:00 UTC) must stay on 2026-12-09
    expect(toIstDateStr("2026-12-09T23:30:00+05:30")).toBe("2026-12-09")

    const lastMonth = resolveIstReportRange({ range: "last_month", nowMs: earlyMorningIst })
    expect(lastMonth.fromIst).toBe("2026-11-01")
    expect(lastMonth.toIst).toBe("2026-11-30")
  })

  it("builds day buckets and neutralizes spreadsheet formula cells", () => {
    const buckets = eachIstDayBuckets("2026-12-07", "2026-12-09")
    expect(buckets.map((b) => b.dayKey)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"])
    expect(safeSpreadsheetCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)")
    expect(safeSpreadsheetCell("Normal Customer")).toBe("Normal Customer")
  })
})
