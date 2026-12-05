"use client"

import { useEffect } from "react"
import Link from "next/link"
import { ArrowRight, Gift, Smartphone } from "lucide-react"
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
  PENDING_REFERRAL_COOKIE,
  PENDING_REFERRAL_STORAGE_KEY,
} from "@/lib/growth-rewards"

export function InviteClient({
  referralCode,
  referrerFirstName,
  discountAmount,
  minOrderAmount,
  referrerCoins,
}: {
  referralCode: string
  referrerFirstName: string | null
  discountAmount: number
  minOrderAmount: number
  referrerCoins: number
}) {
  useEffect(() => {
    try {
      localStorage.setItem(PENDING_REFERRAL_STORAGE_KEY, referralCode)
      document.cookie = `${PENDING_REFERRAL_COOKIE}=${encodeURIComponent(referralCode)}; Path=/; Max-Age=${60 * 60 * 24 * 7}; SameSite=Lax`
    } catch { /* ignore storage restrictions */ }
  }, [referralCode])

  return (
    <div className="min-h-screen bg-[#FDFBF7] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-pink-100 bg-white p-6 md:p-8 shadow-xl shadow-pink-100/40 text-center space-y-6">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-pink-50 text-[#fc2779] flex items-center justify-center">
          <Gift className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-black uppercase tracking-[0.25em] text-[#fc2779]">
            {referrerFirstName ? `Invited by ${referrerFirstName}` : "You're Invited"}
          </p>
          <h1 className="text-3xl font-black tracking-tight text-slate-900">
            Get ₹{discountAmount} Off
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sign up as a new member to get <strong className="text-slate-900">₹{discountAmount} off</strong> on your first order of{" "}
            <strong className="text-slate-900">₹{minOrderAmount.toLocaleString("en-IN")}+</strong>.{" "}
            {referrerFirstName ? `${referrerFirstName} earns` : "Your friend earns"} {referrerCoins} M Coins once your order is delivered.
          </p>
        </div>

        <div className="rounded-xl border border-dashed border-pink-200 bg-pink-50/40 px-4 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Referral Code</p>
          <p className="text-base font-mono font-black tracking-wider text-slate-900">{referralCode}</p>
        </div>

        <div className="space-y-3">
          <Link
            href={`/login?mode=signup&ref=${encodeURIComponent(referralCode)}&next=/profile/invite`}
            className="w-full h-12 rounded-2xl bg-[#fc2779] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg shadow-pink-200 hover:bg-[#e01567] transition-colors"
          >
            Sign Up &amp; Claim ₹{discountAmount} Off <ArrowRight className="w-4 h-4" />
          </Link>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-[11px] text-slate-500">Prefer the mobile app? Download and enter code {referralCode} on sign-up:</p>
            <div className="flex items-center justify-center gap-3 text-xs font-bold text-slate-700">
              <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-[#fc2779]">
                <Smartphone className="w-3.5 h-3.5" /> App Store
              </a>
              <span className="text-slate-300">·</span>
              <a href={GOOGLE_PLAY_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-[#fc2779]">
                <Smartphone className="w-3.5 h-3.5" /> Google Play
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
