import Link from "next/link"
import { redirect } from "next/navigation"
import { ChevronLeft, Gift, ShoppingBag, Coins } from "lucide-react"
import { getMyGrowthSummary } from "@/app/actions/growth-rewards"
import { InviteEarnCard } from "@/components/store/invite-earn-card"

export default async function ProfileInvitePage() {
  const growth = await getMyGrowthSummary()
  if (!growth) redirect("/login?next=/profile/invite")

  const { referralCode, referrals, welcomeVoucher, settings } = growth

  return (
    <div className="min-h-screen bg-[#FDFBF7]">
      <div className="max-w-lg mx-auto px-4 pt-6 pb-28">
        <Link
          href="/profile"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-slate-800 mb-6"
        >
          <ChevronLeft className="w-4 h-4" /> Back to Profile
        </Link>

        <header className="mb-5">
          <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#fc2779]">
            Share &amp; Earn
          </p>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 mt-1">
            Invite &amp; Earn
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Invite friends to shop authentic beauty and earn M Coins on their first delivered order.
          </p>
        </header>

        <InviteEarnCard
          referralCode={referralCode}
          referrals={referrals}
          welcomeVoucher={welcomeVoucher}
          referrerCoins={settings.referrer_coins}
          welcomeDiscount={settings.welcome_discount_amount}
          welcomeMinOrder={settings.welcome_min_order}
          inviteEnabled={settings.invite_enabled}
        />

        {!settings.invite_enabled && !welcomeVoucher && (
          <div className="rounded-2xl border border-slate-100 bg-white p-6 text-center shadow-sm mb-6">
            <p className="text-sm font-semibold text-slate-700">Invite &amp; Earn is currently paused.</p>
            <p className="text-xs text-slate-400 mt-1">Check back soon for new referral rewards.</p>
          </div>
        )}

        <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
          <h2 className="text-[10px] font-bold text-slate-800 uppercase tracking-wider mb-3">
            How Invite &amp; Earn Works
          </h2>
          <div className="space-y-3">
            {[
              {
                icon: Gift,
                title: "1. Share your link or code",
                desc: `Send your personal code${referralCode ? ` (${referralCode})` : ""} to friends who haven't ordered yet.`,
              },
              {
                icon: ShoppingBag,
                title: `2. Friend gets ₹${settings.welcome_discount_amount} off`,
                desc: `They sign up and apply their one-time ₹${settings.welcome_discount_amount} off promo code on a ₹${settings.welcome_min_order.toLocaleString("en-IN")}+ order.`,
              },
              {
                icon: Coins,
                title: `3. You earn ${settings.referrer_coins} M Coins`,
                desc: `Once their first order is delivered or picked up, ${settings.referrer_coins} M Coins (₹${settings.referrer_coins} value) are credited automatically.`,
              },
            ].map((step) => (
              <div key={step.title} className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-pink-50 text-[#fc2779] flex items-center justify-center shrink-0 mt-0.5">
                  <step.icon className="w-3.5 h-3.5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-800">{step.title}</p>
                  <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
