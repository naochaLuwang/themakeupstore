"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { updateGrowthSettings } from "@/app/actions/growth-rewards"
import type { GrowthCampaignSettings } from "@/lib/growth-rewards"

export function GrowthSettingsForm({ settings }: { settings: GrowthCampaignSettings }) {
  const router = useRouter()
  const [inviteEnabled, setInviteEnabled] = useState(settings.invite_enabled)
  const [appQrEnabled, setAppQrEnabled] = useState(settings.app_qr_welcome_enabled)
  const [referrerCoins, setReferrerCoins] = useState(String(settings.referrer_coins))
  const [welcomeDiscount, setWelcomeDiscount] = useState(String(settings.welcome_discount_amount))
  const [welcomeMinOrder, setWelcomeMinOrder] = useState(String(settings.welcome_min_order))
  const [expiryDays, setExpiryDays] = useState(String(settings.welcome_expiry_days))
  const [saving, setSaving] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    const formData = new FormData()
    formData.append("invite_enabled", inviteEnabled ? "on" : "off")
    formData.append("app_qr_welcome_enabled", appQrEnabled ? "on" : "off")
    formData.append("referrer_coins", referrerCoins)
    formData.append("welcome_discount_amount", welcomeDiscount)
    formData.append("welcome_min_order", welcomeMinOrder)
    formData.append("welcome_expiry_days", expiryDays)

    const res = await updateGrowthSettings(formData)
    setSaving(false)
    if (res.success) {
      toast.success("Campaign settings updated")
      router.refresh()
    } else {
      toast.error(res.message || "Could not update settings")
    }
  }

  return (
    <form onSubmit={onSubmit} className="rounded-2xl border bg-white p-6 md:p-8 shadow-sm space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Campaign Rules</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Configure rewards for Invite &amp; Earn and new app signups from the in-store QR code.
        </p>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between p-4 rounded-xl border border-slate-200 bg-slate-50/50">
          <div>
            <p className="text-sm font-semibold text-slate-900">Invite &amp; Earn Enabled</p>
            <p className="text-xs text-slate-500">Show referral codes on /rewards and reward referrers on friend delivery.</p>
          </div>
          <Switch checked={inviteEnabled} onCheckedChange={setInviteEnabled} />
        </div>

        <div className="flex items-center justify-between p-4 rounded-xl border border-slate-200 bg-slate-50/50">
          <div>
            <p className="text-sm font-semibold text-slate-900">In-Store App Signup Welcome Offer</p>
            <p className="text-xs text-slate-500">Automatically issue a one-time promo code when a new user signs up in the mobile app.</p>
          </div>
          <Switch checked={appQrEnabled} onCheckedChange={setAppQrEnabled} />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="welcome_discount_amount" className="text-xs font-semibold text-slate-700">
            New User Welcome Discount (₹)
          </Label>
          <Input
            id="welcome_discount_amount"
            type="number"
            min={0}
            value={welcomeDiscount}
            onChange={(e) => setWelcomeDiscount(e.target.value)}
            className="rounded-xl"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="welcome_min_order" className="text-xs font-semibold text-slate-700">
            Minimum Order for Welcome Promo (₹)
          </Label>
          <Input
            id="welcome_min_order"
            type="number"
            min={0}
            value={welcomeMinOrder}
            onChange={(e) => setWelcomeMinOrder(e.target.value)}
            className="rounded-xl"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="referrer_coins" className="text-xs font-semibold text-slate-700">
            Referrer Bonus (M Coins)
          </Label>
          <Input
            id="referrer_coins"
            type="number"
            min={0}
            value={referrerCoins}
            onChange={(e) => setReferrerCoins(e.target.value)}
            className="rounded-xl"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="welcome_expiry_days" className="text-xs font-semibold text-slate-700">
            Welcome Code Validity (Days)
          </Label>
          <Input
            id="welcome_expiry_days"
            type="number"
            min={1}
            max={365}
            value={expiryDays}
            onChange={(e) => setExpiryDays(e.target.value)}
            className="rounded-xl"
          />
        </div>
      </div>

      <Button type="submit" disabled={saving} className="w-full h-11 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800">
        {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
        Save Campaign Settings
      </Button>
    </form>
  )
}
