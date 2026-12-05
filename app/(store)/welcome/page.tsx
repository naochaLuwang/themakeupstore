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
  if (user) {
    const { data: voucher } = await adminDb
      .from("welcome_vouchers")
      .select("code")
      .eq("user_id", user.id)
      .maybeSingle()
    welcomeCode = voucher?.code || null
  }

  return (
    <WelcomeQrClient
      discountAmount={Number(settingsRow?.welcome_discount_amount ?? DEFAULT_GROWTH_SETTINGS.welcome_discount_amount)}
      minOrderAmount={Number(settingsRow?.welcome_min_order ?? DEFAULT_GROWTH_SETTINGS.welcome_min_order)}
      isSignedIn={!!user}
      welcomeCode={welcomeCode}
    />
  )
}
