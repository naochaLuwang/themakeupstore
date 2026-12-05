"use client"

import { useSyncExternalStore } from "react"
import Link from "next/link"
import { Capacitor } from "@capacitor/core"
import { ArrowRight, CheckCircle2, Smartphone, Sparkles, Ticket } from "lucide-react"
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
  detectStorePlatform,
} from "@/lib/growth-rewards"

const emptySubscribe = () => () => {}

export function WelcomeQrClient({
  discountAmount,
  minOrderAmount,
  isSignedIn,
  welcomeCode,
}: {
  discountAmount: number
  minOrderAmount: number
  isSignedIn: boolean
  welcomeCode: string | null
}) {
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

  return (
    <div className="min-h-screen bg-[#FDFBF7] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-pink-100 bg-white p-6 md:p-8 shadow-xl shadow-pink-100/40 text-center space-y-6">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-[#fc2779] to-[#d91d64] flex items-center justify-center text-white shadow-lg shadow-pink-200">
          <Sparkles className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-black uppercase tracking-[0.25em] text-[#fc2779]">
            App Welcome Exclusive
          </p>
          <h1 className="text-3xl font-black tracking-tight text-slate-900">
            Get ₹{discountAmount} Off
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Download The Makeup Store app &amp; sign up to unlock{" "}
            <strong className="text-slate-900">₹{discountAmount} off</strong> on your next purchase of{" "}
            <strong className="text-slate-900">₹{minOrderAmount.toLocaleString("en-IN")}+</strong>. Valid once per account.
          </p>
        </div>

        {isNative ? (
          isSignedIn ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                {welcomeCode ? "Your ₹200 Welcome Code is Ready" : "Welcome to the App!"}
              </div>
              {welcomeCode && (
                <div className="rounded-xl bg-white border border-dashed border-emerald-300 py-2.5 px-4 font-mono text-sm font-black tracking-wider text-slate-900">
                  {welcomeCode}
                </div>
              )}
              <div className="flex gap-2">
                <Link
                  href="/shop"
                  className="flex-1 h-11 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  Start Shopping <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href="/rewards"
                  className="h-11 px-4 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold inline-flex items-center justify-center"
                >
                  Rewards
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <Link
                href="/login?mode=signup&next=/profile/invite"
                className="w-full h-12 rounded-2xl bg-[#fc2779] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg shadow-pink-200"
              >
                <Ticket className="w-4 h-4" />
                Sign Up &amp; Claim ₹{discountAmount} Off
              </Link>
              <p className="text-[11px] text-slate-500">
                Your ₹{discountAmount} off promo code unlocks automatically as soon as you create your account.
              </p>
            </div>
          )
        ) : (
          <div className="space-y-3">
            <a
              href={primaryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-12 rounded-2xl bg-[#fc2779] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg shadow-pink-200 hover:bg-[#e01567] transition-colors"
            >
              <Smartphone className="w-4 h-4" />
              {primaryLabel}
            </a>

            <a
              href={secondaryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors"
            >
              {secondaryLabel}
            </a>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <p className="text-[11px] text-slate-500">
                After installing the app, open it and sign up — no second QR scan needed.
              </p>
              <Link
                href="/login?mode=signup&next=/profile/invite"
                className="inline-flex items-center gap-1 text-xs font-bold text-[#fc2779] hover:underline"
              >
                Already in the app? Sign up here <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
