"use client"

import { useRef } from "react"
import { QRCodeSVG } from "qrcode.react"
import { Download, Printer, ExternalLink, ShieldCheck, Store } from "lucide-react"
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
    <div className="rounded-2xl border bg-white p-6 md:p-8 shadow-sm space-y-6 print:border-none print:p-0 print:shadow-none print:bg-transparent">
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          html, body, #app-scroller {
            position: static !important;
            height: auto !important;
            overflow: visible !important;
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .store-qr-standee,
          .store-qr-standee * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
          .store-qr-standee {
            width: 185mm !important;
            max-width: 185mm !important;
            min-height: 270mm !important;
            margin: 0 auto !important;
            padding: 14mm 14mm !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div>
          <h2 className="text-lg font-bold text-slate-900">In-Store App QR Standee</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Print and place at your billing counter. Matches your live{" "}
            <code className="font-mono text-xs text-slate-700">/welcome</code> pass and unlocks ₹
            {discountAmount.toLocaleString("en-IN")} off on ₹{minOrderAmount.toLocaleString("en-IN")}+.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={downloadSvg} className="rounded-xl h-10">
            <Download className="w-4 h-4 mr-1.5" />
            Download QR
          </Button>
          <Button
            type="button"
            onClick={printPoster}
            className="rounded-xl h-10 bg-slate-900 text-white hover:bg-slate-800"
          >
            <Printer className="w-4 h-4 mr-1.5" />
            Print Standee
          </Button>
        </div>
      </div>

      {/* Print-ready standee matching /welcome editorial + Noir gift ticket visual language */}
      <div className="store-qr-standee mx-auto w-full max-w-[390px] rounded-[2rem] border border-pink-200/80 bg-gradient-to-b from-[#FFF7F3] via-[#FDFBF7] to-white p-6 text-center shadow-lg shadow-pink-100/40 relative overflow-hidden print:shadow-none print:border-pink-200 print:rounded-[1.5rem]">
        <div className="pointer-events-none absolute -top-16 -right-14 w-44 h-44 rounded-full bg-[#fc2779]/[0.07] blur-2xl" />

        {/* Brand Emblem Header */}
        <div className="relative flex items-center justify-center gap-3 text-left print:gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/app-icon.svg"
            alt="The Makeup Store Wangkhei"
            width={44}
            height={44}
            className="w-11 h-11 print:w-14 print:h-14 rounded-xl shadow-md shadow-pink-200/60 shrink-0"
          />
          <div>
            <p className="text-[10px] print:text-xs font-extrabold uppercase tracking-[0.22em] text-[#fc2779]">
              App Welcome Privilege
            </p>
            <p className="text-xs print:text-base font-bold text-stone-800">
              The Makeup Store · Wangkhei
            </p>
          </div>
        </div>

        {/* Headline */}
        <div className="relative mt-5 space-y-1.5 print:mt-6 print:space-y-3">
          <h3 className="text-3xl print:text-5xl font-light tracking-tight text-stone-950 leading-tight">
            Scan &amp; Get{" "}
            <span className="font-black text-[#fc2779] tabular-nums">
              ₹{discountAmount.toLocaleString("en-IN")} Off
            </span>
          </h3>
          <p className="text-xs print:text-base text-stone-600 leading-relaxed max-w-[290px] print:max-w-[460px] mx-auto">
            Download our official app &amp; create your account to unlock{" "}
            <strong className="font-semibold text-stone-900">
              ₹{discountAmount.toLocaleString("en-IN")} off
            </strong>{" "}
            on <strong className="font-semibold text-stone-900">₹{minOrderAmount.toLocaleString("en-IN")}+</strong>.
          </p>
        </div>

        {/* Noir + Rose QR Ticket */}
        <div className="relative mt-5 print:mt-6 rounded-2xl bg-[#161214] text-white p-5 print:p-8 shadow-xl shadow-stone-900/15 overflow-hidden print:shadow-none">
          <div className="pointer-events-none absolute -right-10 -top-10 w-28 h-28 rounded-full bg-[#fc2779]/25 blur-xl" />

          <div className="relative flex items-center justify-between gap-2 border-b border-dashed border-white/15 pb-3 print:pb-4 text-left">
            <div>
              <p className="text-[9px] print:text-xs font-bold uppercase tracking-[0.22em] text-pink-300">
                Scan With Camera
              </p>
              <p className="text-xs print:text-sm font-semibold text-white/95 mt-0.5">
                One-Time App Gift
              </p>
            </div>
            <span className="rounded-full bg-white/10 border border-white/15 px-2.5 py-1 print:px-4 print:py-1.5 text-[10px] print:text-xs font-semibold text-pink-100 tabular-nums shrink-0">
              Min. ₹{minOrderAmount.toLocaleString("en-IN")}
            </span>
          </div>

          {/* Crisp High-Contrast QR Stage */}
          <div className="relative mt-4 print:my-6 flex justify-center">
            <div
              ref={qrWrapperRef}
              className="relative inline-flex items-center justify-center rounded-xl bg-white p-3.5 print:p-5 shadow-inner"
            >
              <QRCodeSVG
                value={welcomeUrl}
                size={184}
                level="H"
                fgColor="#161214"
                bgColor="#ffffff"
                className="print:w-[240px] print:h-[240px]"
              />
              {/* Center brand badge overlaid (keeps exported SVG self-contained) */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-9 h-9 print:w-12 print:h-12 rounded-lg bg-white p-1 shadow-sm flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/app-icon.svg"
                    alt=""
                    width={28}
                    height={28}
                    className="w-full h-full rounded-md"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 3-Step Micro Flow */}
          <ol className="relative mt-4 grid grid-cols-3 gap-1.5 print:gap-3 text-[10px] print:text-xs text-white/80">
            <li className="rounded-lg bg-white/5 border border-white/10 py-1.5 px-1 print:py-2.5 print:px-2">
              <span className="block font-mono text-[9px] print:text-[11px] text-pink-300">01</span>
              <span className="font-semibold">Scan QR</span>
            </li>
            <li className="rounded-lg bg-white/5 border border-white/10 py-1.5 px-1 print:py-2.5 print:px-2">
              <span className="block font-mono text-[9px] print:text-[11px] text-pink-300">02</span>
              <span className="font-semibold">Install App</span>
            </li>
            <li className="rounded-lg bg-white/5 border border-white/10 py-1.5 px-1 print:py-2.5 print:px-2">
              <span className="block font-mono text-[9px] print:text-[11px] text-pink-300">03</span>
              <span className="font-semibold">Sign Up</span>
            </li>
          </ol>

          {/* Store Availability Badges */}
          <div className="relative mt-3.5 pt-3 print:mt-5 print:pt-4 border-t border-white/10 flex items-center justify-center gap-4 text-[11px] print:text-sm font-semibold text-pink-100">
            <span className="inline-flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.47-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.53 4.08ZM12.03 7.25C11.88 5.02 13.69 3.18 15.77 3c.29 2.58-2.34 4.5-3.74 4.25Z" />
              </svg>
              App Store
            </span>
            <span className="text-white/25">·</span>
            <span className="inline-flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M3 20.5v-17c0-.59.34-1.11.84-1.35L13.69 12l-9.85 9.85c-.5-.24-.84-.76-.84-1.35zm13.81-5.67l2.96 2.96c.5.5.5 1.3 0 1.8l-2.96 2.96-3.54-3.54 3.54-3.54zM5.12 3.62l9.54 9.54-3.54 3.54L3 8.58l2.12-2.12c.48-.48 1.26-.48 1.74 0l.26.26z" />
              </svg>
              Google Play
            </span>
          </div>
        </div>

        {/* Bottom Flagship Footer */}
        <div className="relative mt-4 pt-3 border-t border-stone-200/80 flex flex-col items-center gap-1.5 text-[11px] text-stone-500">
          <div className="flex items-center justify-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1 font-medium text-stone-700">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              100% Authentic
            </span>
            <span className="inline-flex items-center gap-1">
              <Store className="w-3.5 h-3.5 text-[#fc2779]" />
              Michael Plaza, Wangkhei
            </span>
          </div>
          <a
            href={welcomeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-mono text-stone-400 hover:text-stone-700 print:hidden"
          >
            {welcomeUrl} <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  )
}
