"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Search,
  ShieldAlert,
  Smartphone,
  Ticket,
  TrendingUp,
  UserCheck,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { PromoStatusToggle } from "@/components/admin/PromoControls"
import { exportWelcomePromosCSV } from "@/app/actions/welcome-promos-admin"
import {
  effectivePlatform,
  formatIstDateInput,
  formatIstDateTime,
  resolveWelcomeStatus,
  type BlockedDeviceAttemptRecord,
  type WelcomeDatePreset,
  type WelcomePromoFilters,
  type WelcomeVoucherRecord,
} from "@/lib/welcome-promos-admin"

interface WelcomePromosClientProps {
  filters: WelcomePromoFilters
  vouchers: {
    pagedRows: WelcomeVoucherRecord[]
    totalCount: number
    totalPages: number
    page: number
    summary: {
      totalIssued: number
      appSignupCount: number
      referralCount: number
      uniqueDeviceCount: number
      redeemedCount: number
      conversionRate: number
      totalRevenue: number
      totalDiscount: number
    }
  }
  blocked: {
    pagedRows: BlockedDeviceAttemptRecord[]
    totalCount: number
    totalPages: number
    page: number
  }
  telemetryMigrationPending: boolean
}

const DATE_PRESETS: Array<{ id: WelcomeDatePreset; label: string }> = [
  { id: "all", label: "All Time" },
  { id: "today", label: "Today" },
  { id: "7d", label: "Last 7 Days" },
  { id: "30d", label: "Last 30 Days" },
  { id: "month", label: "This Month" },
]

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  live: { label: "Live · Unused", cls: "bg-emerald-50 text-emerald-700" },
  redeemed: { label: "Redeemed", cls: "bg-blue-50 text-blue-700" },
  expired: { label: "Expired", cls: "bg-red-50 text-red-700" },
  paused: { label: "Paused", cls: "bg-slate-100 text-slate-600" },
}

const PLATFORM_LABEL: Record<string, string> = {
  android: "Android App",
  ios: "iOS App",
  web: "Web Browser",
  no_device: "No Device ID",
}

function buildFilterUrl(next: Partial<WelcomePromoFilters>, base: WelcomePromoFilters): string {
  const merged = { ...base, ...next }
  const sp = new URLSearchParams()
  if (merged.tab !== "vouchers") sp.set("tab", merged.tab)
  if (merged.preset !== "all") sp.set("preset", merged.preset)
  if (merged.dateField !== "issued") sp.set("dateField", merged.dateField)
  if (merged.preset === "custom") {
    if (merged.from) sp.set("from", merged.from)
    if (merged.to) sp.set("to", merged.to)
  }
  if (merged.source !== "all") sp.set("source", merged.source)
  if (merged.status !== "all") sp.set("status", merged.status)
  if (merged.platform !== "all") sp.set("platform", merged.platform)
  if (merged.q) sp.set("q", merged.q)
  if (merged.page > 1) sp.set("page", String(merged.page))
  const qs = sp.toString()
  return qs ? `/admin/welcome-promos?${qs}` : "/admin/welcome-promos"
}

function shortDevice(id: string | null): string {
  if (!id) return "—"
  return id.length <= 16 ? id : `${id.slice(0, 8)}…${id.slice(-6)}`
}

export function WelcomePromosClient({
  filters,
  vouchers,
  blocked,
  telemetryMigrationPending,
}: WelcomePromosClientProps) {
  const router = useRouter()
  const [searchInput, setSearchInput] = useState(filters.q)
  const [fromDate, setFromDate] = useState(filters.from)
  const [toDate, setToDate] = useState(filters.to)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const navigate = (patch: Partial<WelcomePromoFilters>) => {
    router.push(buildFilterUrl({ ...patch, page: patch.page ?? 1 }, filters))
  }

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault()
    navigate({ q: searchInput.trim(), page: 1 })
  }

  const handleApplyCustomDates = (e: FormEvent) => {
    e.preventDefault()
    navigate({ preset: "custom", from: fromDate, to: toDate, page: 1 })
  }

  const handleCopyDevice = async (deviceId: string) => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(deviceId)
        setCopiedId(deviceId)
        toast.success("Device ID copied")
        setTimeout(() => setCopiedId(null), 2000)
      }
    } catch {
      toast.error("Could not copy device ID")
    }
  }

  const handleExportCSV = async () => {
    if (exporting) return
    setExporting(true)
    try {
      const csv = await exportWelcomePromosCSV({
        preset: filters.preset,
        dateField: filters.dateField,
        from: filters.from,
        to: filters.to,
        source: filters.source,
        status: filters.status,
        platform: filters.platform,
        tab: filters.tab,
        q: filters.q,
      })
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      const stamp = formatIstDateInput(Date.now())
      link.download = `${filters.tab === "blocked" ? "blocked-welcome-devices" : "welcome-promos"}-${stamp}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      toast.success("CSV downloaded")
    } catch {
      toast.error("Could not export CSV")
    } finally {
      setExporting(false)
    }
  }

  const activeRows = filters.tab === "blocked" ? blocked : vouchers

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight text-slate-900">
            Personal Welcome &amp; Device Tracker
          </h1>
          <p className="text-sm text-slate-500">
            Track individual welcome promos, hardware device bindings, redemptions, and duplicate-device blocks in IST.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={exporting}
            className="rounded-xl h-10 px-4 border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-2 disabled:opacity-50"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            Export CSV
          </button>
          <Link
            href="/admin/promos"
            className="rounded-xl h-10 px-4 bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-2"
          >
            Campaign Promos
          </Link>
        </div>
      </div>

      {telemetryMigrationPending && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          Pending database migration{" "}
          <code className="font-mono font-semibold">
            20261209120000_welcome_promo_device_telemetry.sql
          </code>{" "}
          adds device model, OS telemetry, and blocked repeat-device logs. Existing voucher codes and device IDs still load below.
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Personal Codes Issued</span>
            <Ticket className="w-4 h-4 text-pink-500" />
          </div>
          <p className="text-2xl font-black tracking-tight text-slate-900 mt-1 tabular-nums">
            {vouchers.summary.totalIssued.toLocaleString("en-IN")}
          </p>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            {vouchers.summary.appSignupCount} app · {vouchers.summary.referralCount} referral
          </p>
        </div>

        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Unique Devices Claimed</span>
            <Smartphone className="w-4 h-4 text-slate-500" />
          </div>
          <p className="text-2xl font-black tracking-tight text-slate-900 mt-1 tabular-nums">
            {vouchers.summary.uniqueDeviceCount.toLocaleString("en-IN")}
          </p>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            {blocked.totalCount} repeat-device block{blocked.totalCount === 1 ? "" : "s"}
          </p>
        </div>

        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Redeemed &amp; Rate</span>
            <UserCheck className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-2xl font-black tracking-tight text-slate-900 mt-1 tabular-nums">
            {vouchers.summary.redeemedCount.toLocaleString("en-IN")}{" "}
            <span className="text-sm font-semibold text-slate-500">
              ({vouchers.summary.conversionRate}%)
            </span>
          </p>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            ₹{Math.round(vouchers.summary.totalDiscount).toLocaleString("en-IN")} discount used
          </p>
        </div>

        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Welcome Revenue</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-black tracking-tight text-emerald-700 mt-1 tabular-nums">
            ₹{Math.round(vouchers.summary.totalRevenue).toLocaleString("en-IN")}
          </p>
          <p className="text-xs text-slate-400 mt-1">Excludes cancelled orders</p>
        </div>
      </div>

      {/* Filter Card */}
      <div className="rounded-2xl border bg-white p-4 shadow-sm space-y-4">
        {/* Tabs + Date Presets */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigate({ tab: "vouchers" })}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filters.tab === "vouchers"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Personal Welcome Codes ({vouchers.totalCount})
            </button>
            <button
              type="button"
              onClick={() => navigate({ tab: "blocked" })}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filters.tab === "blocked"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
              Blocked Device Attempts ({blocked.totalCount})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {DATE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => navigate({ preset: p.id, from: "", to: "" })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  filters.preset === p.id
                    ? "bg-pink-50 border-pink-200 text-[#fc2779]"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Dates + Dropdowns + Search */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-end">
          <form
            onSubmit={handleApplyCustomDates}
            className="xl:col-span-5 flex flex-wrap items-end gap-2"
          >
            {filters.tab === "vouchers" && (
              <label className="text-[11px] font-semibold text-slate-500 flex flex-col gap-1">
                Date By
                <select
                  aria-label="Date field"
                  value={filters.dateField}
                  onChange={(e) =>
                    navigate({
                      dateField: e.target.value === "redeemed" ? "redeemed" : "issued",
                    })
                  }
                  className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900"
                >
                  <option value="issued">Issued (IST)</option>
                  <option value="redeemed">Redeemed (IST)</option>
                </select>
              </label>
            )}
            <label className="text-[11px] font-semibold text-slate-500 flex flex-col gap-1">
              From (IST)
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900"
              />
            </label>
            <label className="text-[11px] font-semibold text-slate-500 flex flex-col gap-1">
              To (IST)
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900"
              />
            </label>
            <button
              type="submit"
              className="h-9 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              Apply Dates
            </button>
          </form>

          <div className="xl:col-span-4 grid grid-cols-3 gap-2">
            <label className="text-[11px] font-semibold text-slate-500 flex flex-col gap-1">
              Source
              <select
                aria-label="Filter by source"
                value={filters.source}
                onChange={(e) =>
                  navigate({ source: e.target.value as WelcomePromoFilters["source"] })
                }
                className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900"
              >
                <option value="all">All Sources</option>
                <option value="app_signup">App Signup</option>
                <option value="referral">Referral</option>
              </select>
            </label>

            {filters.tab === "vouchers" && (
              <label className="text-[11px] font-semibold text-slate-500 flex flex-col gap-1">
                Status
                <select
                  aria-label="Filter by status"
                  value={filters.status}
                  onChange={(e) =>
                    navigate({ status: e.target.value as WelcomePromoFilters["status"] })
                  }
                  className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900"
                >
                  <option value="all">All Statuses</option>
                  <option value="live">Live · Unused</option>
                  <option value="redeemed">Redeemed</option>
                  <option value="expired">Expired</option>
                  <option value="paused">Paused</option>
                </select>
              </label>
            )}

            <label className="text-[11px] font-semibold text-slate-500 flex flex-col gap-1">
              Device
              <select
                aria-label="Filter by platform"
                value={filters.platform}
                onChange={(e) =>
                  navigate({ platform: e.target.value as WelcomePromoFilters["platform"] })
                }
                className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900"
              >
                <option value="all">All Devices</option>
                <option value="android">Android</option>
                <option value="ios">iOS</option>
                <option value="web">Web</option>
                <option value="no_device">No Device ID</option>
              </select>
            </label>
          </div>

          <form onSubmit={handleSearchSubmit} className="xl:col-span-3 flex items-end gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Customer, code, device ID…"
                aria-label="Search welcome promos and devices"
                className="w-full h-9 pl-9 pr-7 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:bg-white"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchInput("")
                    navigate({ q: "" })
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="h-9 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              Find
            </button>
          </form>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border bg-white overflow-hidden shadow-sm">
        <div className="overflow-x-auto min-w-0 max-w-full">
          {filters.tab === "vouchers" ? (
            <table className="w-full text-left">
              <thead className="bg-slate-50">
                <tr className="text-xs font-semibold text-slate-500">
                  <th className="py-4 px-6">Customer</th>
                  <th className="py-4 px-6">Personal Code</th>
                  <th className="py-4 px-6">Device &amp; Platform</th>
                  <th className="py-4 px-6">Dates (IST)</th>
                  <th className="py-4 px-6">Redemption</th>
                  <th className="py-4 px-6">Status / Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vouchers.pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 px-6 text-center text-sm text-slate-500">
                      No personal welcome promos match these filters.
                    </td>
                  </tr>
                ) : (
                  vouchers.pagedRows.map((row) => {
                    const statusKey = resolveWelcomeStatus(row)
                    const badge = STATUS_BADGE[statusKey]
                    const platformKey = effectivePlatform(row)
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/40 transition-colors">
                        <td className="py-4 px-6 min-w-[190px]">
                          <Link
                            href={`/admin/customers/${row.userId}`}
                            className="font-semibold text-sm text-slate-900 hover:text-[#fc2779] inline-flex items-center gap-1"
                          >
                            {row.customerName}
                            <ExternalLink className="w-3 h-3 text-slate-400" />
                          </Link>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {row.customerPhone || row.customerEmail || "No contact"}
                          </p>
                          {row.referrerName && (
                            <p className="text-[11px] font-semibold text-pink-700 mt-1">
                              Referred by {row.referrerName}
                            </p>
                          )}
                        </td>

                        <td className="py-4 px-6 tabular-nums">
                          <div className="font-mono font-bold text-xs text-slate-900">
                            {row.code}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-pink-50 text-[#fc2779]">
                              {row.source === "app_signup" ? "App Signup" : "Referral"}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              ₹{row.discountValue} off ₹{row.minOrderAmount}+
                            </span>
                          </div>
                        </td>

                        <td className="py-4 px-6 min-w-[200px]">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                            <Smartphone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{PLATFORM_LABEL[platformKey]}</span>
                            {row.pushTokenCount > 0 && (
                              <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                                {row.pushTokenCount} push
                              </span>
                            )}
                          </div>
                          {(row.deviceModel || row.deviceOs) && (
                            <p className="text-xs text-slate-600 mt-0.5">
                              {[row.deviceModel, row.deviceOs].filter(Boolean).join(" · ")}
                            </p>
                          )}
                          {row.deviceId ? (
                            <button
                              type="button"
                              onClick={() => handleCopyDevice(row.deviceId!)}
                              title={row.deviceId}
                              className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 hover:text-slate-900"
                            >
                              {shortDevice(row.deviceId)}
                              {copiedId === row.deviceId ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          ) : (
                            <p className="text-[11px] text-slate-400 mt-0.5">Web / no hardware ID</p>
                          )}
                        </td>

                        <td className="py-4 px-6 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          <p>
                            <span className="text-slate-400">Issued:</span>{" "}
                            {formatIstDateTime(row.issuedAt)}
                          </p>
                          <p className="mt-1">
                            <span className="text-slate-400">Expires:</span>{" "}
                            {formatIstDateTime(row.expiresAt)}
                          </p>
                        </td>

                        <td className="py-4 px-6 tabular-nums">
                          {row.orderId ? (
                            <div>
                              <Link
                                href={`/admin/orders/${row.orderId}`}
                                className="text-xs font-bold text-slate-900 hover:text-[#fc2779] inline-flex items-center gap-1"
                              >
                                MUS-{row.orderId.toUpperCase()}
                                <ExternalLink className="w-3 h-3 text-slate-400" />
                              </Link>
                              <p className="text-xs font-semibold text-emerald-700 mt-0.5">
                                ₹{Math.round(row.orderTotal).toLocaleString("en-IN")}{" "}
                                <span className="text-slate-400 font-normal">
                                  (−₹{Math.round(row.promoDiscountAmount).toLocaleString("en-IN")})
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                {formatIstDateTime(row.redeemedAt)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Not redeemed yet</span>
                          )}
                        </td>

                        <td className="py-4 px-6">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <PromoStatusToggle id={row.promoCodeId} isActive={row.isActive} />
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left">
              <thead className="bg-slate-50">
                <tr className="text-xs font-semibold text-slate-500">
                  <th className="py-4 px-6">Attempted Account</th>
                  <th className="py-4 px-6">Device &amp; Platform</th>
                  <th className="py-4 px-6">Original Claim Owner</th>
                  <th className="py-4 px-6">Source / Outcome</th>
                  <th className="py-4 px-6">Blocked At (IST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {blocked.pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 px-6 text-center text-sm text-slate-500">
                      No blocked duplicate-device welcome attempts recorded for these filters.
                    </td>
                  </tr>
                ) : (
                  blocked.pagedRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/40 transition-colors">
                      <td className="py-4 px-6">
                        <Link
                          href={`/admin/customers/${row.userId}`}
                          className="font-semibold text-sm text-slate-900 hover:text-[#fc2779] inline-flex items-center gap-1"
                        >
                          {row.customerName}
                          <ExternalLink className="w-3 h-3 text-slate-400" />
                        </Link>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {row.customerPhone || row.customerEmail || "No contact"}
                        </p>
                      </td>

                      <td className="py-4 px-6">
                        <p className="text-xs font-semibold text-slate-800">
                          {row.devicePlatform ? PLATFORM_LABEL[row.devicePlatform] : "Mobile App"}
                        </p>
                        {(row.deviceModel || row.deviceOs) && (
                          <p className="text-xs text-slate-600 mt-0.5">
                            {[row.deviceModel, row.deviceOs].filter(Boolean).join(" · ")}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopyDevice(row.deviceId)}
                          title={row.deviceId}
                          className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 hover:text-slate-900"
                        >
                          {shortDevice(row.deviceId)}
                          {copiedId === row.deviceId ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </td>

                      <td className="py-4 px-6">
                        {row.existingUserId ? (
                          <Link
                            href={`/admin/customers/${row.existingUserId}`}
                            className="text-xs font-semibold text-slate-800 hover:text-[#fc2779] inline-flex items-center gap-1"
                          >
                            {row.existingUserName || row.existingUserId}
                            <ExternalLink className="w-3 h-3 text-slate-400" />
                          </Link>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-4 px-6">
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800">
                          Duplicate Device Blocked
                        </span>
                        <p className="text-[11px] text-slate-500 mt-1">
                          {row.source === "app_signup" ? "App Signup" : "Referral"}
                        </p>
                      </td>

                      <td className="py-4 px-6 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {formatIstDateTime(row.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {activeRows.totalPages > 1 && (
          <div className="border-t border-slate-100 px-6 py-3 flex items-center justify-between text-xs text-slate-600">
            <span className="tabular-nums">
              Page {activeRows.page} of {activeRows.totalPages} ({activeRows.totalCount} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={activeRows.page <= 1}
                onClick={() => navigate({ page: activeRows.page - 1 })}
                className="rounded-lg h-9 px-3 border border-slate-200 bg-white font-semibold disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={activeRows.page >= activeRows.totalPages}
                onClick={() => navigate({ page: activeRows.page + 1 })}
                className="rounded-lg h-9 px-3 border border-slate-200 bg-white font-semibold disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
