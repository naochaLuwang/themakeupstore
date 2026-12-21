"use client"

import { useState } from "react"
import Barcode from "react-barcode"
import { Check, Copy, ScanBarcode, X } from "lucide-react"

export function MemberIdBadge({
  memberCode,
  memberName,
}: {
  memberCode: string
  memberName?: string | null
}) {
  const [copied, setCopied] = useState(false)
  const [open, setOpen] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(memberCode)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Ignore clipboard failures in restricted WebViews.
    }
  }

  return (
    <>
      <div className="mt-1 inline-flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Open scannable Member ID barcode"
          className="inline-flex items-center gap-1.5 rounded-full border border-pink-200/80 bg-pink-50/70 px-2.5 py-0.5 text-[10.5px] font-bold text-[#fc2779] transition-colors hover:border-[#fc2779]"
        >
          <span className="text-[9.5px] uppercase tracking-wider text-pink-500">
            Member ID
          </span>
          <span className="font-mono tracking-wider text-slate-900">
            {memberCode}
          </span>
          <ScanBarcode className="h-3 w-3 text-[#fc2779]" />
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Copy Member ID"
          title="Copy Member ID"
          className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#E7E1DA] bg-white text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-900"
        >
          {copied ? (
            <Check className="h-3 w-3 text-emerald-600" />
          ) : (
            <Copy className="h-2.5 w-2.5" />
          )}
        </button>
      </div>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Member ID pass"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-[#fdfbf7] px-5 py-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#fc2779]">
                  THE MAKEUP STORE
                </p>
                <h2 className="text-sm font-black text-slate-900">
                  Member ID Pass
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-6 text-center">
              {memberName ? (
                <p className="text-sm font-bold text-slate-900">{memberName}</p>
              ) : null}

              <div className="inline-block rounded-2xl border border-slate-100 bg-white p-3 shadow-xs">
                <Barcode
                  value={memberCode}
                  format="CODE128"
                  height={60}
                  width={1.8}
                  fontSize={13}
                  background="#ffffff"
                  lineColor="#0f172a"
                />
              </div>

              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-800 transition-colors hover:border-[#fc2779] hover:text-[#fc2779]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy {memberCode}
                    </>
                  )}
                </button>
              </div>

              <p className="text-xs text-slate-500">
                Show this barcode or Member ID at Wangkhei Store POS to link your in-store purchase.
              </p>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
