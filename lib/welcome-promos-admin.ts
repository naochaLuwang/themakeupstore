import { rewardCSV } from "./reward-users"

export type WelcomeDatePreset = "all" | "today" | "7d" | "30d" | "month" | "custom"
export type WelcomeDateField = "issued" | "redeemed"
export type WelcomeSourceFilter = "all" | "app_signup" | "referral"
export type WelcomeStatusFilter = "all" | "live" | "redeemed" | "expired" | "paused"
export type WelcomePlatformFilter = "all" | "android" | "ios" | "web" | "no_device"
export type WelcomeTabFilter = "vouchers" | "blocked"

export type WelcomePromoStatus = "live" | "redeemed" | "expired" | "paused"

export interface WelcomePromoFilters {
  preset: WelcomeDatePreset
  dateField: WelcomeDateField
  from: string
  to: string
  source: WelcomeSourceFilter
  status: WelcomeStatusFilter
  platform: WelcomePlatformFilter
  tab: WelcomeTabFilter
  q: string
  page: number
}

export interface WelcomeVoucherRecord {
  id: string
  voucherId: string | null
  promoCodeId: string
  code: string
  source: "app_signup" | "referral"
  userId: string
  customerName: string
  customerEmail: string
  customerPhone: string
  deviceId: string | null
  devicePlatform: "android" | "ios" | "web" | null
  deviceModel: string | null
  deviceOs: string | null
  pushPlatforms: string[]
  pushTokenCount: number
  referralCode: string | null
  referrerName: string | null
  referrerId: string | null
  discountValue: number
  minOrderAmount: number
  isActive: boolean
  usedCount: number
  usageLimit: number | null
  startsAt: string | null
  expiresAt: string | null
  issuedAt: string
  redeemedAt: string | null
  orderId: string | null
  orderTotal: number
  promoDiscountAmount: number
  orderStatus: string | null
}

export interface BlockedDeviceAttemptRecord {
  id: string
  userId: string
  customerName: string
  customerEmail: string
  customerPhone: string
  deviceId: string
  devicePlatform: "android" | "ios" | "web" | null
  deviceModel: string | null
  deviceOs: string | null
  source: "app_signup" | "referral"
  existingUserId: string | null
  existingUserName: string | null
  outcome: string
  createdAt: string
}

const IST_OFFSET_MS = 19_800_000 // UTC+05:30
export const WELCOME_PAGE_SIZE = 25

function validDateStr(value: string | undefined | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ""
  const parsed = Date.parse(`${value}T00:00:00Z`)
  if (!Number.isFinite(parsed)) return ""
  return new Date(parsed).toISOString().slice(0, 10) === value ? value : ""
}

export function formatIstDateInput(ms: number): string {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10)
}

export function istDateRangeToUtcMs(fromDate: string, toDate: string): { startMs: number | null; endMs: number | null } {
  const cleanFrom = validDateStr(fromDate)
  const cleanTo = validDateStr(toDate)
  const startMs = cleanFrom ? Date.parse(`${cleanFrom}T00:00:00+05:30`) : null
  const endMs = cleanTo ? Date.parse(`${cleanTo}T23:59:59.999+05:30`) : null
  return {
    startMs: Number.isFinite(startMs) ? startMs : null,
    endMs: Number.isFinite(endMs) ? endMs : null,
  }
}

export function normalizeWelcomeFilters(
  raw: Record<string, string | string[] | undefined>,
  nowMs = Date.now()
): WelcomePromoFilters {
  const str = (key: string) => {
    const val = raw[key]
    return typeof val === "string" ? val.trim() : Array.isArray(val) ? String(val[0] || "").trim() : ""
  }

  const presetRaw = str("preset")
  const preset: WelcomeDatePreset = (["all", "today", "7d", "30d", "month", "custom"] as const).includes(
    presetRaw as WelcomeDatePreset
  )
    ? (presetRaw as WelcomeDatePreset)
    : "all"

  const dateField: WelcomeDateField = str("dateField") === "redeemed" ? "redeemed" : "issued"
  const sourceRaw = str("source")
  const source: WelcomeSourceFilter =
    sourceRaw === "app_signup" || sourceRaw === "referral" ? sourceRaw : "all"

  const statusRaw = str("status")
  const status: WelcomeStatusFilter = (["all", "live", "redeemed", "expired", "paused"] as const).includes(
    statusRaw as WelcomeStatusFilter
  )
    ? (statusRaw as WelcomeStatusFilter)
    : "all"

  const platformRaw = str("platform")
  const platform: WelcomePlatformFilter = (["all", "android", "ios", "web", "no_device"] as const).includes(
    platformRaw as WelcomePlatformFilter
  )
    ? (platformRaw as WelcomePlatformFilter)
    : "all"

  const tab: WelcomeTabFilter = str("tab") === "blocked" ? "blocked" : "vouchers"
  const q = str("q").slice(0, 80)
  const rawPage = Math.floor(Number(str("page") || 1))
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1

  const todayIst = formatIstDateInput(nowMs)
  let from = ""
  let to = ""

  if (preset === "today") {
    from = todayIst
    to = todayIst
  } else if (preset === "7d") {
    from = formatIstDateInput(nowMs - 6 * 86_400_000)
    to = todayIst
  } else if (preset === "30d") {
    from = formatIstDateInput(nowMs - 29 * 86_400_000)
    to = todayIst
  } else if (preset === "month") {
    from = `${todayIst.slice(0, 7)}-01`
    to = todayIst
  } else if (preset === "custom") {
    from = validDateStr(str("from"))
    to = validDateStr(str("to"))
    if (from && to && from > to) {
      const tmp = from
      from = to
      to = tmp
    }
  }

  return { preset, dateField, from, to, source, status, platform, tab, q, page }
}

export function resolveWelcomeStatus(
  record: Pick<WelcomeVoucherRecord, "usedCount" | "usageLimit" | "isActive" | "expiresAt">,
  nowMs = Date.now()
): WelcomePromoStatus {
  if (record.usedCount >= 1 || (record.usageLimit != null && record.usedCount >= record.usageLimit)) {
    return "redeemed"
  }
  if (!record.isActive) return "paused"
  if (record.expiresAt && Date.parse(record.expiresAt) <= nowMs) return "expired"
  return "live"
}

export function effectivePlatform(
  record: Pick<WelcomeVoucherRecord, "devicePlatform" | "deviceId" | "pushPlatforms">
): "android" | "ios" | "web" | "no_device" {
  if (record.devicePlatform) return record.devicePlatform
  if (record.pushPlatforms.includes("ios")) return "ios"
  if (record.pushPlatforms.includes("android")) return "android"
  if (record.deviceId) return "android"
  return "no_device"
}

export function summarizeAndFilterWelcomeVouchers(
  records: WelcomeVoucherRecord[],
  filters: WelcomePromoFilters,
  nowMs = Date.now()
) {
  const { startMs, endMs } = istDateRangeToUtcMs(filters.from, filters.to)
  const query = filters.q.toLowerCase()

  const filtered = records.filter((row) => {
    if (filters.source !== "all" && row.source !== filters.source) return false

    const lifecycle = resolveWelcomeStatus(row, nowMs)
    if (filters.status !== "all" && lifecycle !== filters.status) return false

    const plat = effectivePlatform(row)
    if (filters.platform !== "all" && plat !== filters.platform) return false

    if (startMs !== null || endMs !== null) {
      const targetIso = filters.dateField === "redeemed" ? row.redeemedAt : row.issuedAt
      if (!targetIso) return false
      const ts = Date.parse(targetIso)
      if (!Number.isFinite(ts)) return false
      if (startMs !== null && ts < startMs) return false
      if (endMs !== null && ts > endMs) return false
    }

    if (query) {
      const haystack = [
        row.code,
        row.customerName,
        row.customerEmail,
        row.customerPhone,
        row.deviceId || "",
        row.deviceModel || "",
        row.referralCode || "",
        row.referrerName || "",
      ]
        .join(" ")
        .toLowerCase()
      if (!haystack.includes(query)) return false
    }

    return true
  })

  const uniqueDevices = new Set<string>()
  let redeemedCount = 0
  let appSignupCount = 0
  let referralCount = 0
  let totalRevenue = 0
  let totalDiscount = 0

  for (const row of filtered) {
    if (row.deviceId) uniqueDevices.add(row.deviceId)
    if (row.source === "app_signup") appSignupCount++
    else referralCount++
    if (resolveWelcomeStatus(row, nowMs) === "redeemed") {
      redeemedCount++
      totalRevenue += row.orderTotal
      totalDiscount += row.promoDiscountAmount
    }
  }

  const totalCount = filtered.length
  const totalPages = Math.max(1, Math.ceil(totalCount / WELCOME_PAGE_SIZE))
  const safePage = Math.min(filters.page, totalPages)
  const pagedRows = filtered.slice(
    (safePage - 1) * WELCOME_PAGE_SIZE,
    safePage * WELCOME_PAGE_SIZE
  )

  return {
    filtered,
    pagedRows,
    totalCount,
    totalPages,
    page: safePage,
    summary: {
      totalIssued: totalCount,
      appSignupCount,
      referralCount,
      uniqueDeviceCount: uniqueDevices.size,
      redeemedCount,
      conversionRate: totalCount > 0 ? Math.round((redeemedCount / totalCount) * 100) : 0,
      totalRevenue,
      totalDiscount,
    },
  }
}

export function filterBlockedDeviceAttempts(
  attempts: BlockedDeviceAttemptRecord[],
  filters: WelcomePromoFilters
) {
  const { startMs, endMs } = istDateRangeToUtcMs(filters.from, filters.to)
  const query = filters.q.toLowerCase()

  const filtered = attempts.filter((row) => {
    if (filters.source !== "all" && row.source !== filters.source) return false
    if (
      filters.platform !== "all" &&
      filters.platform !== "no_device" &&
      row.devicePlatform !== filters.platform
    ) {
      return false
    }
    if (startMs !== null || endMs !== null) {
      const ts = Date.parse(row.createdAt)
      if (!Number.isFinite(ts)) return false
      if (startMs !== null && ts < startMs) return false
      if (endMs !== null && ts > endMs) return false
    }
    if (query) {
      const haystack = [
        row.customerName,
        row.customerEmail,
        row.customerPhone,
        row.deviceId,
        row.deviceModel || "",
        row.existingUserName || "",
      ]
        .join(" ")
        .toLowerCase()
      if (!haystack.includes(query)) return false
    }
    return true
  })

  const totalCount = filtered.length
  const totalPages = Math.max(1, Math.ceil(totalCount / WELCOME_PAGE_SIZE))
  const safePage = Math.min(filters.page, totalPages)
  return {
    filtered,
    pagedRows: filtered.slice((safePage - 1) * WELCOME_PAGE_SIZE, safePage * WELCOME_PAGE_SIZE),
    totalCount,
    totalPages,
    page: safePage,
  }
}

export function formatIstDateTime(iso: string | null): string {
  if (!iso) return "—"
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return "—"
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms))
}

export function buildWelcomeVouchersCSV(rows: WelcomeVoucherRecord[], nowMs = Date.now()): string {
  return rewardCSV([
    [
      "Issued At (IST)",
      "Code",
      "Source",
      "Status",
      "Customer Name",
      "Customer Email",
      "Customer Phone",
      "Device ID",
      "Platform",
      "Device Model",
      "Device OS",
      "Referred By",
      "Discount (INR)",
      "Min Order (INR)",
      "Redeemed At (IST)",
      "Order ID",
      "Order Total (INR)",
      "Discount Applied (INR)",
    ],
    ...rows.map((r) => [
      formatIstDateTime(r.issuedAt),
      r.code,
      r.source,
      resolveWelcomeStatus(r, nowMs),
      r.customerName,
      r.customerEmail,
      r.customerPhone,
      r.deviceId || "",
      effectivePlatform(r),
      r.deviceModel || "",
      r.deviceOs || "",
      r.referrerName || "",
      r.discountValue,
      r.minOrderAmount,
      formatIstDateTime(r.redeemedAt),
      r.orderId ? `MUS-${r.orderId.toUpperCase()}` : "",
      r.orderTotal,
      r.promoDiscountAmount,
    ]),
  ])
}

export function buildBlockedDevicesCSV(rows: BlockedDeviceAttemptRecord[]): string {
  return rewardCSV([
    [
      "Blocked At (IST)",
      "Outcome",
      "Device ID",
      "Platform",
      "Device Model",
      "Device OS",
      "Source",
      "Blocked User",
      "Blocked Email",
      "Blocked Phone",
      "Original Claim Owner",
    ],
    ...rows.map((r) => [
      formatIstDateTime(r.createdAt),
      r.outcome,
      r.deviceId,
      r.devicePlatform || "",
      r.deviceModel || "",
      r.deviceOs || "",
      r.source,
      r.customerName,
      r.customerEmail,
      r.customerPhone,
      r.existingUserName || r.existingUserId || "",
    ]),
  ])
}
