import "server-only"
import { createAdminClient } from "@/utils/supabase/admin"

export interface AvailableGiftCard {
  id: string
  code: string
  remaining_balance: number
  original_balance: number
  expires_at: string | null
}

export async function readAvailableCheckoutGiftCards(
  userId: string,
  verifiedEmail?: string | null
): Promise<AvailableGiftCard[]> {
  if (!userId) return []

  try {
    const db = await createAdminClient()
    const normalizedEmail = verifiedEmail?.trim().toLowerCase() || ""
    const selectCols = "id, code, remaining_balance, original_balance, expires_at"

    const [purchasedRes, giftedRes] = await Promise.all([
      db
        .from("gift_cards")
        .select(selectCols)
        .eq("purchased_by", userId)
        .eq("status", "active")
        .gt("remaining_balance", 0)
        .limit(10),
      normalizedEmail
        ? db
            .from("gift_cards")
            .select(selectCols)
            .ilike("recipient_email", normalizedEmail)
            .eq("status", "active")
            .gt("remaining_balance", 0)
            .limit(10)
        : Promise.resolve({ data: [] as AvailableGiftCard[] }),
    ])

    const byId = new Map<string, AvailableGiftCard>()
    const nowMs = Date.now()
    for (const row of [...(purchasedRes.data || []), ...(giftedRes.data || [])]) {
      const card = row as AvailableGiftCard
      if (!card?.id || !card?.code) continue
      if (card.expires_at && Date.parse(card.expires_at) <= nowMs) continue
      if (Number(card.remaining_balance || 0) <= 0) continue
      byId.set(card.id, {
        ...card,
        remaining_balance: Number(card.remaining_balance),
        original_balance: Number(card.original_balance || card.remaining_balance),
      })
    }

    return [...byId.values()].sort(
      (a, b) => b.remaining_balance - a.remaining_balance
    )
  } catch {
    return []
  }
}

export async function readUserWalletBalance(userId: string): Promise<number> {
  if (!userId) return 0
  try {
    const db = await createAdminClient()
    const { data } = await db
      .from("wallet_accounts")
      .select("balance")
      .eq("user_id", userId)
      .maybeSingle()
    return Number(data?.balance || 0)
  } catch {
    return 0
  }
}
