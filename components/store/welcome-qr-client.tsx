"use client"

import { useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { Capacitor } from "@capacitor/core"
import { motion, useReducedMotion } from "framer-motion"
import { ArrowRight, Check, CheckCircle2, Copy, ShieldCheck, Smartphone, Store, Ticket } from "lucide-react"
import { toast } from "sonner"
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
  detectStorePlatform,
} from "@/lib/growth-rewards"

const emptySubscribe = () => () => {}

function formatIstExpiry(iso: string | null | undefined): string | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return null
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(ms))
}

export function WelcomeQrClient({
  discountAmount,
  minOrderAmount,
  isSignedIn,
  welcomeCode,
  welcomeExpiresAt = null,
  welcomeRedeemed = false,
}: {
  discountAmount: number
  minOrderAmount: number
  isSignedIn: boolean
  welcomeCode: string | null
  welcomeExpiresAt?: string | null
  welcomeRedeemed?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const reduceMotion = useReducedMotion()

  const isNative = useSyncExternalStore(
    emptySubscribe,
    () => Capacitor.isNativePlatform(),
    () => false
  )
  const platform = useSyncExternalStore(
    emptySubscribe,
    () => detectStorePlatform(navigator.userAgent, navigator.platform, navigator.maxTouchPoints || 0),
    () => "android" as const
  )

  const primaryUrl = platform === "ios" ? APP_STORE_URL : GOOGLE_PLAY_URL
  const primaryLabel = platform === "ios" ? "Download on the App Store" : "Get it on Google Play"
  const secondaryUrl = platform === "ios" ? GOOGLE_PLAY_URL : APP_STORE_URL
  const secondaryLabel = platform === "ios" ? "Using Android? Get on Google Play" : "Using iPhone? Download on App Store"
  const formattedExpiry = formatIstExpiry(welcomeExpiresAt)

  const handleCopyCode = async () => {
    if (!welcomeCode) return
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(welcomeCode)
        setCopied(true)
        toast.success("Welcome code copied")
        setTimeout(() => setCopied(false), 2000)
      }
    } catch {
      toast.error("Could not copy code")
    }
  }

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-gradient-to-b from-[#FFF7F3] via-[#FDFBF7] to-white text-[#1A1A1A] flex flex-col justify-between relative overflow-hidden">
      {/* Subtle warm radial accents matching homepage editorial tone */}
      <div className="pointer-events-none absolute -top-28 -right-24 w-80 h-80 rounded-full bg-[#fc2779]/[0.06] blur-3xl" />
      <div className="pointer-events-none absolute top-1/3 -left-24 w-72 h-72 rounded-full bg-[#fc2779]/[0.05] blur-3xl" />

      <main className="relative max-w-6xl w-full mx-auto px-5 sm:px-8 pt-6 pb-10 sm:py-14 flex-1 flex flex-col justify-center">
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-10 items-center">
          {/* Left: Visual Store Header + Boutique Gift Pass + CTAs */}
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="lg:col-span-6 space-y-6"
          >
            {/* Brand Emblem Strip */}
            <div className="flex items-center gap-3.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/app-icon.svg"
                alt="The Makeup Store Wangkhei"
                width={48}
                height={48}
                className="w-12 h-12 rounded-2xl shadow-md shadow-pink-200/60 shrink-0"
              />
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#fc2779]">
                  App Welcome Privilege
                </p>
                <p className="text-sm font-semibold text-stone-800">
                  The Makeup Store · Wangkhei, Imphal
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <h1 className="text-3xl sm:text-5xl font-light tracking-tight text-stone-950 leading-[1.06]">
                Enjoy{" "}
                <span className="font-black text-[#fc2779] tabular-nums">
                  ₹{discountAmount.toLocaleString("en-IN")} Off
                </span>{" "}
                in the app
              </h1>
              <p className="text-sm sm:text-base text-stone-600 leading-relaxed max-w-lg">
                Download our official iOS or Android app and sign up to unlock{" "}
                <strong className="font-semibold text-stone-950">₹{discountAmount.toLocaleString("en-IN")} off</strong>{" "}
                on orders of{" "}
                <strong className="font-semibold text-stone-950">₹{minOrderAmount.toLocaleString("en-IN")}+</strong>.
              </p>
            </div>

            {/* Tactile Noir + Rose Gift Ticket */}
            <section
              aria-label="App welcome voucher"
              className="rounded-2xl bg-[#161214] text-white p-5 sm:p-6 shadow-xl shadow-stone-900/10 relative overflow-hidden"
            >
              <div className="pointer-events-none absolute -right-12 -top-12 w-36 h-36 rounded-full bg-[#fc2779]/25 blur-2xl" />

              <div className="relative flex items-start justify-between gap-4 border-b border-dashed border-white/15 pb-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-pink-300">
                    One-Time App Gift
                  </span>
                  <p className="mt-1 text-3xl sm:text-4xl font-black tracking-tight tabular-nums">
                    ₹{discountAmount.toLocaleString("en-IN")} <span className="text-base font-normal text-white/70">OFF</span>
                  </p>
                </div>
                <span className="rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-semibold text-pink-100 tabular-nums shrink-0">
                  Min. ₹{minOrderAmount.toLocaleString("en-IN")}
                </span>
              </div>

              <div className="relative pt-4">
                {isNative ? (
                  isSignedIn ? (
                    <div className="space-y-3.5">
                      <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        {welcomeRedeemed
                          ? "Welcome Code Redeemed"
                          : welcomeCode
                          ? `Your ₹${discountAmount.toLocaleString("en-IN")} Welcome Code is Ready`
                          : "Welcome to The Makeup Store App"}
                      </div>

                      {welcomeCode && (
                        <div className="rounded-xl bg-white/10 border border-white/15 px-4 py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-mono text-base font-bold tracking-widest text-white truncate">
                              {welcomeCode}
                            </p>
                            {formattedExpiry && !welcomeRedeemed && (
                              <p className="text-[11px] text-white/60 mt-0.5">
                                Valid until {formattedExpiry} (IST)
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={handleCopyCode}
                            aria-label="Copy welcome code"
                            className="shrink-0 h-9 px-3 rounded-lg bg-white text-stone-950 text-xs font-bold hover:bg-pink-50 inline-flex items-center gap-1.5 transition-colors"
                          >
                            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            {copied ? "Copied" : "Copy"}
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2.5">
                        <Link
                          href="/shop"
                          className="h-11 rounded-xl bg-[#fc2779] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 hover:bg-[#e51f6c] transition-colors"
                        >
                          Start Shopping <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                        <Link
                          href="/routine-builder"
                          className="h-11 rounded-xl bg-white/10 border border-white/15 text-white text-xs font-semibold inline-flex items-center justify-center hover:bg-white/15 transition-colors"
                        >
                          3-Step Routine
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <Link
                        href="/login?mode=signup&next=/profile/invite"
                        className="w-full h-12 rounded-xl bg-[#fc2779] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg shadow-pink-900/30 hover:bg-[#e51f6c] transition-colors"
                      >
                        <Ticket className="w-4 h-4" />
                        Sign Up &amp; Claim ₹{discountAmount.toLocaleString("en-IN")} Off
                      </Link>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/70">
                        <span>Auto-unlocks right after account creation.</span>
                        <Link href="/login?next=/profile/invite" className="font-semibold text-pink-200 hover:text-white underline underline-offset-4">
                          Sign in
                        </Link>
                      </div>
                    </div>
                  )
                ) : (
                  <div className="space-y-3">
                    <a
                      href={primaryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-12 rounded-xl bg-[#fc2779] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg shadow-pink-950/30 hover:bg-[#e51f6c] transition-colors"
                    >
                      <Smartphone className="w-4 h-4" />
                      {primaryLabel}
                    </a>

                    <a
                      href={secondaryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-10 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white/90 inline-flex items-center justify-center hover:bg-white/15 transition-colors"
                    >
                      {secondaryLabel}
                    </a>

                    <div className="pt-1 flex items-center justify-between text-[11px] text-white/60">
                      <span>Window-shopping first?</span>
                      <Link href="/shop" className="font-semibold text-pink-200 hover:text-white inline-flex items-center gap-1">
                        Browse Catalog <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Compact 3-Step Strip */}
            <ol className="grid grid-cols-3 gap-3 pt-1">
              {[
                { num: "01", title: "Install App", sub: "iOS & Android" },
                { num: "02", title: "Sign Up", sub: "Code auto-issued" },
                { num: "03", title: "Save Instantly", sub: "Apply at checkout" },
              ].map((s) => (
                <li key={s.num} className="rounded-xl bg-white/80 border border-stone-200/80 px-3 py-2.5">
                  <span className="font-mono text-[10px] font-bold text-[#fc2779]">{s.num}</span>
                  <p className="text-xs font-bold text-stone-900 mt-0.5">{s.title}</p>
                  <p className="text-[11px] text-stone-500">{s.sub}</p>
                </li>
              ))}
            </ol>
          </motion.div>

          {/* Right: Visual App Showcase using real local mobile screenshots */}
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, ease: "easeOut", delay: 0.05 }}
            className="lg:col-span-6 flex items-center justify-center"
          >
            <div className="relative w-full max-w-[440px] py-4 sm:py-6 flex items-center justify-center">
              {/* Warm architectural backdrop ring */}
              <div className="absolute inset-4 sm:inset-6 rounded-[2.5rem] bg-gradient-to-br from-[#FFE8EF] via-[#FFF4E8] to-white border border-pink-100/80" />

              <div className="relative z-10 flex items-center justify-center gap-3 sm:gap-5 px-4">
                <div className="w-[140px] sm:w-[175px] aspect-[9/16] rounded-[1.5rem] overflow-hidden border-[5px] border-stone-950 bg-stone-950 shadow-2xl -rotate-3 transition-transform duration-300 hover:rotate-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/shot1.webp"
                    alt="The Makeup Store mobile app home"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="w-[140px] sm:w-[175px] aspect-[9/16] rounded-[1.5rem] overflow-hidden border-[5px] border-stone-950 bg-stone-950 shadow-2xl rotate-3 translate-y-6 transition-transform duration-300 hover:rotate-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/shot2.webp"
                    alt="Exclusive beauty shopping inside the app"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </main>

      {/* Bottom Boutique Trust Bar */}
      <footer className="relative border-t border-stone-200/80 bg-[#FFF8F4]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>100% Authentic Luxury Beauty · Authorised Wangkhei Flagship</span>
          </div>
          <div className="flex items-center gap-2">
            <Store className="w-4 h-4 text-[#fc2779] shrink-0" />
            <span>Free 2-Hr Store Pickup at Michael Plaza, Wangkhei</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
