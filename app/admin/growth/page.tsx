import Link from "next/link"
import { getGrowthAdminReport } from "@/app/actions/growth-rewards"
import { StoreQrPoster } from "@/components/admin/store-qr-poster"
import { GrowthSettingsForm } from "./settings-form"

export default async function AdminGrowthPage() {
  const report = await getGrowthAdminReport()
  const { settings, stats } = report

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight text-slate-900">Invite &amp; App QR</h1>
          <p className="text-sm text-slate-500">
            Manage Invite &amp; Earn referrals and print your counter QR poster for ₹{settings.welcome_discount_amount} off app signups
          </p>
        </div>
        <Link
          href="/admin/welcome-promos"
          className="rounded-xl h-10 px-4 border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 inline-flex items-center"
        >
          Welcome &amp; Device Tracker →
        </Link>
      </div>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:hidden">
        {[
          { label: "Total Referrals", value: stats.invitedCount, sub: `${stats.pendingCount} pending delivery` },
          { label: "Referrals Rewarded", value: stats.rewardedCount, sub: `${stats.coinsEarned.toLocaleString("en-IN")} M Coins awarded` },
          { label: "Welcome Codes Issued", value: stats.vouchersClaimed, sub: `${stats.appSignupVouchers} app · ${stats.referralVouchers} referral` },
          { label: "Welcome Codes Redeemed", value: stats.vouchersRedeemed, sub: `₹${settings.welcome_discount_amount} off on ₹${settings.welcome_min_order}+` },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl border bg-white p-5 shadow-sm">
            <dt className="text-xs font-medium text-slate-500">{stat.label}</dt>
            <dd className="mt-2 text-2xl font-black tracking-tight text-slate-900 tabular-nums">
              {stat.value.toLocaleString("en-IN")}
            </dd>
            <p className="mt-1 text-xs text-slate-400">{stat.sub}</p>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 xl:grid-cols-[1fr_440px] items-start">
        <div className="print:hidden">
          <GrowthSettingsForm settings={settings} />
        </div>
        <StoreQrPoster
          discountAmount={settings.welcome_discount_amount}
          minOrderAmount={settings.welcome_min_order}
        />
      </div>
    </div>
  )
}
