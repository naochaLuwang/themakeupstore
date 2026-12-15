import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { rateLimitDistributed, tooManyRequestsResponse } from "@/lib/rate-limit"
import { paymentClient } from "@/lib/verified-payment"
import { isEligibleForCodPrepaid, isValidUuid } from "@/lib/cod-prepaid"

const codPrepaidOrderLimiter = rateLimitDistributed("cod-prepaid-order", { windowMs: 60_000, max: 10 })

export async function POST(
    _req: NextRequest,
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

        const limit = await codPrepaidOrderLimiter.check(user.id)
        if (!limit.success) {
            return tooManyRequestsResponse(limit.retryAfterSeconds)
        }

        const db = await createAdminClient()
        const { data: order, error } = await db
            .from("orders")
            .select("id, user_id, status, payment_method, payment_status, edit_version, total, cancellation_started_at")
            .eq("id", id)
            .maybeSingle()

        if (error || !order) {
            return NextResponse.json({ error: "Order not found" }, { status: 404 })
        }
        if (order.user_id !== user.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
        }
        if (!isEligibleForCodPrepaid(order)) {
            return NextResponse.json(
                { error: "This order is no longer eligible to switch to online payment" },
                { status: 409 },
            )
        }

        const amountPaise = Math.round(Number(order.total) * 100)
        if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) {
            return NextResponse.json({ error: "Invalid order total for online payment" }, { status: 400 })
        }

        const rzpOrder = await paymentClient().orders.create({
            amount: amountPaise,
            currency: "INR",
            receipt: `cod_pre_${id.slice(0, 8)}_${Date.now()}`,
            notes: {
                purpose: "cod_to_prepaid",
                order_id: id,
                user_id: user.id,
            },
        })

        return NextResponse.json({
            order_id: rzpOrder.id,
            amount: rzpOrder.amount,
            currency: rzpOrder.currency,
            total: Number(order.total),
        })
    } catch (err) {
        console.error("COD prepaid order creation failed:", err)
        return NextResponse.json(
            { error: err instanceof Error ? err.message : "Unable to start online payment" },
            { status: 500 },
        )
    }
}
