import { notFound } from "next/navigation"
import { createAdminClient } from "@/utils/supabase/admin"
import { DEFAULT_GROWTH_SETTINGS, normalizeReferralCode } from "@/lib/growth-rewards"
import { InviteClient } from "@/components/store/invite-client"

export default async function InviteCodePage({
  params,
}: {
  params: Promise<{ code: string }>
}) {
  const { code } = await params
  const normalized = normalizeReferralCode(code)
  if (!normalized) notFound()

  const db = await createAdminClient()
  const [{ data: referrer }, { data: settingsRow }] = await Promise.all([
    db
      .from("profiles")
      .select("id, full_name")
      .ilike("referral_code", normalized)
      .is("deleted_at", null)
      .maybeSingle(),
    db
      .from("growth_campaign_settings")
      .select("referrer_coins, welcome_discount_amount, welcome_min_order")
      .eq("id", "default")
      .maybeSingle(),
  ])

  if (!referrer) notFound()

  const firstName = referrer.full_name ? String(referrer.full_name).trim().split(/\s+/)[0] || null : null

  return (
    <InviteClient
      referralCode={normalized}
      referrerFirstName={firstName}
      discountAmount={Number(settingsRow?.welcome_discount_amount ?? DEFAULT_GROWTH_SETTINGS.welcome_discount_amount)}
      minOrderAmount={Number(settingsRow?.welcome_min_order ?? DEFAULT_GROWTH_SETTINGS.welcome_min_order)}
      referrerCoins={Number(settingsRow?.referrer_coins ?? DEFAULT_GROWTH_SETTINGS.referrer_coins)}
    />
  )
}
