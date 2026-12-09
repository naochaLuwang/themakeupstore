const IST_OFFSET_MS = 19_800_000 // UTC+05:30

function validDateStr(value: string | undefined | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ""
  const ms = Date.parse(`${value}T00:00:00Z`)
  if (!Number.isFinite(ms)) return ""
  return new Date(ms).toISOString().slice(0, 10) === value ? value : ""
}

/** Formats a UTC timestamp/ISO string into `YYYY-MM-DD` in Asia/Kolkata (IST). */
export function toIstDateStr(input: string | number | Date): string {
  const ms = input instanceof Date ? input.getTime() : typeof input === "number" ? input : Date.parse(input)
  if (!Number.isFinite(ms)) return ""
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10)
}

export function formatIstShortDate(isoOrDate: string): string {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)
    ? Date.parse(`${isoOrDate}T00:00:00+05:30`)
    : Date.parse(isoOrDate)
  if (!Number.isFinite(ms)) return "—"
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(ms))
}

export function resolveIstReportRange(
  options: {
    range?: string
    from?: string
    to?: string
    defaultRange?: "30d" | "365d"
    nowMs?: number
  } = {}
) {
  const nowMs = options.nowMs ?? Date.now()
  const todayIst = toIstDateStr(nowMs)
  const range = options.range || options.defaultRange || "30d"

  const shiftIstDays = (daysBack: number) => toIstDateStr(nowMs - daysBack * 86_400_000)

  let fromIst = shiftIstDays(range === "365d" ? 364 : 29)
  let toIst = todayIst

  switch (range) {
    case "today":
      fromIst = todayIst
      toIst = todayIst
      break
    case "7d":
      fromIst = shiftIstDays(6)
      toIst = todayIst
      break
    case "30d":
      fromIst = shiftIstDays(29)
      toIst = todayIst
      break
    case "365d":
      fromIst = shiftIstDays(364)
      toIst = todayIst
      break
    case "last_month": {
      const [yearStr, monthStr] = todayIst.split("-")
      const year = Number(yearStr)
      const month = Number(monthStr)
      const lastMonthEndUtc = Date.UTC(year, month - 1, 0)
      const lastMonthStartUtc = Date.UTC(
        new Date(lastMonthEndUtc).getUTCFullYear(),
        new Date(lastMonthEndUtc).getUTCMonth(),
        1
      )
      fromIst = new Date(lastMonthStartUtc).toISOString().slice(0, 10)
      toIst = new Date(lastMonthEndUtc).toISOString().slice(0, 10)
      break
    }
    case "all":
      fromIst = "2020-01-01"
      toIst = todayIst
      break
    case "custom": {
      const f = validDateStr(options.from)
      const t = validDateStr(options.to)
      fromIst = f || shiftIstDays(6)
      toIst = t || todayIst
      if (fromIst > toIst) {
        const tmp = fromIst
        fromIst = toIst
        toIst = tmp
      }
      break
    }
  }

  const startMs = Date.parse(`${fromIst}T00:00:00+05:30`)
  const endMs = Date.parse(`${toIst}T23:59:59.999+05:30`)
  const dayCount = Math.max(1, Math.round((Date.parse(`${toIst}T00:00:00Z`) - Date.parse(`${fromIst}T00:00:00Z`)) / 86_400_000) + 1)

  return {
    range,
    fromIst,
    toIst,
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
    dayCount,
  }
}

export function eachIstDayBuckets(fromIst: string, toIst: string): Array<{ dayKey: string; label: string }> {
  const start = Date.parse(`${fromIst}T00:00:00Z`)
  const end = Date.parse(`${toIst}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return []

  const buckets: Array<{ dayKey: string; label: string }> = []
  for (let ms = start; ms <= end && buckets.length < 400; ms += 86_400_000) {
    const dayKey = new Date(ms).toISOString().slice(0, 10)
    const label = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
    }).format(new Date(Date.parse(`${dayKey}T12:00:00+05:30`)))
    buckets.push({ dayKey, label })
  }
  return buckets
}

export function safeSpreadsheetCell(value: unknown): string {
  const text = String(value ?? "")
  return /^[\s]*[=+\-@\t\r]/.test(text) ? `'${text}` : text
}
