import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/utils/supabase/server"
import { getTrustedClientIp, rateLimit, rateLimitDistributed, tooManyRequestsResponse } from "@/lib/rate-limit"
import { readCatalogState } from "@/lib/storefront-catalog"
import { searchStoreCatalog } from "@/lib/storefront-catalog-server"
import type { BeautyProfileData } from "@/lib/beauty-profile"
import { FREE_SHIPPING_THRESHOLD } from "@/lib/cart-constants"
import { getDispatchCutoffStatus } from "@/lib/dispatch-cutoff"
import { buildPincodeQuote } from "@/lib/pincode-delivery"
import { getActivePromos } from "@/app/actions/promo"
import {
    buildAdvisorCandidates,
    buildCatalogFallbackReply,
    buildContextSummaryLabel,
    extractAdvisorSearchIntent,
    generateBeautyAdvisorReply,
    type AdvisorOrderCard,
    type AdvisorDeliveryInfo,
    type AdvisorBagInfo,
    type AdvisorFocusedProduct,
    type AdvisorRecentProduct,
    type AdvisorTurn,
} from "@/lib/beauty-advisor"

const advisorLimiter = rateLimit("beauty-advisor", { windowMs: 60_000, max: 12 })
const advisorDailyLimiter = rateLimitDistributed("beauty-advisor-daily", { windowMs: 86_400_000, max: 40 })
const globalDailyCap = Math.max(10, Number(process.env.ADVISOR_DAILY_CAP || 500) || 500)
const advisorGlobalLimiter = rateLimitDistributed("beauty-advisor-global", { windowMs: 86_400_000, max: globalDailyCap })

export async function POST(request: NextRequest) {
    let body: {
        message?: unknown
        history?: unknown
        cartProductIds?: unknown
        cartSubtotal?: unknown
        productId?: unknown
        recentProducts?: unknown
    }

    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ error: "Invalid request payload." }, { status: 400 })
    }

    const rawMessage = typeof body?.message === "string" ? body.message.trim() : ""
    if (!rawMessage) {
        return NextResponse.json({ error: "Ask a beauty question to continue." }, { status: 400 })
    }
    const message = rawMessage.slice(0, 400)

    let userId: string | null = null
    let beautyProfile: BeautyProfileData | null = null
    let supabaseClient: Awaited<ReturnType<typeof createClient>> | null = null

    try {
        supabaseClient = await createClient()
        const { data: { user } } = await supabaseClient.auth.getUser()
        if (user?.id) {
            userId = user.id
            const { data: prof } = await supabaseClient
                .from("profiles")
                .select("skin_type, skin_tone, skin_concerns")
                .eq("id", user.id)
                .maybeSingle()
            if (prof) {
                beautyProfile = {
                    skinType: prof.skin_type ?? null,
                    skinTone: prof.skin_tone ?? null,
                    skinConcerns: Array.isArray(prof.skin_concerns) ? prof.skin_concerns : [],
                }
            }
        }
    } catch {
        // Guest chat continues without profile personalization.
    }

    const rateKey = userId ? `user:${userId}` : `ip:${getTrustedClientIp(request)}`
    const localLimit = advisorLimiter.check(rateKey)
    if (!localLimit.success) {
        return tooManyRequestsResponse(localLimit.retryAfterSeconds, "Daily or per-minute chat limit reached. Please try again later.")
    }
    const dailyLimit = await advisorDailyLimiter.check(rateKey)
    if (!dailyLimit.success) {
        return tooManyRequestsResponse(dailyLimit.retryAfterSeconds, "Daily or per-minute chat limit reached. Please try again later.")
    }

    const history: AdvisorTurn[] = Array.isArray(body?.history)
        ? body.history
              .filter(
                  (t): t is { role: "user" | "assistant"; text: string } =>
                      Boolean(
                          t &&
                              typeof t === "object" &&
                              (t.role === "user" || t.role === "assistant") &&
                              typeof t.text === "string" &&
                              t.text.trim().length > 0
                      )
              )
              .slice(-6)
        : []

    const excludeProductIds = new Set<string>(
        Array.isArray(body?.cartProductIds)
            ? body.cartProductIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
            : []
    )

    const cartSubtotal =
        typeof body?.cartSubtotal === "number" && Number.isFinite(body.cartSubtotal)
            ? Math.max(0, body.cartSubtotal)
            : 0

    const productId =
        typeof body?.productId === "string" && body.productId.trim().length > 0
            ? body.productId.trim().slice(0, 80)
            : ""

    const recentProducts: AdvisorRecentProduct[] = Array.isArray(body?.recentProducts)
        ? body.recentProducts
              .filter(
                  (p): p is AdvisorRecentProduct =>
                      Boolean(
                          p &&
                              typeof p === "object" &&
                              typeof (p as { id?: unknown }).id === "string" &&
                              typeof (p as { name?: unknown }).name === "string"
                      )
              )
              .slice(0, 4)
              .map((p) => ({
                  id: p.id.slice(0, 64),
                  name: p.name.slice(0, 100),
                  brand: typeof p.brand === "string" ? p.brand.slice(0, 50) : null,
                  price: Number.isFinite(Number(p.price)) ? Math.round(Number(p.price)) : 0,
                  variantTitle: typeof p.variantTitle === "string" ? p.variantTitle.slice(0, 60) : null,
              }))
        : []

    try {
        const intent = extractAdvisorSearchIntent(message, beautyProfile)
        if (intent.kind === "off_topic") {
            const offTopicResult = buildCatalogFallbackReply([], intent)
            return NextResponse.json({
                ok: true,
                reply: offTopicResult.reply,
                products: [],
                followUps: offTopicResult.followUps,
                orderCard: null,
                deliveryInfo: null,
                bagInfo: null,
                source: "catalog-fallback",
            })
        }

        const orders: AdvisorOrderCard[] = []
        let deliveryInfo: AdvisorDeliveryInfo | null = null
        let bagInfo: AdvisorBagInfo | null = null

        if (intent.kind === "order" && userId && supabaseClient) {
            try {
                const { data: orderRows } = await supabaseClient
                    .from("orders")
                    .select("id, status, total, order_type")
                    .eq("user_id", userId)
                    .order("created_at", { ascending: false })
                    .limit(3)

                for (const row of orderRows || []) {
                    orders.push({
                        id: row.id,
                        code: `MUS-${String(row.id).slice(0, 6).toUpperCase()}`,
                        status: String(row.status || "pending"),
                        total: Number(row.total || 0),
                        orderType: String(row.order_type || "delivery"),
                        href: `/profile/orders/${row.id}`,
                    })
                }
            } catch { /* fallback cleanly */ }
        }

        if (intent.kind === "delivery" || Boolean(intent.pincode)) {
            const cutoff = getDispatchCutoffStatus()
            if (intent.pincode && supabaseClient) {
                try {
                    const { data: zones } = await supabaseClient
                        .from("shipping_zones")
                        .select("id, name, area_name")
                        .eq("pincode", intent.pincode)
                        .limit(1)
                    const zone = zones?.[0]
                    if (zone) {
                        const { data: methods } = await supabaseClient
                            .from("shipping_methods")
                            .select("id, name, price, delivery_time_label")
                            .eq("zone_id", zone.id)
                            .eq("is_active", true)
                            .order("price", { ascending: true })
                            .limit(1)
                        const method = methods?.[0]
                        if (method) {
                            const quote = buildPincodeQuote({
                                pincode: intent.pincode,
                                areaName: zone.area_name,
                                zoneName: zone.name,
                                methodName: method.name,
                                methodPrice: Number(method.price ?? 0),
                                deliveryTimeLabel: method.delivery_time_label || "",
                                itemPrice: 0,
                                cartSubtotal,
                            })
                            deliveryInfo = {
                                pincode: quote.pincode,
                                areaLabel: quote.areaLabel,
                                effectiveFee: quote.effectiveFee,
                                deliveryEstimate: quote.deliveryEstimate,
                                deliverable: true,
                                cutoffHeadline: cutoff.headline,
                                pickupNote: cutoff.pickupNote,
                            }
                        } else {
                            deliveryInfo = {
                                pincode: intent.pincode,
                                deliverable: false,
                                cutoffHeadline: cutoff.headline,
                                pickupNote: cutoff.pickupNote,
                            }
                        }
                    } else {
                        deliveryInfo = {
                            pincode: intent.pincode,
                            deliverable: false,
                            cutoffHeadline: cutoff.headline,
                            pickupNote: cutoff.pickupNote,
                        }
                    }
                } catch {
                    deliveryInfo = {
                        pincode: intent.pincode,
                        deliverable: false,
                        cutoffHeadline: cutoff.headline,
                        pickupNote: cutoff.pickupNote,
                    }
                }
            } else {
                deliveryInfo = {
                    deliverable: true,
                    cutoffHeadline: cutoff.headline,
                    pickupNote: cutoff.pickupNote,
                }
            }
        }

        if (intent.kind === "bag" || cartSubtotal > 0) {
            const remaining = Math.max(0, Math.ceil(FREE_SHIPPING_THRESHOLD - cartSubtotal))
            let bestPromoCode: string | undefined
            let bestPromoSummary: string | undefined
            try {
                const promos = await getActivePromos()
                const eligible = (promos || []).find(
                    (p: { code?: string; min_order_amount?: number }) =>
                        p?.code && cartSubtotal >= Number(p.min_order_amount || 0)
                ) || promos?.[0]
                if (eligible?.code) {
                    bestPromoCode = eligible.code
                    bestPromoSummary =
                        eligible.discount_type === "percentage"
                            ? `${eligible.discount_value}% off`
                            : `₹${eligible.discount_value} off`
                }
            } catch { /* ignore */ }

            bagInfo = {
                itemCount: excludeProductIds.size,
                subtotal: cartSubtotal,
                freeShippingRemaining: remaining,
                bestPromoCode,
                bestPromoSummary,
            }
        }

        let focusedProduct: AdvisorFocusedProduct | undefined
        if (productId && supabaseClient) {
            try {
                const { data: prod } = await supabaseClient
                    .from("products")
                    .select("id, name, brand, description, base_price, status, product_variants(title, price, stock), product_reviews(rating, comment, is_approved)")
                    .eq("id", productId)
                    .maybeSingle()

                if (prod && prod.status === "active") {
                    const variants = Array.isArray(prod.product_variants) ? prod.product_variants : []
                    const totalStock = variants.reduce(
                        (sum: number, v: { stock?: number | null }) => sum + Math.max(0, Number(v?.stock || 0)),
                        0
                    )
                    const activeVariant =
                        variants.find((v: { stock?: number | null }) => Number(v?.stock || 0) > 0) || variants[0]
                    const price = Number(activeVariant?.price ?? prod.base_price ?? 0)
                    const availableShades = variants
                        .filter((v: { title?: string | null; stock?: number | null }) => Number(v?.stock || 0) > 0 && v?.title && v.title !== "Default")
                        .map((v: { title?: string | null }) => String(v.title).trim())
                        .slice(0, 8)
                    const rawDesc =
                        typeof prod.description === "string"
                            ? prod.description.replace(/\s+/g, " ").trim().slice(0, 400)
                            : ""
                    const approvedReviews = (Array.isArray(prod.product_reviews) ? prod.product_reviews : []).filter(
                        (r: { is_approved?: boolean | null }) => r?.is_approved
                    )
                    const avgRating =
                        approvedReviews.length > 0
                            ? (
                                  approvedReviews.reduce(
                                      (s: number, r: { rating?: number | null }) => s + Number(r?.rating || 0),
                                      0
                                  ) / approvedReviews.length
                              ).toFixed(1)
                            : null
                    const sampleComment = approvedReviews
                        .find((r: { comment?: string | null }) => typeof r?.comment === "string" && r.comment.trim().length > 0)
                        ?.comment?.trim()
                        .slice(0, 120)
                    const reviewsSummary = avgRating
                        ? `${avgRating}/5 from ${approvedReviews.length} review(s)${sampleComment ? ` — "${sampleComment}"` : ""}`
                        : null

                    focusedProduct = {
                        id: String(prod.id),
                        name: String(prod.name || ""),
                        brand: prod.brand ? String(prod.brand) : null,
                        price,
                        stock: totalStock,
                        details: rawDesc || null,
                        ...(availableShades.length > 0 ? { availableShades } : {}),
                        reviewsSummary,
                    }
                }
            } catch { /* fallback cleanly */ }
        }

        let candidates = [] as ReturnType<typeof buildAdvisorCandidates>
        const shouldSearchCatalog =
            intent.kind !== "order" &&
            intent.kind !== "delivery" &&
            (intent.kind !== "advice" || Boolean(intent.searchQuery))

        if (shouldSearchCatalog) {
            const queryParams = new URLSearchParams({ stock: "in" })
            if (intent.searchQuery) queryParams.set("q", intent.searchQuery)

            let catalog = await searchStoreCatalog(
                readCatalogState(queryParams, Boolean(intent.searchQuery)),
                {},
                40
            )

            candidates = buildAdvisorCandidates(catalog.products, {
                sales: catalog.sales,
                userTier: catalog.userTier,
                maxPrice: intent.maxPrice,
                excludeProductIds,
                limit: 10,
            })

            if (candidates.length === 0 && intent.searchQuery && intent.kind !== "advice") {
                catalog = await searchStoreCatalog(
                    readCatalogState(new URLSearchParams({ stock: "in" }), false),
                    {},
                    40
                )
                candidates = buildAdvisorCandidates(catalog.products, {
                    sales: catalog.sales,
                    userTier: catalog.userTier,
                    maxPrice: intent.maxPrice,
                    excludeProductIds,
                    limit: 10,
                })
            }
        }

        const allowAiCall = (await advisorGlobalLimiter.check("global")).success
        const storeContext = {
            signedIn: Boolean(userId),
            orders,
            delivery: deliveryInfo,
            bag: bagInfo,
            focusedProduct,
            recentProducts,
        }
        const result = allowAiCall
            ? await generateBeautyAdvisorReply({
                  message,
                  history,
                  beautyProfile,
                  cartSubtotal,
                  candidates,
                  intent,
                  storeContext,
              })
            : {
                  ...buildCatalogFallbackReply(candidates, intent, storeContext),
                  contextLabel: buildContextSummaryLabel(beautyProfile, storeContext),
                  source: "catalog-fallback" as const,
              }

        return NextResponse.json({
            ok: true,
            reply: result.reply,
            products: result.products,
            followUps: result.followUps,
            orderCard: result.orderCard ?? null,
            deliveryInfo: result.deliveryInfo ?? null,
            bagInfo: result.bagInfo ?? null,
            contextLabel: result.contextLabel ?? buildContextSummaryLabel(beautyProfile, storeContext),
            focusedProduct: focusedProduct
                ? { id: focusedProduct.id, name: focusedProduct.name }
                : null,
            source: result.source,
        })
    } catch {
        return NextResponse.json(
            { error: "Unable to load store recommendations right now. Please try again." },
            { status: 500 }
        )
    }
}
