"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { motion, useReducedMotion } from "framer-motion"
import { Check, Copy, Gift, Loader2, Sparkles, Ticket, Coins } from "lucide-react"
import { toast } from "sonner"
import { claimRewardWheelSpin } from "@/app/actions/reward-wheel"
import {
  formatWheelReward,
  getSliceChance,
  getWheelTargetRotation,
  type ClaimRewardWheelResult,
  type RewardWheelData,
  type RewardWheelPromo,
} from "@/lib/reward-wheel"
import { wheelLabelPlacement, wheelSegmentPath, wheelTextColor } from "@/lib/reward-wheel-svg"

const SPIN_DURATION_MS = 3600

type SuccessfulSpin = Extract<ClaimRewardWheelResult, { ok: true }>

function formatExpiry(value: string | null) {
  if (!value) return "No expiry"
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value))
}

function PromoCodeRow({ promo, copied, onCopy }: { promo: RewardWheelPromo; copied: boolean; onCopy: (code: string) => void }) {
  const saving = promo.discount_type === "fixed"
    ? `₹${Number(promo.discount_value).toLocaleString("en-IN")} off`
    : `${Number(promo.discount_value).toLocaleString("en-IN")}% off`
  return (
    <div className="rounded-2xl border border-amber-200/30 bg-[#3B1C2E]/95 p-3.5 shadow-lg shadow-black/20" data-wheel-promo-code={promo.code}>
      <div className="flex items-center gap-2">
        <Ticket className="h-4 w-4 shrink-0 text-amber-200" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-black tracking-[0.08em] text-amber-100">{promo.code}</p>
          <p className="mt-0.5 text-[10px] leading-relaxed text-white/70">
            {saving} · {promo.min_order_amount > 0 ? `Min. spend ₹${promo.min_order_amount.toLocaleString("en-IN")}` : "No minimum spend"} · Expires {formatExpiry(promo.expires_at)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onCopy(promo.code)}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-amber-200/30 bg-white/10 px-2.5 text-[10px] font-bold text-white transition-colors hover:bg-white/20"
          aria-label={`Copy ${promo.code}`}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  )
}

export function RewardWheelCard({ data }: { data: RewardWheelData }) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const [availability, setAvailability] = useState(data.availability)
  const [rotation, setRotation] = useState(0)
  const [phase, setPhase] = useState<"idle" | "requesting" | "spinning">("idle")
  const [result, setResult] = useState<SuccessfulSpin | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [error, setError] = useState("")
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const requestRef = useRef<string | null>(null)
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const busy = phase !== "idle"

  useEffect(() => setAvailability(data.availability), [data.availability])
  useEffect(() => () => {
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current)
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
  }, [])

  async function copyCode(code: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable")
      await navigator.clipboard.writeText(code)
      setCopiedCode(code)
      toast.success("Promo code copied")
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopiedCode(null), 1800)
    } catch {
      toast.error("Could not copy the code")
    }
  }

  async function spin() {
    if (busy || !data.config.is_enabled || availability.total < 1 || data.slices.length < 1) return
    setPhase("requesting")
    setError("")
    setResult(null)
    setRevealed(false)
    setHoveredIndex(null)
    requestRef.current ||= crypto.randomUUID()

    let response: ClaimRewardWheelResult
    try {
      response = await claimRewardWheelSpin(requestRef.current)
    } catch {
      response = { ok: false, reason: "error", message: "Network interrupted. Retry to confirm this spin." }
    }

    if (!response.ok) {
      setPhase("idle")
      setError(response.message || (response.reason === "no_spins"
        ? "No spins are available right now. Your next unlock is shown below."
        : response.reason === "disabled"
        ? "The Glow Wheel is taking a short break."
        : "Unable to spin right now. Please try again."))
      if (response.reason === "no_spins") setAvailability((current) => ({ ...current, monthly: 0, orders: 0, adminTest: 0, total: 0 }))
      if (response.reason !== "error") requestRef.current = null
      return
    }

    requestRef.current = null
    setResult(response)
    setAvailability((current) => {
      const monthly = Math.max(0, current.monthly - (response.spin.claim_source === "monthly" ? 1 : 0))
      const orders = Math.max(0, current.orders - (response.spin.claim_source === "order" ? 1 : 0))
      const adminTest = Math.max(0, current.adminTest - (response.spin.claim_source === "admin_test" ? 1 : 0))
      return { ...current, monthly, orders, adminTest, total: monthly + orders + adminTest }
    })

    const selectedIndex = data.slices.findIndex((slice) => slice.id === response.spin.slice_id)
    if (selectedIndex >= 0) setRotation((current) => getWheelTargetRotation(current, selectedIndex, data.slices.length))
    setPhase("spinning")

    const reveal = () => {
      setPhase("idle")
      setRevealed(true)
      router.refresh()
    }
    if (reduceMotion) reveal()
    else revealTimerRef.current = setTimeout(reveal, SPIN_DURATION_MS)
  }

  const promo = result?.promo || (result?.spin.promo_code ? {
    id: "",
    code: result.spin.promo_code,
    discount_type: result.spin.reward_type === "promo_percent" ? "percentage" as const : "fixed" as const,
    discount_value: result.spin.reward_value,
    min_order_amount: 0,
    expires_at: null,
  } : null)

  const hoveredSlice = hoveredIndex === null ? null : data.slices[hoveredIndex] || null
  const spotlightSlice = hoveredSlice || data.slices[0] || null
  const spotlightText = result && revealed
    ? result.spin.reward_type === "coins"
      ? `+${result.spin.coins_awarded} M Coins`
      : result.spin.reward_type === "none"
      ? result.spin.slice_label
      : formatWheelReward(result.spin.reward_type, result.spin.reward_value)
    : spotlightSlice?.label || "No prizes yet"
  const spotlightMeta = result && revealed
    ? "Reward revealed at the pointer"
    : busy
    ? "Choosing your glow…"
    : hoveredSlice
    ? `${getSliceChance(hoveredSlice, data.slices).toFixed(1)}% chance · tap to preview`
    : spotlightSlice
    ? `${getSliceChance(spotlightSlice, data.slices).toFixed(1)}% chance · tap or hover a prize`
    : "Awaiting prize setup"

  return (
    <section
      aria-labelledby="glow-wheel-heading"
      data-reward-wheel
      className="relative overflow-hidden rounded-3xl border border-pink-400/25 bg-gradient-to-br from-[#1f1219] via-[#2d1423] to-[#41172f] p-5 text-white shadow-xl shadow-pink-950/15"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(360px_220px_at_10%_0%,rgba(252,39,121,0.2),transparent_70%)]" />
      <div className="relative space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-300" />
              <h2 id="glow-wheel-heading" className="text-xs font-black uppercase tracking-[0.18em] text-pink-100">Glow Wheel</h2>
            </div>
            <p className="mt-1 text-[11px] text-white/60">A little glow, chosen securely for you.</p>
          </div>
          <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-black text-amber-200" data-wheel-total>
            {availability.total} spin{availability.total === 1 ? "" : "s"}
          </span>
        </div>

        <div className={`grid gap-2 ${availability.adminTest > 0 ? "grid-cols-3" : "grid-cols-2"}`} aria-label="Available spin breakdown">
          <div className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2">
            <p className="text-[9px] font-bold uppercase tracking-wider text-white/45">Monthly</p>
            <p className="mt-0.5 text-sm font-black" data-wheel-monthly>{availability.monthly}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2">
            <p className="text-[9px] font-bold uppercase tracking-wider text-white/45">Delivered Orders</p>
            <p className="mt-0.5 text-sm font-black" data-wheel-orders>{availability.orders}</p>
          </div>
          {availability.adminTest > 0 && (
            <div className="rounded-xl border border-amber-200/25 bg-amber-200/10 px-3 py-2">
              <p className="text-[9px] font-bold uppercase tracking-wider text-amber-200/70">Admin test</p>
              <p className="mt-0.5 text-sm font-black text-amber-100" data-wheel-admin-test>{availability.adminTest}</p>
            </div>
          )}
        </div>

        <div className="relative mx-auto w-full max-w-[280px]" aria-label="Glow Wheel slices">
          <div
            data-wheel-spotlight
            className="mx-auto mb-3 w-full max-w-[240px] rounded-2xl border border-amber-200/30 bg-amber-100/10 px-3 py-2 text-center shadow-lg shadow-black/20 backdrop-blur"
          >
            <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-amber-200/70">
              {result && revealed ? "You won" : "At the pointer"}
            </p>
            <p className="mt-0.5 truncate text-sm font-black text-amber-100">{spotlightText}</p>
            <p className="mt-0.5 text-[9px] text-white/45">{spotlightMeta}</p>
          </div>

          <div className="[perspective:1100px]">
            <div className="relative transition-transform duration-500 ease-out [transform:rotateX(14deg)] hover:[transform:rotateX(6deg)_scale(1.02)]">
              <div aria-hidden className="absolute left-1/2 top-[-12px] z-30 h-0 w-0 -translate-x-1/2 border-x-[10px] border-t-[18px] border-x-transparent border-t-amber-300 drop-shadow-[0_4px_6px_rgba(0,0,0,0.45)]" />
              <div aria-hidden className="absolute inset-x-6 top-5 -bottom-2 rounded-full bg-[#7d1747] shadow-[0_27px_55px_-10px_rgba(0,0,0,0.8)]" />

              {data.slices.length > 0 ? (
                <>
                  <motion.div
                    initial={false}
                    animate={{ rotate: rotation }}
                    transition={reduceMotion ? { duration: 0 } : { duration: SPIN_DURATION_MS / 1000, ease: [0.12, 0.65, 0.12, 1] }}
                    className="relative rounded-full border-[6px] border-white/90 bg-white shadow-[0_18px_34px_-10px_rgba(0,0,0,0.65),inset_0_0_0_3px_rgba(252,39,121,0.22)]"
                  >
                    <svg
                      viewBox="0 0 200 200"
                      className="block h-auto w-full"
                      role="img"
                      aria-label={data.slices.map((slice) => slice.label).join(", ")}
                      onPointerLeave={() => setHoveredIndex(null)}
                    >
                      {data.slices.map((slice, index) => {
                        const label = wheelLabelPlacement(index, data.slices.length)
                        const highlighted = hoveredIndex === index
                        return (
                          <g
                            key={slice.id}
                            data-wheel-slice={index}
                            role="button"
                            tabIndex={0}
                            aria-label={`${slice.label}: ${formatWheelReward(slice.reward_type, slice.reward_value)}`}
                            onPointerEnter={() => { if (!busy) setHoveredIndex(index) }}
                            onFocus={() => { if (!busy) setHoveredIndex(index) }}
                            onClick={() => { if (!busy) setHoveredIndex(index) }}
                            className="cursor-pointer outline-none"
                            style={{ opacity: hoveredIndex === null || highlighted ? 1 : 0.62, transition: "opacity 180ms ease" }}
                          >
                            <path
                              d={wheelSegmentPath(index, data.slices.length)}
                              fill={slice.color}
                              stroke={highlighted ? "#FDE68A" : "#FDFBF7"}
                              strokeWidth={highlighted ? 2.2 : 0.8}
                            />
                            <text
                              x={label.x}
                              y={label.y}
                              transform={`rotate(${label.rotation} ${label.x} ${label.y})`}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fill={wheelTextColor(slice.color)}
                              fontSize={data.slices.length > 8 ? "5.8" : "6.8"}
                              fontWeight="900"
                              pointerEvents="none"
                            >
                              {slice.label.length > 22 ? `${slice.label.slice(0, 21)}…` : slice.label}
                            </text>
                          </g>
                        )
                      })}
                      <circle cx="100" cy="100" r="23" fill="#2D1423" stroke="#FDFBF7" strokeWidth="2.5" />
                      <text x="100" y="102" textAnchor="middle" dominantBaseline="middle" fill="#FC77A9" fontFamily="serif" fontSize="22" fontWeight="900">M</text>
                    </svg>
                  </motion.div>

                  <button
                    type="button"
                    onClick={spin}
                    disabled={busy || availability.total < 1 || !data.config.is_enabled}
                    aria-label="Spin now"
                    className="absolute left-1/2 top-1/2 z-20 flex h-[58px] w-[58px] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 border-white/80 bg-[#FC2779] text-white shadow-[0_8px_20px_rgba(0,0,0,0.45)] transition-transform hover:scale-105 disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    <span className="text-[9px] font-black tracking-[0.14em]">SPIN</span>
                    <span className="text-[8px] font-bold text-pink-100">M</span>
                  </button>
                </>
              ) : (
                <div className="flex aspect-square items-center justify-center rounded-full border-[6px] border-white/80 bg-white/10 p-8 text-center text-xs text-white/60">
                  No prizes configured yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {!data.config.is_enabled ? (
          <p className="rounded-xl border border-white/10 bg-white/[0.06] p-3 text-center text-xs text-white/65" role="status">
            The Glow Wheel is taking a short break. Check back soon.
          </p>
        ) : (
          <button
            type="button"
            onClick={spin}
            disabled={busy || availability.total < 1 || data.slices.length < 1}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#fc2779] px-4 text-xs font-black text-white shadow-lg shadow-pink-950/25 transition-colors hover:bg-[#e51f6d] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {phase === "requesting" ? "Checking your spin…" : phase === "spinning" ? "Spinning…" : availability.total > 0 ? "Spin the Glow Wheel" : "No Spins Available"}
          </button>
        )}

        {availability.total === 0 && data.config.is_enabled && (
          <div className="rounded-xl border border-white/10 bg-white/[0.05] p-3 text-[10px] leading-relaxed text-white/60" data-wheel-next-unlock>
            {data.config.monthly_free_spins > 0 && <p>Your next monthly spin unlocks on {data.availability.nextMonthLabel}.</p>}
            <p className="mt-1">
              {data.config.order_spin_min_amount > 0
                ? `A delivered or picked-up order of ₹${data.config.order_spin_min_amount.toLocaleString("en-IN")}+ adds another spin.`
                : "Every delivered or picked-up order adds another spin."}
            </p>
          </div>
        )}

        {error && <p className="rounded-xl border border-rose-300/20 bg-rose-400/10 p-3 text-xs text-rose-100" role="alert">{error}</p>}

        {result && revealed && (
          <div className="rounded-2xl border border-amber-200/25 bg-amber-100/10 p-4 text-center" role="status" data-wheel-result>
            {result.spin.reward_type === "coins" ? (
              <>
                <Coins className="mx-auto h-6 w-6 text-amber-300" />
                <p className="mt-2 text-lg font-black text-amber-200">You won {result.spin.coins_awarded} M Coins!</p>
                <p className="mt-1 text-[11px] text-white/65">Added instantly · New balance: {result.balance.toLocaleString("en-IN")} M Coins</p>
              </>
            ) : promo ? (
              <>
                <Gift className="mx-auto h-6 w-6 text-amber-300" />
                <p className="mt-2 text-xs font-bold text-white/70">{formatWheelReward(result.spin.reward_type, result.spin.reward_value)} unlocked</p>
                <div className="mt-3 text-left"><PromoCodeRow promo={promo} copied={copiedCode === promo.code} onCopy={copyCode} /></div>
              </>
            ) : (
              <>
                <Sparkles className="mx-auto h-6 w-6 text-pink-200" />
                <p className="mt-2 text-sm font-black">{result.spin.slice_label}</p>
                <p className="mt-1 text-[11px] text-white/60">No reward this time. Your next spin unlock is shown above.</p>
              </>
            )}
          </div>
        )}

        {data.activePromos.length > 0 && (
          <div className="space-y-2.5 rounded-2xl border border-amber-200/20 bg-black/10 p-3.5" data-wheel-active-promos>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-amber-300" />
                <p className="text-[11px] font-black uppercase tracking-[0.14em] text-amber-100">Your wheel promos</p>
              </div>
              <span className="rounded-full bg-amber-200/15 px-2 py-0.5 text-[9px] font-black text-amber-200">{data.activePromos.length} active</span>
            </div>
            {data.activePromos.map((activePromo) => (
              <PromoCodeRow key={activePromo.id} promo={activePromo} copied={copiedCode === activePromo.code} onCopy={copyCode} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
