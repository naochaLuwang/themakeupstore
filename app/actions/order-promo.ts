"use server"

import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { fetchOrderPromoMeta } from "@/lib/order-promo-meta"
import type { OrderPromoMeta } from "@/lib/order-promo-label"

export async function getCustomerOrderPromoMeta(orderId: string): Promise<OrderPromoMeta | null> {
  const cleanId = String(orderId || "").trim()
  if (!cleanId) return null

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const { data: order } = await supabase
    .from("orders")
    .select("promo_code")
    .eq("id", cleanId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (!order?.promo_code) return null

  const db = await createAdminClient()
  return fetchOrderPromoMeta(db, order.promo_code)
}
