"use client"

import { useEffect, useState } from "react"
import Barcode from "react-barcode"
import { Loader2, RefreshCw, ScanBarcode } from "lucide-react"
import { generateWalletPosBarcodeAction } from "@/app/actions/wallet"

export function WalletPosBarcode() {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [token, setToken] = useState<{ code: string; expiresAt: string } | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(0)

  const loadCode = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await generateWalletPosBarcodeAction()
      if (!res.success) {
        setError(res.message)
      } else {
        setToken({ code: res.code, expiresAt: res.expiresAt })
      }
    } catch {
      setError("Could not generate store barcode")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!token) return
    const update = () => {
      const diff = Math.max(0, Math.floor((new Date(token.expiresAt).getTime() - Date.now()) / 1000))
      setSecondsLeft(diff)
    }
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [token])

  const mins = Math.floor(secondsLeft / 60)
  const secs = secondsLeft % 60
  const expired = Boolean(token && secondsLeft <= 0)

  return (
    <section className="mt-4 rounded-2xl border border-[#ebd2de] bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-[#fc2779]">
            <ScanBarcode className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Pay at Store Counter</h2>
            <p className="text-xs text-slate-500">
              Show this rotating 3-minute barcode at Wangkhei Store POS
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!open) {
              setOpen(true)
              if (!token || expired) void loadCode()
            } else {
              setOpen(false)
            }
          }}
          className="rounded-xl border border-[#E2D6DC] bg-white px-3.5 py-2 text-xs font-bold text-slate-900 transition-colors hover:border-[#fc2779] hover:text-[#fc2779]"
        >
          {open ? "Hide Barcode" : "Show Store Barcode"}
        </button>
      </div>

      {open ? (
        <div className="mt-4 rounded-2xl border border-slate-100 bg-[#fdfbf7] p-4 text-center">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-[#fc2779]" />
              Generating secure barcode…
            </div>
          ) : error ? (
            <div className="space-y-2 py-3">
              <p className="text-xs font-medium text-rose-600">{error}</p>
              <button
                type="button"
                onClick={() => void loadCode()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#fc2779] px-3 py-1.5 text-xs font-bold text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Try again
              </button>
            </div>
          ) : token ? (
            <div className="space-y-3">
              <div
                className={`inline-block rounded-xl bg-white p-3 shadow-xs ${
                  expired ? "opacity-40" : ""
                }`}
              >
                <Barcode
                  value={token.code}
                  format="CODE128"
                  height={56}
                  width={1.7}
                  fontSize={13}
                  background="#ffffff"
                  lineColor="#0f172a"
                />
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
                {expired ? (
                  <span className="font-semibold text-rose-600">
                    Code expired — refresh to generate a new one
                  </span>
                ) : (
                  <span className="font-medium text-slate-600 tabular-nums">
                    Expires in{" "}
                    <strong className="text-slate-900">
                      {mins}:{String(secs).padStart(2, "0")}
                    </strong>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void loadCode()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-[#fc2779] hover:text-[#fc2779]"
                >
                  <RefreshCw className="h-3 w-3" />
                  Refresh
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
