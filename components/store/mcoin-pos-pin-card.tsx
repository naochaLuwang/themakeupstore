"use client"

import { useState } from "react"
import { Eye, EyeOff, KeyRound, RefreshCw } from "lucide-react"
import { regenerateMcoinPosPinAction } from "@/app/actions/loyalty"

export function McoinPosPinCard({
  initialPin,
  initialLockedUntil,
}: {
  initialPin: string
  initialLockedUntil: string | null
}) {
  const [pin, setPin] = useState(initialPin)
  const [lockedUntil, setLockedUntil] = useState(initialLockedUntil)
  const [revealed, setRevealed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isLocked = Boolean(lockedUntil && new Date(lockedUntil).getTime() > Date.now())

  const handleRegenerate = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await regenerateMcoinPosPinAction()
      if (!res.success) {
        setError(res.message)
      } else {
        setPin(res.pin)
        setLockedUntil(res.lockedUntil)
        setRevealed(true)
      }
    } catch {
      setError("Could not generate a new PIN")
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4 text-amber-600" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900">In-Store MCoins PIN</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Share this 4-digit PIN at checkout to redeem MCoins
            </p>
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5">
        <span className="font-mono text-lg font-black tracking-[0.3em] text-slate-900 tabular-nums">
          {revealed ? pin : "••••"}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-slate-300"
          >
            {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {revealed ? "Hide" : "Reveal"}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRegenerate()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#fc2779] hover:text-[#fc2779] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            New PIN
          </button>
        </div>
      </div>

      {isLocked ? (
        <p className="mt-2 text-[11px] font-medium text-rose-600">
          Temporarily locked after incorrect attempts. Tap &ldquo;New PIN&rdquo; to reset.
        </p>
      ) : null}
      {error ? <p className="mt-2 text-[11px] font-medium text-rose-600">{error}</p> : null}
    </section>
  )
}
