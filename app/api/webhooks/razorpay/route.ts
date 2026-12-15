import { NextRequest, NextResponse } from "next/server"
import crypto from "crypto"
import { createAdminClient } from "@/utils/supabase/admin"
import { COD_PREPAID_BONUS_COINS, isValidUuid } from "@/lib/cod-prepaid"

export async function POST(req: NextRequest) {
    try {
        const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET
        if (!webhookSecret) {
            console.error("RAZORPAY_WEBHOOK_SECRET not configured")
            return NextResponse.json({ error: "Webhook not configured" }, { status: 500 })
        }

        const body = await req.text()
        const signature = req.headers.get("x-razorpay-signature")

        if (!signature) {
            return NextResponse.json({ error: "Missing signature" }, { status: 400 })
        }

        const expected = crypto
            .createHmac("sha256", webhookSecret)
            .update(body)
            .digest("hex")

        if (!/^[a-f0-9]{64}$/i.test(signature) || !crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex'))) {
            return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
        }

        const event = JSON.parse(body)
        const supabase = await createAdminClient()

        switch (event.event) {
            case "payment.captured": {
                const payment = event.payload?.payment?.entity
                const paymentId = typeof payment?.id === "string" ? payment.id : null
                if (!paymentId) break

                const notes = payment?.notes as Record<string, unknown> | undefined
                if (
                    notes?.purpose === "cod_to_prepaid" &&
                    typeof notes?.order_id === "string" &&
                    typeof notes?.user_id === "string" &&
                    isValidUuid(notes.order_id) &&
                    isValidUuid(notes.user_id)
                ) {
                    const { error: codErr } = await supabase.rpc("complete_cod_to_prepaid", {
                        p_order_id: notes.order_id,
                        p_user_id: notes.user_id,
                        p_razorpay_payment_id: paymentId,
                        p_paid_amount: Number(payment.amount || 0) / 100,
                        p_bonus_coins: COD_PREPAID_BONUS_COINS,
                    })
                    if (codErr && !codErr.message?.includes("Only unpaid COD orders") && !codErr.message?.includes("can no longer be switched")) {
                        throw new Error(`Webhook COD prepaid update failed: ${codErr.message}`)
                    }
                    break
                }

                // Only promote unpaid/pending non-cancelled, unamended orders to paid
                // so delayed webhooks never overwrite refunded/partially_refunded/amended state.
                const { error } = await supabase
                    .from("orders")
                    .update({ payment_status: "paid" })
                    .eq("razorpay_payment_id", paymentId)
                    .in("payment_status", ["unpaid", "pending"])
                    .neq("status", "cancelled")
                    .eq("edit_version", 0)

                if (error) {
                    throw new Error(`Webhook update failed: ${error.message}`)
                }
                break
            }

            case "payment.failed": {
                const payment = event.payload?.payment?.entity
                const paymentId = typeof payment?.id === "string" ? payment.id : null
                if (!paymentId) break

                const { error } = await supabase
                    .from("orders")
                    .update({ payment_status: "failed" })
                    .eq("razorpay_payment_id", paymentId)
                    .in("payment_status", ["unpaid", "pending"])
                    .eq("edit_version", 0)

                if (error) {
                    throw new Error(`Webhook update failed: ${error.message}`)
                }
                break
            }

            default:
                // Acknowledge unknown events to prevent Razorpay retries
                break
        }

        return NextResponse.json({ status: "ok" })
    } catch (err) {
        console.error("Razorpay webhook error:", err)
        return NextResponse.json({ error: "Internal error" }, { status: 500 })
    }
}
