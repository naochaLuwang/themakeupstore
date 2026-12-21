"use server"

import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { revalidatePath } from "next/cache"
import { rateLimit } from "@/lib/rate-limit"
import { randomUUID } from "node:crypto"
import { paymentClient, verifyCapturedPayment } from "@/lib/verified-payment"
import { uuidPattern } from "@/lib/checkout-pricing"

const walletLimiter = rateLimit("store-wallet", { windowMs: 60_000, max: 15 })

export interface WalletTransactionRow {
  id: string
  kind: "credit" | "debit"
  source: string
  amount: number
  balance_before: number
  balance_after: number
  reference_type: string | null
  reference_id: string | null
  note: string | null
  created_at: string
}

export async function getMyWalletData() {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return null

  const db = await createAdminClient()
  const [accountRes, txRes] = await Promise.all([
    db.from("wallet_accounts").select("balance, updated_at").eq("user_id", user.id).maybeSingle(),
    db
      .from("wallet_transactions")
      .select("id, kind, source, amount, balance_before, balance_after, reference_type, reference_id, note, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ])

  return {
    balance: Number(accountRes.data?.balance || 0),
    updatedAt: accountRes.data?.updated_at || null,
    transactions: (txRes.data || []).map((t) => ({
      ...t,
      amount: Number(t.amount || 0),
      balance_before: Number(t.balance_before || 0),
      balance_after: Number(t.balance_after || 0),
    })) as WalletTransactionRow[],
  }
}

export async function getAvailableWalletBalance(userId: string) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user || user.id !== userId) throw new Error("You can only view your own M Wallet balance")

  const db = await createAdminClient()
  const { data, error } = await db
    .from("wallet_accounts")
    .select("balance")
    .eq("user_id", userId)
    .maybeSingle()
  if (error) return 0
  return Number(data?.balance || 0)
}

export async function startWalletTopup(rawAmount: number) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return { success: false as const, message: "Please sign in" }
  if (!walletLimiter.check(`topup:${user.id}`).success) {
    return { success: false as const, message: "Too many attempts. Please try again later." }
  }

  const amount = Number(rawAmount)
  if (!Number.isSafeInteger(amount) || amount < 100 || amount > 25000) {
    return { success: false as const, message: "Enter a whole rupee amount between ₹100 and ₹25,000" }
  }

  try {
    const db = await createAdminClient()
    const { data: account } = await db
      .from("wallet_accounts")
      .select("balance")
      .eq("user_id", user.id)
      .maybeSingle()
    const currentBalance = Number(account?.balance || 0)
    if (currentBalance + amount > 50000) {
      return {
        success: false as const,
        message: `Wallet balance cannot exceed ₹50,000 (current balance ₹${currentBalance.toLocaleString("en-IN")})`,
      }
    }

    const topupId = randomUUID()
    const order = await paymentClient().orders.create({
      amount: amount * 100,
      currency: "INR",
      receipt: `wallet_${topupId.slice(0, 30)}`,
      notes: { purpose: "wallet_topup", user_id: user.id, fingerprint: topupId },
    })

    const { error } = await db.from("wallet_topups").insert({
      id: topupId,
      user_id: user.id,
      amount,
      currency: "INR",
      provider_order_id: order.id,
    })
    if (error) throw error

    return {
      success: true as const,
      userId: user.id,
      topupId,
      orderId: order.id,
      amountPaise: amount * 100,
    }
  } catch (error) {
    console.error("Wallet top-up preparation failed:", error)
    return { success: false as const, message: "Could not start wallet top-up. Please try again." }
  }
}

export async function completeWalletTopup(input: {
  topupId: string
  paymentId: string
  signature: string
}) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return { success: false as const, message: "Please sign in" }
  if (!input || !uuidPattern.test(input.topupId)) {
    return { success: false as const, message: "Invalid wallet top-up" }
  }
  if (!walletLimiter.check(`confirm:${user.id}`).success) {
    return { success: false as const, message: "Too many attempts. Please try again later." }
  }

  try {
    const db = await createAdminClient()
    const { data: topup, error } = await db
      .from("wallet_topups")
      .select("*")
      .eq("id", input.topupId)
      .eq("user_id", user.id)
      .single()
    if (error || !topup) throw new Error("Wallet top-up request not found")

    if (topup.wallet_transaction_id && topup.provider_payment_id === input.paymentId) {
      const { data: acct } = await db
        .from("wallet_accounts")
        .select("balance")
        .eq("user_id", user.id)
        .maybeSingle()
      return {
        success: true as const,
        amount: Number(topup.amount),
        balance: Number(acct?.balance || 0),
      }
    }

    await verifyCapturedPayment({
      orderId: topup.provider_order_id,
      paymentId: input.paymentId,
      signature: input.signature,
      userId: user.id,
      amountPaise: Math.round(Number(topup.amount) * 100),
      purpose: "wallet_topup",
      fingerprint: topup.id,
    })

    const { data, error: activateError } = await db.rpc("activate_paid_wallet_topup", {
      p_topup_id: topup.id,
      p_user_id: user.id,
      p_payment_id: input.paymentId,
    })
    if (activateError || !data) {
      throw new Error(activateError?.message || "Wallet top-up activation failed")
    }

    revalidatePath("/wallet")
    revalidatePath("/profile")
    revalidatePath("/checkout")

    return {
      success: true as const,
      amount: Number(data.amount || topup.amount),
      balance: Number(data.balance || 0),
    }
  } catch (error) {
    console.error("Wallet top-up confirmation failed:", error)
    return {
      success: false as const,
      message:
        error instanceof Error
          ? error.message
          : "Could not confirm payment. Retry confirmation without paying again.",
    }
  }
}

export async function claimGiftCardToWallet(code: string) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return { success: false as const, message: "Please sign in" }
  if (typeof code !== "string" || !code.trim() || code.trim().length > 80) {
    return { success: false as const, message: "Enter a valid gift card code" }
  }
  if (!walletLimiter.check(`claim:${user.id}`).success) {
    return { success: false as const, message: "Too many attempts. Please try again later." }
  }

  try {
    const db = await createAdminClient()
    const { data, error } = await db.rpc("claim_gift_card_to_wallet", {
      p_user_id: user.id,
      p_code: code.trim().toUpperCase(),
    })
    if (error || !data) {
      throw new Error(error?.message || "Could not claim gift card")
    }

    revalidatePath("/wallet")
    revalidatePath("/profile")
    revalidatePath("/checkout")
    revalidatePath("/gift-cards")

    return {
      success: true as const,
      code: String(data.code),
      amount: Number(data.amount || 0),
      balance: Number(data.balance || 0),
    }
  } catch (error) {
    return {
      success: false as const,
      message: error instanceof Error ? error.message : "Could not claim gift card",
    }
  }
}

export async function generateWalletPosBarcodeAction() {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) {
    return { success: false as const, message: "Please sign in" }
  }
  if (!walletLimiter.check(`pos-barcode:${user.id}`).success) {
    return { success: false as const, message: "Too many requests. Please wait a moment." }
  }

  const { data, error } = await auth.rpc("create_wallet_pos_token")
  if (error || !data) {
    return {
      success: false as const,
      message: error?.message || "Could not generate store barcode",
    }
  }
  const row = data as { code: string; expires_at: string }
  return {
    success: true as const,
    code: String(row.code),
    expiresAt: String(row.expires_at),
  }
}
