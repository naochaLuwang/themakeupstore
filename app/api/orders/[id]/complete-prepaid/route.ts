import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { rateLimitDistributed, tooManyRequestsResponse } from "@/lib/rate-limit"
import { paymentClient, verifyPaymentSignature } from "@/lib/verified-payment"
import { COD_PREPAID_BONUS_COINS, isValidUuid } from "@/lib/cod-prepaid"

const codPrepaidCompleteLimiter = rateLimitDistributed("cod-prepaid-complete", { windowMs: 60_000, max: 15 })

export async function POST(
    req: NextRequest,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const { id } = await context.params
        if (!isValidUuid(id)) {
            return NextResponse.json({ error: "Invalid order id" }, { status: 400 })
        }

        const auth = await createClient()
        const { data: { user } } = await auth.auth.getUser()
        if (!user) {
            return NextResponse.json({ error: "Authentication required" }, { status: 401 })
        }

        const limit = await codPrepaidCompleteLimiter.check(user.id)
        if (!limit.success) {
            return tooManyRequestsResponse(limit.retryAfterSeconds)
        }

        const body = await req.json().catch(() => null)
        const razorpay_order_id = typeof body?.razorpay_order_id === "string" ? body.razorpay_order_id.trim() : ""
        const razorpay_payment_id = typeof body?.razorpay_payment_id === "string" ? body.razorpay_payment_id.trim() : ""
        const razorpay_signature = typeof body?.razorpay_signature === "string" ? body.razorpay_signature.trim() : ""

        verifyPaymentSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)

        const client = paymentClient()
        const [payment, rzpOrder] = await Promise.all([
            client.payments.fetch(razorpay_payment_id),
            client.orders.fetch(razorpay_order_id),
        ])

        const notes = rzpOrder.notes as Record<string, string> | undefined
        if (
            payment.order_id !== razorpay_order_id ||
            notes?.purpose !== "cod_to_prepaid" ||
            notes?.order_id !== id ||
            notes?.user_id !== user.id
        ) {
            return NextResponse.json({ error: "Payment does not match this order" }, { status: 400 })
        }

        if (
            payment.status !== "captured" ||
            payment.captured !== true ||
            payment.currency !== "INR" ||
            rzpOrder.currency !== "INR" ||
            Number(payment.amount_refunded || 0) !== 0
        ) {
            return NextResponse.json({ error: "Payment has not been captured in INR" }, { status: 400 })
        }

        const paidAmountInr = Number(payment.amount) / 100
        const db = await createAdminClient()
        const { data, error } = await db.rpc("complete_cod_to_prepaid", {
            p_order_id: id,
            p_user_id: user.id,
            p_razorpay_payment_id: razorpay_payment_id,
            p_paid_amount: paidAmountInr,
            p_bonus_coins: COD_PREPAID_BONUS_COINS,
        })

        if (error) {
            console.error("complete_cod_to_prepaid RPC failed:", error)
            return NextResponse.json({ error: error.message || "Could not switch order to prepaid" }, { status: 409 })
        }

        const result = (data || {}) as { converted?: boolean; already_paid?: boolean; bonus_awarded?: number }

        revalidatePath(`/profile/orders/${id}`)
        revalidatePath("/profile/orders")
        revalidatePath("/rewards")
        revalidatePath("/admin/orders")
        revalidatePath(`/admin/orders/${id}`)

        return NextResponse.json({
            ok: true,
            converted: Boolean(result.converted),
            alreadyPaid: Boolean(result.already_paid),
            bonusCoins: Number(result.bonus_awarded || 0),
        })
    } catch (err) {
        console.error("COD prepaid completion failed:", err)
        const message = err instanceof Error ? err.message : "Could not verify payment"
        const status = message.includes("Invalid payment") || message.includes("mismatch") ? 400 : 500
        return NextResponse.json({ error: message }, { status })
    }
}
