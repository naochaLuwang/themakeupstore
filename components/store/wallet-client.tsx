"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { createClient } from "@/utils/supabase/client"
import {
  startWalletTopup,
  completeWalletTopup,
  claimGiftCardToWallet,
  type WalletTransactionRow,
} from "@/app/actions/wallet"
import { loadRazorpayCheckout, type PaymentConfirmation } from "@/lib/razorpay-checkout"
import { WalletPosBarcode } from "@/components/store/wallet-pos-barcode"
import {
  ChevronLeft,
  ChevronRight,
  Gift,
  Loader2,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react"

const TOPUP_PRESETS = [500, 1000, 2000, 5000] as const

type PendingTopup = {
  userId: string
  topupId: string
  paymentId: string
  signature: string
}

type ActiveSheet = "add" | "claim" | null

const currency = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n)

function sourceLabel(source: string) {
  switch (source) {
    case "topup":
      return "Added to M Wallet"
    case "gift_card_claim":
      return "Gift card claimed"
    case "order_payment":
      return "Paid with M Cash"
    case "order_cancel_restore":
      return "Restored from cancelled order"
    case "order_refund":
      return "Instant refund to M Wallet"
    case "order_edit_refund":
      return "Order adjustment credit"
    case "admin_adjustment":
      return "Store credit adjustment"
    default:
      return "M Wallet activity"
  }
}

function sourceIcon(source: string) {
  switch (source) {
    case "topup":
      return { Icon: Plus, className: "bg-emerald-50 text-emerald-600" }
    case "gift_card_claim":
      return { Icon: Gift, className: "bg-pink-50 text-[#fc2779]" }
    case "order_refund":
    case "order_edit_refund":
    case "order_cancel_restore":
      return { Icon: RotateCcw, className: "bg-sky-50 text-sky-600" }
    case "order_payment":
      return { Icon: ShoppingBag, className: "bg-slate-100 text-slate-700" }
    default:
      return { Icon: Sparkles, className: "bg-amber-50 text-amber-600" }
  }
}

function groupHeadingForDate(isoDate: string): string {
  const dt = new Date(isoDate)
  if (Number.isNaN(dt.getTime())) return "Recent activity"

  const istFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
  const txDay = istFmt.format(dt)
  const now = new Date()
  const today = istFmt.format(now)
  const yesterday = istFmt.format(new Date(now.getTime() - 86_400_000))

  if (txDay === today) return "Today"
  if (txDay === yesterday) return "Yesterday"

  return dt.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  })
}

export function WalletClient({
  userId,
  userName,
  initialBalance,
  initialTransactions,
  initialClaimCode = "",
}: {
  userId: string
  userEmail?: string | null
  userName?: string | null
  initialBalance: number
  initialTransactions: WalletTransactionRow[]
  initialClaimCode?: string
}) {
  const [balance, setBalance] = useState(initialBalance)
  const [transactions, setTransactions] = useState<WalletTransactionRow[]>(initialTransactions)
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(initialClaimCode ? "claim" : null)
  const [topupAmount, setTopupAmount] = useState<number>(1000)
  const [customTopup, setCustomTopup] = useState("")
  const [topupLoading, setTopupLoading] = useState(false)
  const [pendingTopup, setPendingTopup] = useState<PendingTopup | null>(null)
  const [claimCode, setClaimCode] = useState(initialClaimCode.toUpperCase())
  const [claiming, setClaiming] = useState(false)
  const [notice, setNotice] = useState<{ type: "error" | "success" | "info"; text: string } | null>(null)
  const [filter, setFilter] = useState<"all" | "credit" | "debit">("all")

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(`wallet-topup-confirmation:${userId}`)
      if (raw) {
        const parsed = JSON.parse(raw) as PendingTopup
        if (parsed.userId === userId) {
          setPendingTopup(parsed)
          setActiveSheet("add")
        }
      }
    } catch {
      /* Storage may be unavailable in a WebView */
    }
  }, [userId])

  const refreshHistory = async () => {
    try {
      const supabase = createClient()
      const { data } = await supabase
        .from("wallet_transactions")
        .select("id, kind, source, amount, balance_before, balance_after, reference_type, reference_id, note, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(50)
      if (data && data.length > 0) {
        setTransactions(
          (data as Array<Record<string, unknown>>).map((t) => ({
            id: String(t.id),
            kind: t.kind === "debit" ? "debit" : "credit",
            source: String(t.source || ""),
            amount: Number(t.amount || 0),
            balance_before: Number(t.balance_before || 0),
            balance_after: Number(t.balance_after || 0),
            reference_type: t.reference_type ? String(t.reference_type) : null,
            reference_id: t.reference_id ? String(t.reference_id) : null,
            note: t.note ? String(t.note) : null,
            created_at: String(t.created_at || ""),
          }))
        )
      }
    } catch {
      /* Keep current client list if background refresh fails */
    }
  }

  const confirmTopup = async (confirmation: PendingTopup) => {
    setNotice(null)
    setTopupLoading(true)
    try {
      const res = await completeWalletTopup(confirmation)
      if (!res.success) throw new Error(res.message)
      try {
        sessionStorage.removeItem(`wallet-topup-confirmation:${confirmation.userId}`)
      } catch {
        /* Top-up already credited */
      }
      setPendingTopup(null)
      setBalance(res.balance)
      setActiveSheet(null)
      setTransactions((prev) => [
        {
          id: `topup-${confirmation.topupId}`,
          kind: "credit",
          source: "topup",
          amount: res.amount,
          balance_before: Math.max(0, res.balance - res.amount),
          balance_after: res.balance,
          reference_type: "wallet_topup",
          reference_id: confirmation.topupId,
          note: "Added money via Razorpay",
          created_at: new Date().toISOString(),
        },
        ...prev,
      ])
      setNotice({ type: "success", text: `${currency(res.amount)} added to your M Wallet.` })
      void refreshHistory()
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not confirm payment. Retry without paying again.",
      })
    } finally {
      setTopupLoading(false)
    }
  }

  const handleAddMoney = async (e: React.FormEvent) => {
    e.preventDefault()
    setNotice(null)
    if (pendingTopup) {
      await confirmTopup(pendingTopup)
      return
    }
    if (!Number.isSafeInteger(topupAmount) || topupAmount < 100 || topupAmount > 25000) {
      setNotice({ type: "error", text: "Enter a whole amount between ₹100 and ₹25,000" })
      return
    }

    setTopupLoading(true)
    try {
      const Checkout = await loadRazorpayCheckout()
      const res = await startWalletTopup(topupAmount)
      if (!res.success) throw new Error(res.message)

      const payment = new Checkout({
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID!,
        order_id: res.orderId,
        amount: res.amountPaise,
        currency: "INR",
        name: "THE MAKEUP STORE",
        description: "M Wallet top-up",
        webview_intent: !!(
          window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }
        ).Capacitor?.isNativePlatform?.(),
        handler: (response: PaymentConfirmation) => {
          const confirmation: PendingTopup = {
            userId: res.userId,
            topupId: res.topupId,
            paymentId: response.razorpay_payment_id,
            signature: response.razorpay_signature,
          }
          setPendingTopup(confirmation)
          try {
            sessionStorage.setItem(
              `wallet-topup-confirmation:${res.userId}`,
              JSON.stringify(confirmation)
            )
          } catch {
            /* Keep in memory for this session */
          }
          void confirmTopup(confirmation)
        },
        modal: {
          ondismiss: () => {
            setTopupLoading(false)
            setNotice({ type: "info", text: "Top-up cancelled. No amount was charged." })
          },
        },
      })
      payment.open()
    } catch (error) {
      setNotice({
        type: "error",
        text: error instanceof Error ? error.message : "Unable to start M Wallet top-up",
      })
      setTopupLoading(false)
    }
  }

  const handleClaimGiftCard = async (e: React.FormEvent) => {
    e.preventDefault()
    const code = claimCode.trim().toUpperCase()
    if (!code || claiming) return
    setNotice(null)
    setClaiming(true)
    try {
      const res = await claimGiftCardToWallet(code)
      if (!res.success) throw new Error(res.message)
      setBalance(res.balance)
      setClaimCode("")
      setActiveSheet(null)
      setTransactions((prev) => [
        {
          id: `claim-${res.code}`,
          kind: "credit",
          source: "gift_card_claim",
          amount: res.amount,
          balance_before: Math.max(0, res.balance - res.amount),
          balance_after: res.balance,
          reference_type: "gift_card",
          reference_id: res.code,
          note: `Claimed gift card ${res.code}`,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ])
      setNotice({
        type: "success",
        text: `Added ${currency(res.amount)} from gift card ${res.code} to your M Wallet.`,
      })
      void refreshHistory()
    } catch (error) {
      setNotice({
        type: "error",
        text: error instanceof Error ? error.message : "Could not claim gift card",
      })
    } finally {
      setClaiming(false)
    }
  }

  const filteredTransactions = useMemo(
    () => (filter === "all" ? transactions : transactions.filter((t) => t.kind === filter)),
    [filter, transactions]
  )

  const groupedTransactions = useMemo(() => {
    const groups: Array<{ label: string; items: WalletTransactionRow[] }> = []
    for (const tx of filteredTransactions) {
      const label = groupHeadingForDate(tx.created_at)
      const current = groups[groups.length - 1]
      if (current && current.label === label) {
        current.items.push(tx)
      } else {
        groups.push({ label, items: [tx] })
      }
    }
    return groups
  }, [filteredTransactions])

  return (
    <div className="min-h-screen bg-[#f7f5f2] text-slate-900">
      <div className="mx-auto max-w-3xl px-4 pt-5 pb-28 sm:px-6 lg:pt-10">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/profile"
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
            Account
          </Link>
          <Link
            href="/shop"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#fc2779] hover:text-[#e01567] transition-colors"
          >
            Shop &amp; Spend
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Option B: Unified Luxe Pink & Pearl M Wallet Card with Embedded Actions */}
        <section
          aria-label="M Wallet Pass"
          className="relative mt-4 overflow-hidden rounded-[28px] border border-[#E7C6D5] shadow-sm"
          style={{
            background: "linear-gradient(135deg, #fffdfb 0%, #fdf2f6 52%, #fae1eb 100%)",
          }}
        >
          {/* Decorative M Watermark */}
          <span
            aria-hidden="true"
            className="pointer-events-none select-none absolute -right-4 -top-6 text-[150px] font-black leading-none text-[#fc2779]/[0.06]"
          >
            M
          </span>

          <div className="relative px-5 pt-5 pb-6 sm:px-7 sm:pt-7">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#fc2779] text-sm font-black text-white shadow-xs">
                  M
                </span>
                <div className="min-w-0">
                  <h1 className="text-base sm:text-lg font-black tracking-tight text-slate-950 leading-none">
                    M Wallet
                  </h1>
                  {userName && (
                    <p className="mt-1 truncate text-[11px] font-medium text-[#9f5c71]">
                      {userName}
                    </p>
                  )}
                </div>
              </div>
              <span className="shrink-0 rounded-full border border-[#E7C6D5] bg-white/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#b4687d]">
                M Cash
              </span>
            </div>

            <div className="mt-6">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#b4687d]">
                Available M Cash
              </p>
              <p
                data-wallet-balance
                className="mt-1 text-4xl sm:text-5xl font-black tracking-tight tabular-nums text-slate-950"
              >
                {currency(balance)}
              </p>
              <p className="mt-2 text-xs text-slate-600">
                Instant refunds · Never expires · Max ₹50,000 ·{" "}
                <Link href="/legal/wallet-terms" className="font-semibold text-[#b4687d] underline hover:text-[#fc2779]">
                  Terms
                </Link>
              </p>
            </div>
          </div>

          {/* Embedded 2-Action Bar Inside Card */}
          <div className="relative grid grid-cols-2 gap-3 border-t border-[#ebd2de] bg-white/80 px-5 py-4 backdrop-blur-xs sm:px-7">
            <button
              type="button"
              onClick={() => setActiveSheet((prev) => (prev === "add" ? null : "add"))}
              aria-expanded={activeSheet === "add"}
              className={`flex h-11 items-center justify-center gap-2 rounded-2xl px-4 text-xs sm:text-sm font-bold transition-all active:scale-[0.98] ${
                activeSheet === "add"
                  ? "bg-[#e01567] text-white ring-2 ring-[#fc2779]/30"
                  : "bg-[#fc2779] text-white hover:bg-[#e01567] shadow-xs"
              }`}
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Add Money</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet((prev) => (prev === "claim" ? null : "claim"))}
              aria-expanded={activeSheet === "claim"}
              className={`flex h-11 items-center justify-center gap-2 rounded-2xl border px-4 text-xs sm:text-sm font-bold transition-all active:scale-[0.98] ${
                activeSheet === "claim"
                  ? "border-[#fc2779] bg-pink-50 text-[#fc2779]"
                  : "border-[#E2D6DC] bg-white text-slate-900 hover:border-slate-300"
              }`}
            >
              <Gift className="h-4 w-4 shrink-0 text-[#fc2779]" />
              <span>Redeem Gift Card</span>
            </button>
          </div>
        </section>

        <WalletPosBarcode />

        {notice && (
          <p
            role="status"
            data-wallet-notice
            className={`mt-4 rounded-2xl border px-4 py-3 text-xs font-semibold ${
              notice.type === "error"
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : notice.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            {notice.text}
          </p>
        )}

        {/* Focused Sheet: Add Money */}
        {activeSheet === "add" && (
          <form
            onSubmit={handleAddMoney}
            className="mt-4 rounded-3xl border border-[#E7C6D5] bg-white p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-pink-50 text-[#fc2779]">
                  <Plus className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-black tracking-tight text-slate-900">Add M Cash</h2>
                  <p className="text-[11px] text-slate-500">₹100 – ₹25,000 via UPI, Card, or NetBanking</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close Add Money"
                onClick={() => setActiveSheet(null)}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E7E1DA] text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {TOPUP_PRESETS.map((preset) => {
                const selected = topupAmount === preset && !customTopup
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setTopupAmount(preset)
                      setCustomTopup("")
                    }}
                    className={`h-10 rounded-xl border text-xs font-bold transition-colors ${
                      selected
                        ? "border-[#fc2779] bg-[#fc2779] text-white"
                        : "border-[#E7E1DA] bg-[#FCFBF9] text-slate-800 hover:border-slate-300"
                    }`}
                  >
                    {currency(preset)}
                  </button>
                )
              })}
            </div>

            <div className="relative">
              <label htmlFor="wallet-topup-amount" className="sr-only">
                Custom add money amount
              </label>
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                ₹
              </span>
              <input
                id="wallet-topup-amount"
                type="text"
                inputMode="numeric"
                placeholder="Or enter custom amount"
                value={customTopup}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, "")
                  setCustomTopup(val)
                  setTopupAmount(val ? Number(val) : 1000)
                }}
                className="h-11 w-full rounded-xl border border-[#E7E1DA] bg-[#FCFBF9] pl-8 pr-4 text-sm font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400 focus:border-[#fc2779] focus:bg-white"
              />
            </div>

            {pendingTopup && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                Payment captured. Tap below to finish crediting your M Wallet without paying again.
              </p>
            )}

            <button
              type={pendingTopup ? "button" : "submit"}
              onClick={pendingTopup ? () => void confirmTopup(pendingTopup) : undefined}
              disabled={topupLoading}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-[#fc2779] text-sm font-bold text-white transition-colors hover:bg-[#e01567] disabled:opacity-50"
            >
              {topupLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : pendingTopup ? (
                "Retry Top-Up Confirmation"
              ) : (
                `Add ${currency(topupAmount)}`
              )}
            </button>
          </form>
        )}

        {/* Focused Sheet: Redeem Gift Card */}
        {activeSheet === "claim" && (
          <form
            onSubmit={handleClaimGiftCard}
            className="mt-4 rounded-3xl border border-[#E7C6D5] bg-white p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-pink-50 text-[#fc2779]">
                  <Gift className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-black tracking-tight text-slate-900">
                    Redeem Gift Card to M Wallet
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Need a gift card?{" "}
                    <Link href="/gift-cards" className="font-semibold text-[#fc2779] hover:underline">
                      Buy one here
                    </Link>
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close Redeem Gift Card"
                onClick={() => setActiveSheet(null)}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E7E1DA] text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-500">
              Paste your <span className="font-mono font-semibold text-slate-700">GC-…</span> code to transfer its full value straight into M Cash.
            </p>

            <div>
              <label htmlFor="wallet-claim-code" className="sr-only">
                Gift card code
              </label>
              <input
                id="wallet-claim-code"
                type="text"
                maxLength={80}
                placeholder="Enter gift card code (e.g. GC-...)"
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value.toUpperCase())}
                className="h-11 w-full rounded-xl border border-[#E7E1DA] bg-[#FCFBF9] px-3.5 font-mono text-sm font-semibold uppercase text-slate-900 outline-none placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:text-slate-400 focus:border-[#fc2779] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={claiming || !claimCode.trim()}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white transition-colors hover:bg-slate-800 disabled:opacity-40"
            >
              {claiming ? <Loader2 className="h-4 w-4 animate-spin" /> : "Claim to M Wallet"}
            </button>
          </form>
        )}

        {/* Grouped M Wallet Passbook */}
        <section
          aria-labelledby="wallet-passbook-heading"
          className="mt-6 rounded-3xl border border-[#E7E1DA] bg-white overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E1DA] px-5 py-4">
            <h2 id="wallet-passbook-heading" className="text-sm font-black tracking-tight text-slate-900">
              Passbook
            </h2>
            <div
              className="flex items-center gap-1 rounded-full bg-[#f7f5f2] p-1 border border-[#E7E1DA]"
              role="tablist"
              aria-label="Filter M Wallet transactions"
            >
              {(
                [
                  { id: "all", label: "All" },
                  { id: "credit", label: "Added" },
                  { id: "debit", label: "Spent" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.id}
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                    filter === tab.id
                      ? "bg-[#fc2779] text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {groupedTransactions.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-sm font-semibold text-slate-700">No M Wallet activity yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Tap Add Money or Redeem Gift Card above to start using M Cash.
              </p>
            </div>
          ) : (
            <div>
              {groupedTransactions.map((group) => (
                <div key={group.label}>
                  <div className="bg-[#FCFBF9] border-b border-[#EFEAE4] px-5 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {group.label}
                  </div>
                  <ul className="divide-y divide-[#EFEAE4]">
                    {group.items.map((tx) => {
                      const isCredit = tx.kind === "credit"
                      const { Icon, className } = sourceIcon(tx.source)
                      const orderHref =
                        tx.reference_type === "order" && tx.reference_id
                          ? `/profile/orders/${tx.reference_id}`
                          : null
                      return (
                        <li key={tx.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${className}`}>
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {sourceLabel(tx.source)}
                              </p>
                              <p className="mt-0.5 truncate text-xs text-slate-500">
                                {tx.note ||
                                  new Date(tx.created_at).toLocaleTimeString("en-IN", {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                    timeZone: "Asia/Kolkata",
                                  })}
                                {orderHref && (
                                  <>
                                    {" · "}
                                    <Link href={orderHref} className="font-semibold text-[#fc2779] hover:underline">
                                      View order
                                    </Link>
                                  </>
                                )}
                              </p>
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <p
                              className={`text-sm font-bold tabular-nums ${
                                isCredit ? "text-emerald-700" : "text-slate-900"
                              }`}
                            >
                              {isCredit ? "+" : "−"}
                              {currency(tx.amount)}
                            </p>
                            <p className="text-[11px] tabular-nums text-slate-400">
                              Bal {currency(tx.balance_after)}
                            </p>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
