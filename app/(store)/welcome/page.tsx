import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { DEFAULT_GROWTH_SETTINGS } from "@/lib/growth-rewards"
import { WelcomeQrClient } from "@/components/store/welcome-qr-client"

export default async function WelcomeQrPage() {
  const supabase = await createClient()
  const adminDb = await createAdminClient()

  const [{ data: { user } }, { data: settingsRow }] = await Promise.all([
    supabase.auth.getUser(),
    adminDb
      .from("growth_campaign_settings")
      .select("welcome_discount_amount, welcome_min_order")
      .eq("id", "default")
      .maybeSingle(),
  ])

  let welcomeCode: string | null = null
  let welcomeExpiresAt: string | null = null
  let welcomeRedeemed = false

  if (user) {
    const { data: voucher } = await adminDb
      .from("welcome_vouchers")
      .select("code, promo_codes(expires_at, used_count)")
      .eq("user_id", user.id)
      .maybeSingle()

    if (voucher) {
      welcomeCode = voucher.code || null
      const promoMeta = Array.isArray(voucher.promo_codes)
        ? voucher.promo_codes[0] || null
        : (voucher.promo_codes as { expires_at?: string | null; used_count?: number | null } | null)
      welcomeExpiresAt = promoMeta?.expires_at || null
      welcomeRedeemed = Number(promoMeta?.used_count || 0) >= 1
    }
  }

  return (
    <WelcomeQrClient
      discountAmount={Number(settingsRow?.welcome_discount_amount ?? DEFAULT_GROWTH_SETTINGS.welcome_discount_amount)}
      minOrderAmount={Number(settingsRow?.welcome_min_order ?? DEFAULT_GROWTH_SETTINGS.welcome_min_order)}
      isSignedIn={!!user}
      welcomeCode={welcomeCode}
      welcomeExpiresAt={welcomeExpiresAt}
      welcomeRedeemed={welcomeRedeemed}
    />
  )
}
