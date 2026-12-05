"use client"

import { useRef } from "react"
import { QRCodeSVG } from "qrcode.react"
import { Download, Printer, ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { STORE_SITE_URL } from "@/lib/growth-rewards"

export function StoreQrPoster({
  discountAmount,
  minOrderAmount,
}: {
  discountAmount: number
  minOrderAmount: number
}) {
  const qrWrapperRef = useRef<HTMLDivElement>(null)
  const welcomeUrl = `${STORE_SITE_URL}/welcome`

  function downloadSvg() {
    const svg = qrWrapperRef.current?.querySelector("svg")
    if (!svg) return
    const serialized = new XMLSerializer().serializeToString(svg)
    const blob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "the-makeup-store-app-qr.svg"
    a.click()
    URL.revokeObjectURL(url)
  }

  function printPoster() {
    window.print()
  }

  return (
    <div className="rounded-2xl border bg-white p-6 md:p-8 shadow-sm space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div>
          <h2 className="text-lg font-bold text-slate-900">In-Store App QR Standee</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Print and place at your billing counter. Customers scan once to download the app and unlock ₹{discountAmount} off on ₹{minOrderAmount.toLocaleString("en-IN")}+ when they sign up.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={downloadSvg} className="rounded-xl h-10">
            <Download className="w-4 h-4 mr-1.5" />
            Download QR
          </Button>
          <Button type="button" onClick={printPoster} className="rounded-xl h-10 bg-slate-900 text-white hover:bg-slate-800">
            <Printer className="w-4 h-4 mr-1.5" />
            Print Standee
          </Button>
        </div>
      </div>

      {/* Print-ready standee card */}
      <div className="mx-auto max-w-sm rounded-3xl border-2 border-pink-200 bg-gradient-to-b from-pink-50/70 via-white to-white p-8 text-center shadow-sm print:border-slate-900 print:shadow-none">
        <p className="text-[11px] font-black uppercase tracking-[0.35em] text-[#fc2779]">
          THE MAKEUP STORE WANGKHEI
        </p>
        <h3 className="text-2xl font-black tracking-tight text-slate-900 mt-2">
          Scan &amp; Get ₹{discountAmount} Off
        </h3>
        <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
          Scan to download our app &amp; sign up to enjoy ₹{discountAmount} off your next order of ₹{minOrderAmount.toLocaleString("en-IN")}+ (valid once).
        </p>

        <div
          ref={qrWrapperRef}
          className="my-6 inline-flex rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
        >
          <QRCodeSVG
            value={welcomeUrl}
            size={196}
            level="M"
            fgColor="#0f172a"
            bgColor="#ffffff"
          />
        </div>

        <p className="text-[11px] font-semibold text-slate-500">
          Available on App Store &amp; Google Play
        </p>
        <a
          href={welcomeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 hover:text-slate-700 print:hidden"
        >
          {welcomeUrl} <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  )
}
