// @vitest-environment node
import crypto from "node:crypto"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { isEligibleForCodPrepaid } from "@/lib/cod-prepaid"
import { POST as createPrepaidOrder } from "./[id]/create-prepaid-order/route"
import { POST as completePrepaid } from "./[id]/complete-prepaid/route"

const mocks = vi.hoisted(() => ({
    getUser: vi.fn(),
    from: vi.fn(),
    rpc: vi.fn(),
    ordersCreate: vi.fn(),
    ordersFetch: vi.fn(),
    paymentsFetch: vi.fn(),
    limitCheck: vi.fn(),
}))

vi.mock("@/utils/supabase/server", () => ({
    createClient: async () => ({ auth: { getUser: mocks.getUser } }),
}))
vi.mock("@/utils/supabase/admin", () => ({
    createAdminClient: async () => ({ from: mocks.from, rpc: mocks.rpc }),
}))
vi.mock("@/lib/rate-limit", () => ({
    rateLimitDistributed: () => ({ check: mocks.limitCheck }),
    tooManyRequestsResponse: (retry: number) =>
        new Response(JSON.stringify({ error: "Too many requests", retry }), { status: 429 }),
}))
vi.mock("@/lib/verified-payment", async () => {
    const actual = await vi.importActual<typeof import("@/lib/verified-payment")>("@/lib/verified-payment")
    return {
        ...actual,
        paymentClient: () => ({
            orders: { create: mocks.ordersCreate, fetch: mocks.ordersFetch },
            payments: { fetch: mocks.paymentsFetch },
        }),
    }
})
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

const ORDER_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"

function sign(orderId: string, paymentId: string) {
    return crypto
        .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET!)
        .update(`${orderId}|${paymentId}`)
        .digest("hex")
}

beforeEach(() => {
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = "rzp_test_key"
    process.env.RAZORPAY_KEY_SECRET = "rzp_test_secret_123"
    mocks.limitCheck.mockResolvedValue({ success: true, retryAfterSeconds: 60 })
    mocks.getUser.mockResolvedValue({ data: { user: { id: USER_ID } } })
})

describe("COD to Prepaid conversion", () => {
    it("checks order eligibility accurately", () => {
        expect(isEligibleForCodPrepaid({ status: "confirmed", payment_method: "COD", payment_status: "unpaid", edit_version: 0, total: 950 })).toBe(true)
        expect(isEligibleForCodPrepaid({ status: "out_for_delivery", payment_method: "cod", payment_status: "unpaid", edit_version: 0, total: 500 })).toBe(true)
        expect(isEligibleForCodPrepaid({ status: "delivered", payment_method: "COD", payment_status: "unpaid", edit_version: 0, total: 500 })).toBe(false)
        expect(isEligibleForCodPrepaid({ status: "confirmed", payment_method: "razorpay", payment_status: "paid", edit_version: 0, total: 500 })).toBe(false)
        expect(isEligibleForCodPrepaid({ status: "confirmed", payment_method: "COD", payment_status: "unpaid", edit_version: 1, total: 500 })).toBe(false)
    })

    it("creates a Razorpay order for the exact unpaid COD order total", async () => {
        mocks.from.mockReturnValue({
            select: () => ({
                eq: () => ({
                    maybeSingle: async () => ({
                        data: {
                            id: ORDER_ID,
                            user_id: USER_ID,
                            status: "packed",
                            payment_method: "COD",
                            payment_status: "unpaid",
                            edit_version: 0,
                            total: 1299,
                            cancellation_started_at: null,
                        },
                        error: null,
                    }),
                }),
            }),
        })
        mocks.ordersCreate.mockResolvedValue({ id: "order_Test123", amount: 129900, currency: "INR" })

        const res = await createPrepaidOrder(
            new NextRequest("https://example.com", { method: "POST" }),
            { params: Promise.resolve({ id: ORDER_ID }) },
        )
        const json = await res.json()
        expect(res.status).toBe(200)
        expect(json.order_id).toBe("order_Test123")
        expect(mocks.ordersCreate).toHaveBeenCalledWith(expect.objectContaining({
            amount: 129900,
            notes: { purpose: "cod_to_prepaid", order_id: ORDER_ID, user_id: USER_ID },
        }))
    })

    it("rejects mismatched order notes on completion", async () => {
        const rzpOrderId = "order_Abc123"
        const rzpPaymentId = "pay_Xyz789"
        mocks.paymentsFetch.mockResolvedValue({
            id: rzpPaymentId,
            order_id: rzpOrderId,
            status: "captured",
            captured: true,
            currency: "INR",
            amount: 129900,
            amount_refunded: 0,
        })
        mocks.ordersFetch.mockResolvedValue({
            id: rzpOrderId,
            currency: "INR",
            notes: { purpose: "checkout", order_id: ORDER_ID, user_id: USER_ID },
        })

        const req = new NextRequest("https://example.com", {
            method: "POST",
            body: JSON.stringify({
                razorpay_order_id: rzpOrderId,
                razorpay_payment_id: rzpPaymentId,
                razorpay_signature: sign(rzpOrderId, rzpPaymentId),
            }),
        })
        const res = await completePrepaid(req, { params: Promise.resolve({ id: ORDER_ID }) })
        expect(res.status).toBe(400)
        expect(mocks.rpc).not.toHaveBeenCalled()
    })

    it("verifies signature and awards bonus coins via complete_cod_to_prepaid RPC", async () => {
        const rzpOrderId = "order_Abc123"
        const rzpPaymentId = "pay_Xyz789"
        mocks.paymentsFetch.mockResolvedValue({
            id: rzpPaymentId,
            order_id: rzpOrderId,
            status: "captured",
            captured: true,
            currency: "INR",
            amount: 129900,
            amount_refunded: 0,
        })
        mocks.ordersFetch.mockResolvedValue({
            id: rzpOrderId,
            currency: "INR",
            notes: { purpose: "cod_to_prepaid", order_id: ORDER_ID, user_id: USER_ID },
        })
        mocks.rpc.mockResolvedValue({ data: { converted: true, already_paid: false, bonus_awarded: 25 }, error: null })

        const req = new NextRequest("https://example.com", {
            method: "POST",
            body: JSON.stringify({
                razorpay_order_id: rzpOrderId,
                razorpay_payment_id: rzpPaymentId,
                razorpay_signature: sign(rzpOrderId, rzpPaymentId),
            }),
        })
        const res = await completePrepaid(req, { params: Promise.resolve({ id: ORDER_ID }) })
        const json = await res.json()
        expect(res.status).toBe(200)
        expect(json).toEqual({ ok: true, converted: true, alreadyPaid: false, bonusCoins: 25 })
        expect(mocks.rpc).toHaveBeenCalledWith("complete_cod_to_prepaid", {
            p_order_id: ORDER_ID,
            p_user_id: USER_ID,
            p_razorpay_payment_id: rzpPaymentId,
            p_paid_amount: 1299,
            p_bonus_coins: 25,
        })
    })
})
