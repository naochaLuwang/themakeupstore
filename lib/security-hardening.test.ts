// @vitest-environment node
import crypto from "crypto"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  adminFrom: vi.fn(),
  adminRpc: vi.fn(),
  serverFrom: vi.fn(),
  updateEqChain: [] as Array<{ op: string; args: unknown[] }>,
}))

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: mocks.serverFrom,
  }),
}))

vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: async () => ({
    from: mocks.adminFrom,
    rpc: mocks.adminRpc,
  }),
}))

import { getTrustedClientIp, rateLimit, rateLimitDistributed } from "@/lib/rate-limit"
import { hasValidImageSignature } from "@/lib/storage"
import { POST as whatsappWebhookPost } from "@/app/api/whatsapp/webhook/route"
import { POST as verifyPaymentPost } from "@/app/api/verify-payment/route"
import { POST as razorpayWebhookPost } from "@/app/api/webhooks/razorpay/route"

describe("Security hardening (P0 / P1 / P2)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.updateEqChain.length = 0
  })

  it("extracts trusted platform IP headers before spoofable x-forwarded-for", () => {
    const req = new Request("https://store.example", {
      headers: {
        "x-forwarded-for": "1.2.3.4",
        "x-real-ip": "198.51.100.22",
      },
    })
    expect(getTrustedClientIp(req)).toBe("198.51.100.22")

    const vercelReq = new Request("https://store.example", {
      headers: {
        "x-forwarded-for": "1.2.3.4",
        "x-real-ip": "198.51.100.22",
        "x-vercel-forwarded-for": "203.0.113.9",
      },
    })
    expect(getTrustedClientIp(vercelReq)).toBe("203.0.113.9")
  })

  it("enforces local and distributed rate limits cleanly", async () => {
    const limiter = rateLimit("sec-test-local", { windowMs: 60_000, max: 2 })
    limiter.reset("k1")
    expect(limiter.check("k1").success).toBe(true)
    expect(limiter.check("k1").success).toBe(true)
    const blocked = limiter.check("k1")
    expect(blocked.success).toBe(false)
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1)

    mocks.adminRpc.mockResolvedValueOnce({
      data: { allowed: false, remaining: 0, retry_after_seconds: 42 },
      error: null,
    })
    const dist = rateLimitDistributed("sec-test-dist", { windowMs: 60_000, max: 5 })
    await expect(dist.check("k2")).resolves.toEqual({
      success: false,
      remaining: 0,
      retryAfterSeconds: 42,
    })
  })

  it("validates image magic bytes and rejects disguised non-image files", () => {
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
    const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1])
    const svgPayload = Buffer.from("<svg><script>alert(1)</script></svg>")

    expect(hasValidImageSignature(pngHeader, "image/png")).toBe(true)
    expect(hasValidImageSignature(jpegHeader, "image/jpeg")).toBe(true)
    expect(hasValidImageSignature(svgPayload, "image/png")).toBe(false)
  })

  it("fails closed on WhatsApp webhook when webhook_secret is missing or signature is invalid", async () => {
    mocks.adminFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { is_active: true, webhook_secret: null }, error: null }),
        }),
      }),
    }))

    const req = new NextRequest("https://store.example/api/whatsapp/webhook", {
      method: "POST",
      body: JSON.stringify({ entry: [] }),
    })
    const res = await whatsappWebhookPost(req)
    expect(res.status).toBe(401)
  })

  it("requires authentication and verifies Razorpay signatures in constant time on /api/verify-payment", async () => {
    mocks.getUser.mockResolvedValueOnce({ data: { user: null } })
    const unauth = await verifyPaymentPost(
      new NextRequest("https://store.example/api/verify-payment", {
        method: "POST",
        body: JSON.stringify({}),
      })
    )
    expect(unauth.status).toBe(401)

    vi.stubEnv("RAZORPAY_KEY_SECRET", "test_secret_123")
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u-sec-1" } } })
    const sig = crypto.createHmac("sha256", "test_secret_123").update("ord_1|pay_1").digest("hex")

    const okRes = await verifyPaymentPost(
      new NextRequest("https://store.example/api/verify-payment", {
        method: "POST",
        body: JSON.stringify({
          razorpay_order_id: "ord_1",
          razorpay_payment_id: "pay_1",
          razorpay_signature: sig,
        }),
      })
    )
    expect(okRes.status).toBe(200)

    const badRes = await verifyPaymentPost(
      new NextRequest("https://store.example/api/verify-payment", {
        method: "POST",
        body: JSON.stringify({
          razorpay_order_id: "ord_1",
          razorpay_payment_id: "pay_1",
          razorpay_signature: "0".repeat(64),
        }),
      })
    )
    expect(badRes.status).toBe(400)
    vi.unstubAllEnvs()
  })

  it("guards Razorpay webhook payment status transitions against overwriting refunded or amended orders", async () => {
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "wh_secret")
    const chain = {
      eq: vi.fn((col: string, val: unknown) => {
        mocks.updateEqChain.push({ op: "eq", args: [col, val] })
        if (col === "edit_version") return Promise.resolve({ error: null })
        return chain
      }),
      in: vi.fn((col: string, val: unknown) => {
        mocks.updateEqChain.push({ op: "in", args: [col, val] })
        return chain
      }),
      neq: vi.fn((col: string, val: unknown) => {
        mocks.updateEqChain.push({ op: "neq", args: [col, val] })
        return chain
      }),
    }
    mocks.adminFrom.mockImplementation(() => ({
      update: () => chain,
    }))

    const body = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_123" } } },
    })
    const sig = crypto.createHmac("sha256", "wh_secret").update(body).digest("hex")

    const res = await razorpayWebhookPost(
      new NextRequest("https://store.example/api/webhooks/razorpay", {
        method: "POST",
        body,
        headers: { "x-razorpay-signature": sig },
      })
    )
    expect(res.status).toBe(200)
    expect(mocks.updateEqChain).toEqual([
      { op: "eq", args: ["razorpay_payment_id", "pay_123"] },
      { op: "in", args: ["payment_status", ["unpaid", "pending"]] },
      { op: "neq", args: ["status", "cancelled"] },
      { op: "eq", args: ["edit_version", 0] },
    ])
    vi.unstubAllEnvs()
  })
})
