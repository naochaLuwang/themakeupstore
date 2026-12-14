"use client"

import { useState, useEffect } from "react"
import { createClient } from "@/utils/supabase/client"
import type { AuthChangeEvent, Session, UserResponse } from "@supabase/supabase-js"
import { purchaseGiftCard, completeGiftCardPurchase } from "@/app/actions/gift-cards"
import { loadRazorpayCheckout, type PaymentConfirmation } from "@/lib/razorpay-checkout"
import { Check, ChevronLeft, Copy, Loader2, Share2 } from "lucide-react"
import Link from "next/link"

const PRESETS = [500, 1000, 2000, 5000] as const

type PendingGiftPayment = {
  userId: string
  purchaseId: string
  paymentId: string
  signature: string
}

const currency = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n)

function GiftCardPreview({
  amount,
  recipientName,
  message,
  code,
}: {
  amount: number
  recipientName: string
  message: string
  code?: string
}) {
  const displayAmount = Number.isFinite(amount) && amount > 0 ? currency(amount) : currency(0)

  return (
    <div
      data-gift-card-preview
      className="relative flex aspect-[1.586/1] w-full flex-col justify-between overflow-hidden rounded-[22px] border border-[#E7C9D3] text-slate-900 shadow-[0_24px_50px_-18px_rgba(190,65,110,0.24),0_4px_14px_-4px_rgba(160,120,105,0.14)]"
      style={{
        background:
          "linear-gradient(135deg, #ffffff 0%, #fdf7f2 38%, #fcebf1 74%, #f7dce6 100%)",
      }}
    >
      {/* Top rose-gold metallic foil ribbon */}
      <div
        aria-hidden
        className="h-1 w-full shrink-0"
        style={{
          background: "linear-gradient(90deg, #e3b7a4 0%, #fc2779 50%, #e3b7a4 100%)",
        }}
      />

      {/* Diagonal silk shimmer & fine inner bezel */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(118deg, transparent 28%, rgba(255,255,255,0.72) 45%, rgba(227,183,164,0.16) 53%, transparent 66%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-2.5 rounded-[14px] border border-[#DFB9AB]/45"
      />

      {/* Watermark monogram etched subtly */}
      <span
        aria-hidden
        className="pointer-events-none absolute -right-4 top-6 select-none font-daciana text-[148px] leading-none text-[#d995a8]/[0.14]"
      >
        M
      </span>

      {/* Card Body */}
      <div className="relative z-10 flex flex-1 flex-col justify-between px-6 pt-5 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-daciana text-base sm:text-lg tracking-tight text-slate-950 leading-none">
              THE MAKEUP STORE
            </p>
            <p className="mt-1.5 text-[9.5px] font-bold uppercase tracking-[0.28em] text-[#b4687d]">
              Wangkhei · Privilege E-Card
            </p>
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#fc2779] to-[#d91d64] ring-2 ring-[#E8C5B5] shadow-xs">
            <span className="font-daciana text-sm leading-none pt-0.5 text-white">M</span>
          </div>
        </div>

        <div className="my-auto py-2">
          <p className="text-[9.5px] font-bold uppercase tracking-[0.24em] text-[#9b766f]">
            Gift Value
          </p>
          <p className="mt-0.5 text-3xl sm:text-[42px] font-black tracking-tight tabular-nums leading-none text-slate-950">
            {displayAmount}
          </p>
          {(recipientName.trim() || message.trim()) && (
            <div className="mt-2.5 border-l-2 border-[#fc2779]/45 pl-2.5">
              {recipientName.trim() && (
                <p className="truncate text-xs sm:text-sm font-semibold text-slate-800">
                  For {recipientName.trim()}
                </p>
              )}
              {message.trim() && (
                <p className="mt-0.5 line-clamp-2 text-[11px] italic leading-snug text-slate-500">
                  &ldquo;{message.trim()}&rdquo;
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Frosted Metallic Strip */}
      <div className="relative z-10 flex items-center justify-between border-t border-[#E8CAD5] bg-white/70 px-6 py-3 backdrop-blur-sm text-[11px]">
        <span className="font-semibold tracking-wide text-slate-600">
          Valid across all brands
        </span>
        <span className="rounded-md border border-[#E5C4D0] bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold tracking-wider text-slate-900 shadow-2xs">
          {code || "GC-••••-••••"}
        </span>
      </div>
    </div>
  )
}

export default function GiftCardsPage() {
  const [amount, setAmount] = useState<number>(1000)
  const [customAmount, setCustomAmount] = useState("")
  const [recipientName, setRecipientName] = useState("")
  const [recipientEmail, setRecipientEmail] = useState("")
  const [message, setMessage] = useState("")
  const [loading, setLoading] = useState(false)
  const [authChecked, setAuthChecked] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const [giftNotice, setGiftNotice] = useState<{ type: "error" | "info"; text: string } | null>(null)
  const [result, setResult] = useState<{ code: string; emailSent?: boolean } | null>(null)
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingGiftPayment | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    const restore = (uid?: string) => {
      setUserId(uid || null)
      setAuthChecked(true)
      setPendingConfirmation(null)
      if (!uid) return
      try {
        const saved = sessionStorage.getItem(`gift-card-payment-confirmation:${uid}`)
        if (saved) {
          const confirmation = JSON.parse(saved)
          if (confirmation.userId === uid) setPendingConfirmation(confirmation)
        }
      } catch {
        /* Storage may be unavailable in a WebView. */
      }
    }
    void supabase.auth.getUser().then(({ data: { user } }: UserResponse) => restore(user?.id))
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) =>
      restore(session?.user.id)
    )
    return () => subscription.unsubscribe()
  }, [])

  const confirmPayment = async (confirmation: PendingGiftPayment) => {
    setGiftNotice(null)
    setLoading(true)
    try {
      const res = await completeGiftCardPurchase(confirmation)
      if (!res.success) throw new Error(res.message)
      try {
        sessionStorage.removeItem(`gift-card-payment-confirmation:${confirmation.userId}`)
      } catch {
        /* The card is already issued. */
      }
      setPendingConfirmation(null)
      setResult({ code: res.giftCard.code, emailSent: Boolean(res.emailSent) })
    } catch (error) {
      setGiftNotice({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not confirm payment. Retry confirmation without paying again.",
      })
    } finally {
      setLoading(false)
    }
  }

  const handlePreset = (val: number) => {
    setAmount(val)
    setCustomAmount("")
  }

  const handleCustomChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, "")
    setCustomAmount(val)
    setAmount(val ? Number(val) : 1000)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setGiftNotice(null)
    if (pendingConfirmation) {
      await confirmPayment(pendingConfirmation)
      return
    }
    if (amount < 100 || amount > 25000) {
      setGiftNotice({ type: "error", text: "Choose an amount between ₹100 and ₹25,000" })
      return
    }
    setLoading(true)
    try {
      const Checkout = await loadRazorpayCheckout()
      const fd = new FormData()
      fd.set("amount", String(amount))
      fd.set("recipient_name", recipientName)
      fd.set("recipient_email", recipientEmail)
      fd.set("message", message)
      const res = await purchaseGiftCard(fd)
      if (!res.success) throw new Error(res.message)
      const payment = new Checkout({
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID!,
        order_id: res.orderId,
        amount: res.amountPaise,
        currency: "INR",
        name: "THE MAKEUP STORE",
        description: "Gift card purchase",
        webview_intent: !!(
          window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }
        ).Capacitor?.isNativePlatform?.(),
        handler: (response: PaymentConfirmation) => {
          const confirmation = {
            userId: res.userId,
            purchaseId: res.purchaseId,
            paymentId: response.razorpay_payment_id,
            signature: response.razorpay_signature,
          }
          setPendingConfirmation(confirmation)
          try {
            sessionStorage.setItem(
              `gift-card-payment-confirmation:${res.userId}`,
              JSON.stringify(confirmation)
            )
          } catch {
            console.warn("Could not persist confirmation; keep this page open to retry")
          }
          void confirmPayment(confirmation)
        },
        modal: {
          ondismiss: () => {
            setLoading(false)
            setGiftNotice({ type: "info", text: "Payment cancelled. No gift card was issued." })
          },
        },
      })
      payment.open()
    } catch (error) {
      setGiftNotice({
        type: "error",
        text: error instanceof Error ? error.message : "Unable to start payment",
      })
      setLoading(false)
    }
  }

  const copyCode = async () => {
    if (!result) return
    try {
      await navigator.clipboard?.writeText(result.code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* Clipboard may be restricted in some WebViews */
    }
  }

  const shareCard = async () => {
    if (!result || typeof navigator === "undefined" || !navigator.share) return
    try {
      await navigator.share({
        title: "The Makeup Store Wangkhei Gift Card",
        text: `Here is your ${currency(amount)} gift card code for The Makeup Store Wangkhei: ${result.code}`,
        url: window.location.origin,
      })
    } catch {
      /* User dismissed share sheet */
    }
  }

  if (result) {
    const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function"
    return (
      <div className="min-h-screen bg-[#f7f5f2] text-slate-900">
        <div className="mx-auto max-w-md px-4 pt-10 pb-24 sm:px-6">
          <h1 className="text-2xl font-black tracking-tight text-slate-900">Gift card ready</h1>
          <p className="mt-1 text-sm text-slate-500">
            {result.emailSent && recipientEmail.trim()
              ? `We emailed this gift card to ${recipientEmail.trim()}. You can also copy or share the code below.`
              : "Copy or share this code with your recipient to apply at checkout."}
          </p>

          <div className="mt-6">
            <GiftCardPreview
              amount={amount}
              recipientName={recipientName}
              message={message}
              code={result.code}
            />
          </div>

          <div className="mt-5 rounded-2xl border border-[#E7E1DA] bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Code</p>
            <p
              data-issued-gift-code
              className="mt-1 select-all font-mono text-base font-bold tracking-wider text-slate-900"
            >
              {result.code}
            </p>

            {giftNotice && (
              <p
                role="status"
                className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                  giftNotice.type === "error"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                {giftNotice.text}
              </p>
            )}

            <div className="mt-4 flex gap-2.5">
              <button
                type="button"
                onClick={copyCode}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#fc2779] px-4 text-sm font-bold text-white transition-colors hover:bg-[#e01567]"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copied" : "Copy code"}
              </button>
              {canShare && (
                <button
                  type="button"
                  onClick={shareCard}
                  aria-label="Share gift card code"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E7E1DA] bg-white text-slate-700 hover:border-slate-300"
                >
                  <Share2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold">
            <Link
              href={`/wallet?claim=${encodeURIComponent(result.code)}`}
              className="text-[#fc2779] hover:underline"
            >
              Add to my wallet
            </Link>
            <Link href="/profile" className="text-slate-600 hover:text-slate-900">
              View in account
            </Link>
            <button
              type="button"
              onClick={() => {
                setResult(null)
                setGiftNotice(null)
              }}
              className="text-slate-600 hover:text-slate-900"
            >
              Buy another
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f7f5f2] text-slate-900">
      <div className="mx-auto max-w-4xl px-4 pt-6 pb-24 sm:px-6 lg:pt-10">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
          Back
        </Link>

        <div className="mt-3 mb-7">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
            Gift Cards
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Store credit redeemable online across all brands at checkout.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_1.05fr] lg:items-start">
          {/* Card Preview */}
          <div className="space-y-3 lg:sticky lg:top-24">
            <GiftCardPreview
              amount={amount}
              recipientName={recipientName}
              message={message}
            />
            <p className="text-xs leading-relaxed text-slate-500">
              Code appears right after payment so you can copy or share it directly. Unused balance stays available across orders.
            </p>
          </div>

          {/* Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[#E7E1DA] bg-white p-5 sm:p-6 space-y-5"
          >
            <div>
              <div className="flex items-baseline justify-between mb-2.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Amount
                </label>
                <span className="text-xs text-slate-400">₹100 – ₹25,000</span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {PRESETS.map((preset) => {
                  const selected = amount === preset && !customAmount
                  return (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handlePreset(preset)}
                      className={`h-11 rounded-xl border text-xs sm:text-sm font-bold transition-colors ${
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

              <div className="relative mt-2.5">
                <label htmlFor="gift-custom-amount" className="sr-only">
                  Custom amount in rupees
                </label>
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                  ₹
                </span>
                <input
                  id="gift-custom-amount"
                  type="text"
                  inputMode="numeric"
                  placeholder="Custom amount"
                  value={customAmount}
                  onChange={handleCustomChange}
                  className="h-11 w-full rounded-xl border border-[#E7E1DA] bg-[#FCFBF9] pl-8 pr-4 text-sm font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400 focus:border-[#fc2779] focus:bg-white"
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-[#E7E1DA] pt-5">
              <div>
                <label
                  htmlFor="gift-recipient-name"
                  className="mb-1 block text-xs font-medium text-slate-600"
                >
                  Recipient name (optional)
                </label>
                <input
                  id="gift-recipient-name"
                  type="text"
                  maxLength={120}
                  placeholder="Name on card"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#E7E1DA] bg-[#FCFBF9] px-3.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-[#fc2779] focus:bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="gift-recipient-email"
                  className="mb-1 block text-xs font-medium text-slate-600"
                >
                  Recipient email (optional · sends gift card directly)
                </label>
                <input
                  id="gift-recipient-email"
                  type="email"
                  maxLength={254}
                  placeholder="name@example.com"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#E7E1DA] bg-[#FCFBF9] px-3.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-[#fc2779] focus:bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="gift-message"
                  className="mb-1 block text-xs font-medium text-slate-600"
                >
                  Note (optional)
                </label>
                <textarea
                  id="gift-message"
                  maxLength={300}
                  placeholder="Add a personal message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={2}
                  className="w-full resize-none rounded-xl border border-[#E7E1DA] bg-[#FCFBF9] px-3.5 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-[#fc2779] focus:bg-white"
                />
              </div>
            </div>

            {authChecked && !userId && (
              <p data-gift-signin-prompt className="text-xs text-slate-600">
                Sign in to purchase and save this card to your account.{" "}
                <Link
                  href="/login?next=%2Fgift-cards"
                  className="font-bold text-[#fc2779] hover:underline"
                >
                  Sign in
                </Link>
              </p>
            )}

            {pendingConfirmation && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                Payment was captured. Retry below to finish issuing your gift card without paying again.
              </div>
            )}

            {giftNotice && (
              <p
                role="status"
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                  giftNotice.type === "error"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                {giftNotice.text}
              </p>
            )}

            {authChecked && !userId && !pendingConfirmation ? (
              <Link
                href="/login?next=%2Fgift-cards"
                className="flex h-12 w-full items-center justify-center rounded-xl bg-[#fc2779] text-sm font-bold text-white transition-colors hover:bg-[#e01567]"
              >
                Sign in to pay {currency(amount)}
              </Link>
            ) : (
              <button
                type={pendingConfirmation ? "button" : "submit"}
                onClick={pendingConfirmation ? () => confirmPayment(pendingConfirmation) : undefined}
                disabled={loading}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-[#fc2779] text-sm font-bold text-white transition-colors hover:bg-[#e01567] disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : pendingConfirmation ? (
                  "Retry payment confirmation"
                ) : (
                  `Pay ${currency(amount)}`
                )}
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  )
}
