import { NextRequest, NextResponse } from "next/server"
import crypto from "crypto"
import { createClient } from "@/utils/supabase/server"
import { rateLimitDistributed, tooManyRequestsResponse } from "@/lib/rate-limit"

const verifyLimiter = rateLimitDistributed("verify-payment", { windowMs: 60_000, max: 15 })

export async function POST(req: NextRequest) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
            return NextResponse.json({ error: "Authentication required" }, { status: 401 })
        }

        const limit = await verifyLimiter.check(user.id)
        if (!limit.success) {
            return tooManyRequestsResponse(limit.retryAfterSeconds)
        }

        const body = await req.json().catch(() => null)
        const razorpay_order_id = typeof body?.razorpay_order_id === "string" ? body.razorpay_order_id.trim() : ""
        const razorpay_payment_id = typeof body?.razorpay_payment_id === "string" ? body.razorpay_payment_id.trim() : ""
        const razorpay_signature = typeof body?.razorpay_signature === "string" ? body.razorpay_signature.trim() : ""

        if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
            return NextResponse.json({ error: "Missing payment fields" }, { status: 400 })
        }

        const secret = process.env.RAZORPAY_KEY_SECRET
        if (!secret) {
            return NextResponse.json({ error: "Payment verification unavailable" }, { status: 500 })
        }

        const expected = crypto
            .createHmac("sha256", secret)
            .update(`${razorpay_order_id}|${razorpay_payment_id}`)
            .digest("hex")

        const valid =
            /^[a-f0-9]{64}$/i.test(razorpay_signature) &&
            crypto.timingSafeEqual(Buffer.from(razorpay_signature, "hex"), Buffer.from(expected, "hex"))

        if (!valid) {
            return NextResponse.json({ error: "Signature mismatch" }, { status: 400 })
        }

        return NextResponse.json({ success: true, payment_id: razorpay_payment_id })
    } catch (err) {
        console.error("Razorpay verify error:", err)
        return NextResponse.json({ error: "Verification failed" }, { status: 500 })
    }
}
