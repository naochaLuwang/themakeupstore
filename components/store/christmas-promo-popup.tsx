"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { X } from "lucide-react"

const STORAGE_KEY = "tms:christmas-save300-shown-v1"

export function ChristmasPromoPopup() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(STORAGE_KEY) === "1") return
    } catch {
      // Ignore storage access errors.
    }
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(STORAGE_KEY, "1")
      } catch {
        // Ignore storage access errors.
      }
      setOpen(true)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [])

  function dismiss() {
    setOpen(false)
  }

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Christmas Magic Offer — Flat ₹300 Off"
      className="fixed inset-0 z-[650] flex items-end justify-center bg-black/55 backdrop-blur-[2px] md:hidden"
      onClick={dismiss}
    >
      <div
        className="relative w-full max-w-md overflow-hidden rounded-t-3xl bg-[#fffaf4] shadow-2xl animate-in slide-in-from-bottom-6 duration-200"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={dismiss}
          aria-label="Close offer popup"
          className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/75"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="max-h-[72vh] overflow-hidden">
          <img
            src="/images/christmas-save300-popup.jpg"
            alt="Christmas Magic — Flat ₹300 Off on orders above ₹5000. Use code SAVE300"
            className="h-full w-full object-cover object-center"
          />
        </div>

        <div className="border-t border-amber-200/70 bg-[#fffaf4] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <Link
            href="/shop"
            onClick={dismiss}
            className="flex w-full items-center justify-center rounded-xl bg-[#8f1d22] px-4 py-3 text-sm font-bold tracking-wide text-white shadow-sm transition hover:bg-[#77171b] active:scale-[0.99]"
          >
            Shop All
          </Link>
        </div>
      </div>
    </div>
  )
}
