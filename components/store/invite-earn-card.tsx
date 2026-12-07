"use client"

import { useState } from "react"
import Link from "next/link"
import { Capacitor } from "@capacitor/core"
import { Check, Copy, Gift, Share2, Ticket, Users } from "lucide-react"
import { toast } from "sonner"
import { STORE_SITE_URL } from "@/lib/growth-rewards"

export function InviteEarnCard({
  referralCode,
  referrals,
  welcomeVoucher,
  referrerCoins,
  welcomeDiscount,
  welcomeMinOrder,
  inviteEnabled,
}: {
  referralCode: string | null
  referrals: { invitedCount: number; pendingCount: number; rewardedCount: number; coinsEarned: number }
  welcomeVoucher: {
    code: string
    source: "app_signup" | "referral"
    discountAmount: number
    minOrderAmount: number
    expiresAt: string | null
    status: "available" | "redeemed" | "expired"
  } | null
  referrerCoins: number
  welcomeDiscount: number
  welcomeMinOrder: number
  inviteEnabled: boolean
}) {
  const [copiedKey, setCopiedKey] = useState<"welcome" | "invite" | null>(null)
  const inviteUrl = referralCode ? `${STORE_SITE_URL}/invite/${referralCode}` : `${STORE_SITE_URL}/login?mode=signup`

  async function copyText(text: string, key: "welcome" | "invite", message: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      toast.success(message)
      setTimeout(() => setCopiedKey(null), 1800)
    } catch {
      toast.error("Could not copy automatically")
    }
  }

  async function shareInvite() {
    if (!referralCode) return
    const text = `Get ₹${welcomeDiscount} off your first order (min ₹${welcomeMinOrder}) at THE MAKEUP STORE Wangkhei! Use my invite link or code ${referralCode}: ${inviteUrl}`

    try {
      if (Capacitor.isNativePlatform()) {
        const { Share } = await import("@capacitor/share")
        await Share.share({
          title: `Get ₹${welcomeDiscount} off at THE MAKEUP STORE`,
          text,
          url: inviteUrl,
          dialogTitle: "Share Invite & Earn",
        })
        return
      }
      if (navigator.share) {
        await navigator.share({
          title: `Get ₹${welcomeDiscount} off at THE MAKEUP STORE`,
          text,
          url: inviteUrl,
        })
        return
      }
    } catch {
      return
    }

    await copyText(inviteUrl, "invite", "Invite link copied!")
  }

  return (
    <div className="space-y-4 mb-6">
      {welcomeVoucher && welcomeVoucher.status === "available" && (
        <section
          data-welcome-voucher-card
          className="rounded-2xl border border-pink-200 bg-gradient-to-br from-pink-50 via-white to-rose-50/70 p-5 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#fc2779] text-white flex items-center justify-center shrink-0">
                <Ticket className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#fc2779]">
                  {welcomeVoucher.source === "referral" ? "Referral Welcome Offer" : "App Welcome Offer"}
                </p>
                <h2 className="text-sm font-black text-slate-900">
                  ₹{welcomeVoucher.discountAmount} Off Your Next Purchase
                </h2>
              </div>
            </div>
            <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              1-Time Use
            </span>
          </div>

          <p className="text-xs text-slate-600 mb-3">
            Valid on orders of ₹{welcomeVoucher.minOrderAmount.toLocaleString("en-IN")}+.{" "}
            {welcomeVoucher.source === "app_signup"
              ? "Redeemable inside The Makeup Store mobile app at checkout."
              : "Apply at checkout like a promo code."}
          </p>

          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center justify-between rounded-xl border border-dashed border-pink-300 bg-white px-3.5 py-2.5">
              <span className="text-xs font-mono font-black tracking-wider text-slate-900">
                {welcomeVoucher.code}
              </span>
              <button
                type="button"
                onClick={() => copyText(welcomeVoucher.code, "welcome", "Welcome code copied!")}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#fc2779]"
              >
                {copiedKey === "welcome" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === "welcome" ? "Copied" : "Copy"}
              </button>
            </div>
            <Link
              href="/shop"
              className="shrink-0 h-10 px-4 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center justify-center hover:bg-slate-800 transition-colors"
            >
              Shop Now
            </Link>
          </div>
        </section>
      )}

      {inviteEnabled && referralCode && (
        <section
          id="invite-earn"
          data-invite-earn-card
          className="rounded-2xl bg-white border border-slate-100 shadow-sm p-5 scroll-mt-24"
        >
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-pink-50 text-[#fc2779] flex items-center justify-center shrink-0">
                <Gift className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Invite &amp; Earn</p>
                <h2 className="text-sm font-black text-slate-900">
                  Give ₹{welcomeDiscount} Off, Get {referrerCoins} M Coins
                </h2>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed mb-4">
            Share your link with friends. They get ₹{welcomeDiscount} off their first order (min ₹{welcomeMinOrder.toLocaleString("en-IN")}), and you earn {referrerCoins} M Coins once their order is delivered.
          </p>

          <div className="flex items-center gap-2 mb-4">
            <div className="flex-1 flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Your Code</p>
                <p className="text-xs font-mono font-black text-slate-900 tracking-wider">{referralCode}</p>
              </div>
              <button
                type="button"
                onClick={() => copyText(referralCode, "invite", "Referral code copied!")}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-950"
              >
                {copiedKey === "invite" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === "invite" ? "Copied" : "Copy"}
              </button>
            </div>

            <button
              type="button"
              onClick={shareInvite}
              className="shrink-0 h-12 px-4 rounded-xl bg-[#fc2779] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#e01567] transition-colors shadow-xs"
            >
              <Share2 className="w-3.5 h-3.5" />
              Invite
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center">
            <div>
              <p className="text-sm font-black text-slate-900 tabular-nums">{referrals.invitedCount}</p>
              <p className="text-[10px] text-slate-400 font-medium inline-flex items-center gap-1 justify-center">
                <Users className="w-3 h-3" /> Invited
              </p>
            </div>
            <div>
              <p className="text-sm font-black text-amber-600 tabular-nums">{referrals.pendingCount}</p>
              <p className="text-[10px] text-slate-400 font-medium">Pending</p>
            </div>
            <div>
              <p className="text-sm font-black text-emerald-600 tabular-nums">{referrals.coinsEarned}</p>
              <p className="text-[10px] text-slate-400 font-medium">Coins Earned</p>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
