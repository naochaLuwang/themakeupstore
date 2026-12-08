"use server"

import { requireAdmin } from "@/lib/admin"
import { createAdminClient } from "@/utils/supabase/admin"
import { fetchOrderPromoMeta } from "@/lib/order-promo-meta"
import type { OrderPromoMeta } from "@/lib/order-promo-label"

export async function getAdminOrderPromoMeta(promoCode: string): Promise<OrderPromoMeta | null> {
    await requireAdmin()
    const db = await createAdminClient()
    return fetchOrderPromoMeta(db, promoCode)
}
