const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "")
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

async function invokeEmailEdgeFunction(functionName: string, payload: Record<string, unknown>) {
  if (!SUPABASE_URL || !ANON_KEY) {
    console.warn("Supabase URL or ANON_KEY not set — skipping email")
    return { success: false as const, skipped: true as const }
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/${functionName}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ANON_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      const err = await res.text()
      console.error(`Edge function ${functionName} error:`, err)
      return { success: false as const, error: err }
    }

    return { success: true as const }
  } catch (err) {
    console.error(`Edge function ${functionName} send error:`, err)
    return { success: false as const, error: String(err) }
  }
}

export async function sendBackInStockEmail({
  email,
  userName,
  productName,
  variantName,
  productUrl,
  imageUrl,
}: {
  email: string
  userName: string
  productName: string
  variantName: string
  productUrl?: string
  imageUrl?: string
}) {
  return invokeEmailEdgeFunction("send-back-in-stock", {
    email,
    userName,
    productName,
    variantName,
    productUrl,
    imageUrl,
  })
}

export async function sendGiftCardEmail({
  email,
  recipientName,
  senderName,
  amount,
  code,
  message,
  redeemUrl,
}: {
  email: string
  recipientName?: string | null
  senderName?: string | null
  amount: number
  code: string
  message?: string | null
  redeemUrl?: string
}) {
  return invokeEmailEdgeFunction("send-gift-card", {
    email,
    recipientName: recipientName || undefined,
    senderName: senderName || undefined,
    amount,
    code,
    message: message || undefined,
    redeemUrl,
  })
}
