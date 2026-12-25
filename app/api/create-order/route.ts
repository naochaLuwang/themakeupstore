import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { rateLimitDistributed, tooManyRequestsResponse } from "@/lib/rate-limit"
import { checkoutQuote, normalizeSinglePromoCode } from "@/lib/checkout-pricing"
import { paymentClient, quoteFingerprint } from "@/lib/verified-payment"
import { CartStockError } from "@/lib/cart-stock"
import {
    buildTmsHoldLines,
    getTmsManagedVariantIds,
    isTmsIntegrationEnabled,
    reserveOnlineHold,
} from "@/lib/tms-inventory"

const orderLimiter = rateLimitDistributed("create-order", { windowMs: 60_000, max: 10 })

export async function POST(req: NextRequest) {
    try {
        const auth = await createClient()
        const { data: { user } } = await auth.auth.getUser()
        if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
        const limit = await orderLimiter.check(user.id)
        if (!limit.success) return tooManyRequestsResponse(limit.retryAfterSeconds)
        const raw = await req.json()
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 })
        }
        const promoCode = normalizeSinglePromoCode(raw.promoCode, raw.promoCodes)
        const isPickup = raw.fulfillmentType === 'pickup'
        const input = {
            fulfillmentType: (isPickup ? 'pickup' : 'delivery') as 'delivery' | 'pickup',
            shippingMethodId: isPickup ? '' : raw.shippingMethodId,
            pincode: isPickup ? '795005' : String(raw.pincode || ''),
            promoCode, giftCardCode: raw.giftCardCode || undefined,
            walletAmount: Number(raw.walletDiscount || 0),
            coinAmount: raw.coinDiscount || 0,
            isNativeApp: Boolean(raw.isNativeApp),
        }
        const db = await createAdminClient()
        const quote = await checkoutQuote(db, user.id, raw.cartItems, input)
        const fingerprint=quoteFingerprint(quote,input)
        if (raw.quoteFingerprint !== fingerprint) return NextResponse.json({error:'Your prices or offers changed. Please review checkout before paying.'},{status:409})
        if (quote.total < 1) return NextResponse.json({ error: 'No online payment is needed for a fully covered order. Place it without Razorpay.' }, { status: 400 })
        if (isTmsIntegrationEnabled()) {
            const variantIds = [
                ...quote.items.map((item) => item.variantId),
                ...quote.freeItems.map((gift) => gift.variantId).filter((id): id is string => Boolean(id)),
            ]
            const tmsVariantIds = await getTmsManagedVariantIds(db, variantIds)
            const tmsLines = buildTmsHoldLines(
                [
                    ...quote.items.map((item) => ({ variantId: item.variantId, quantity: item.quantity })),
                    ...quote.freeItems.map((gift) => ({ variantId: gift.variantId, quantity: 1 })),
                ],
                tmsVariantIds
            )
            if (tmsLines.length > 0) {
                const checkoutKey = typeof raw.checkoutKey === 'string' ? raw.checkoutKey.trim() : ''
                if (!checkoutKey) {
                    return NextResponse.json({ error: 'Please refresh checkout before paying.' }, { status: 400 })
                }
                await reserveOnlineHold({
                    externalOrderId: checkoutKey,
                    lines: tmsLines,
                    ttlMinutes: 20,
                    idempotencyKey: `checkout-reserve:${checkoutKey}`,
                })
            }
        }
        const order = await paymentClient().orders.create({
            amount: Math.round(quote.total * 100), currency: 'INR', receipt: `checkout_${Date.now()}`,
            notes: { user_id: user.id, purpose: 'checkout', fingerprint },
        })
        return NextResponse.json({ order_id: order.id, amount: order.amount, currency: order.currency })
    } catch (error) {
        if (error instanceof CartStockError) return NextResponse.json({ error: error.message, stock: error.stock }, { status: 409 })
        console.error('Payment order creation failed:', error)
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to create payment order' }, { status: 400 })
    }
}
