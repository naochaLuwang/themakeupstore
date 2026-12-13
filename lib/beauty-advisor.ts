import { productFlashPricing, type FlashSaleRow } from "@/lib/flash-sale-helper"
import type { LoyaltyTier } from "@/lib/loyalty-tiers"
import { productInStock } from "@/lib/product-stock"
import type { BeautyProfileData } from "@/lib/beauty-profile"
import type { CatalogProduct } from "@/lib/storefront-catalog"
import { FREE_SHIPPING_THRESHOLD } from "@/lib/cart-constants"
import { getDispatchCutoffStatus } from "@/lib/dispatch-cutoff"

export type AdvisorIntentKind = "order" | "delivery" | "bag" | "routine" | "advice" | "product" | "off_topic"

export interface AdvisorVariantOption {
    id: string
    title: string
    price: number
    mrp: number
    stock: number
    image?: string | null
}

export interface AdvisorCandidate {
    id: string
    variantId: string
    name: string
    brand: string | null
    categoryId: string | null
    categoryIds: string[]
    variantTitle: string | null
    availableShades?: string[]
    variants?: AdvisorVariantOption[]
    price: number
    mrp: number
    stock: number
    image: string | null
    url: string
    summary?: string | null
}

export interface AdvisorOrderCard {
    id: string
    code: string
    status: string
    total: number
    orderType: string
    href: string
}

export interface AdvisorDeliveryInfo {
    pincode?: string
    areaLabel?: string
    effectiveFee?: number
    deliveryEstimate?: string
    deliverable: boolean
    cutoffHeadline: string
    pickupNote: string
}

export interface AdvisorBagInfo {
    itemCount: number
    subtotal: number
    freeShippingRemaining: number
    bestPromoCode?: string
    bestPromoSummary?: string
}

export interface AdvisorFocusedProduct {
    id: string
    name: string
    brand: string | null
    price: number
    stock: number
    details: string | null
    availableShades?: string[]
    reviewsSummary?: string | null
}

export interface AdvisorRecentProduct {
    id: string
    name: string
    brand?: string | null
    price: number
    variantTitle?: string | null
}

export interface AdvisorTurn {
    role: "user" | "assistant"
    text: string
}

export interface AdvisorSearchIntent {
    kind: AdvisorIntentKind
    searchQuery: string
    maxPrice: number | null
    pincode: string | null
}

export interface AdvisorStoreContext {
    orders?: AdvisorOrderCard[]
    signedIn?: boolean
    delivery?: AdvisorDeliveryInfo | null
    bag?: AdvisorBagInfo | null
    focusedProduct?: AdvisorFocusedProduct | null
    recentProducts?: AdvisorRecentProduct[]
}

const DEFAULT_FOLLOW_UPS = [
    "Oily skin routine under ₹1,500",
    "Check delivery & pickup for 795008",
    "Can I layer niacinamide and vitamin C?",
]

const STOP_WORDS = new Set([
    "a", "an", "and", "are", "best", "buy", "can", "check", "combo", "could", "deliver",
    "delivery", "discount", "dispatch", "do", "does", "for", "free", "get", "gift", "give",
    "good", "have", "help", "how", "i", "if", "in", "is", "it", "latest", "me", "more", "my",
    "need", "of", "offer", "offers", "on", "or", "order", "orders", "pick", "pickup", "pin",
    "pincode", "please", "product", "promo", "recommend", "routine", "shipping", "should",
    "show", "some", "status", "suggest", "tell", "the", "this", "to", "track", "under",
    "below", "within", "use", "what", "when", "where", "which", "why", "will", "with",
    "would", "want", "whether", "about", "rs", "inr", "available", "right", "now", "stock",
    "price", "budget", "looking", "find", "bag", "cart", "fit", "fits", "work", "works",
    "something", "anything", "item", "items",
])

const OFF_TOPIC_PATTERN = /\b(python|javascript|typescript|java|html|css|sql|algorithm|coding|program|movie|cricket|football|election|politics|president|crypto|bitcoin|stock market|homework|equation|integral|poem|song lyrics|weather forecast|amazon|flipkart|nykaa|tira|sephora)\b/i
const STORE_DOMAIN_PATTERN = /\b(skin|face|hair|lip|eye|cheek|brow|nail|body|serum|cleanser|facewash|moisturizer|sunscreen|spf|toner|essence|cream|gel|tint|foundation|concealer|compact|powder|blush|mascara|eyeliner|lipstick|gloss|balm|matte|shade|oily|acne|pimple|dry|glow|pigmentation|brighten|niacinamide|retinol|salicylic|hyaluronic|ceramide|vitamin\s*c|routine|delivery|pickup|pin|pincode|order|bag|cart|promo|coupon|offer|discount|reward|coin|price|product|brand|wangkhei|imphal|return|refund|store)\b/i

const CONCERN_SYNONYMS: Array<[RegExp, string]> = [
    [/\b(dark\s*spots?|pigmentation|hyperpigmentation|dullness|uneven\s*tone|tan|marks)\b/i, "vitamin c niacinamide brightening"],
    [/\b(acne|pimples?|breakouts?|blackheads?|whiteheads?|blemish|clogged\s*pores?)\b/i, "salicylic niacinamide cleanser"],
    [/\b(dry\s*skin|flaky|dehydrated|barrier|tightness|redness)\b/i, "hyaluronic ceramide moisturizer"],
    [/\b(oily\s*skin|greasy|excess\s*oil|sebum|open\s*pores?)\b/i, "oil control matte niacinamide"],
    [/\b(sun\s*protection|uv|tanning|spf)\b/i, "sunscreen"],
]

export function extractAdvisorSearchIntent(
    message: string,
    beautyProfile?: BeautyProfileData | null
): AdvisorSearchIntent {
    const clean = (message || "").trim()
    if (OFF_TOPIC_PATTERN.test(clean) && !STORE_DOMAIN_PATTERN.test(clean)) {
        return { kind: "off_topic", searchQuery: "", maxPrice: null, pincode: null }
    }

    const explicitShopping = /(recommend|suggest|best\s+\w+\s+(?:under|for)|under\s*(?:₹|rs\.?|inr)?\s*\d|below\s*(?:₹|rs\.?|inr)?\s*\d|show\s+me|find\s+me|buy|shop|alternative|cheaper)/i.test(clean)
    const looksLikeQuestion = /\?$/.test(clean) || /^(how|why|what|can|should|when|is|are|does|do|tell\s+me|explain|difference|which\s+order)\b/i.test(clean) || /(how\s+to|can\s+i|should\s+i|safe\s+to|layer|difference\s+between|side\s+effects?|ingredients?|how\s+long|fits?\s+my|which\s+shades?)/i.test(clean)

    let kind: AdvisorIntentKind = "product"
    if (/(where is my order|track.*order|order status|my order|latest order|pickup ready|parcel|shipped)/i.test(clean)) {
        kind = "order"
    } else if (!/\b\d{6}\b/.test(clean) && /(my bag|my cart|free shipping|free delivery|coupon|promo|offer|discount|free gift)/i.test(clean)) {
        kind = "bag"
    } else if (/\b\d{6}\b/.test(clean) || /(deliver|delivery|pincode|pin code|shipping fee|dispatch|cutoff|wangkhei pickup|store hours)/i.test(clean)) {
        kind = "delivery"
    } else if (/(routine|regime|am\/pm|morning\s+and\s+night|combo|steps)/i.test(clean) && !/^(how|can|should|tell\s+me)/i.test(clean)) {
        kind = "routine"
    } else if (looksLikeQuestion && !explicitShopping) {
        kind = "advice"
    }

    const pinMatch = clean.match(/\b(\d{6})\b/)
    const pincode = pinMatch ? pinMatch[1] : null

    let maxPrice: number | null = null
    const budgetMatch = clean.match(
        /(?:under|below|within|upto|up\s*to|max|less\s*than)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*)/i
    )
    if (budgetMatch) {
        const parsed = Number(budgetMatch[1].replace(/,/g, ""))
        if (Number.isFinite(parsed) && parsed > 0) {
            maxPrice = Math.round(parsed)
        }
    }

    const strippedBudget = budgetMatch ? clean.replace(budgetMatch[0], " ") : clean
    const keywords = strippedBudget
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]+/gu, " ")
        .split(/\s+/)
        .filter((token) => token.length >= 2 && !STOP_WORDS.has(token) && !/^\d+$/.test(token))

    let searchQuery = keywords.slice(0, 6).join(" ").trim()
    if (kind === "product" || kind === "routine") {
        const expanded = CONCERN_SYNONYMS.find(([pattern]) => pattern.test(clean))?.[1]
        if (expanded) {
            searchQuery = expanded
        } else if (!searchQuery && beautyProfile?.skinConcerns?.length) {
            searchQuery = beautyProfile.skinConcerns.slice(0, 2).join(" ")
        }
    }

    return { kind, searchQuery, maxPrice, pincode }
}

function stripCompactDescription(raw?: string | null, limit = 160): string | null {
    if (!raw) return null
    const clean = raw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
    return clean ? clean.slice(0, limit) : null
}

export function buildAdvisorCandidates(
    products: ReadonlyArray<CatalogProduct>,
    options: {
        sales?: FlashSaleRow[]
        userTier?: LoyaltyTier | null
        maxPrice?: number | null
        excludeProductIds?: ReadonlySet<string>
        limit?: number
        now?: number
    } = {}
): AdvisorCandidate[] {
    const sales = options.sales || []
    const userTier = options.userTier ?? null
    const maxPrice = options.maxPrice ?? null
    const exclude = options.excludeProductIds ?? new Set<string>()
    const limit = options.limit ?? 10
    const now = options.now ?? Date.now()

    const candidates: AdvisorCandidate[] = []

    for (const product of products) {
        if (!product?.id || exclude.has(product.id)) continue
        if (!productInStock(product)) continue

        const variants = Array.isArray(product.product_variants) ? product.product_variants : []
        const inStockVariant = variants.find((v) => Number(v.stock ?? 0) > 0)
        if (!inStockVariant) continue

        const pricing = productFlashPricing(product, sales, now, userTier)
        const chosen =
            pricing.variant && Number((pricing.variant as { stock?: number }).stock ?? 0) > 0
                ? (pricing.variant as typeof inStockVariant)
                : inStockVariant

        const salePrice = Math.round(Number(pricing.salePrice || chosen.price || product.base_price || 0))
        if (salePrice <= 0) continue
        if (maxPrice !== null && salePrice > maxPrice) continue

        const mrp = Math.round(Number(pricing.mrp || chosen.price || salePrice))
        const stock = Number(chosen.stock ?? 0)
        const hasMultiVariant = Boolean(product.has_variants && variants.length > 1)
        const url = hasMultiVariant
            ? `/products/${product.id}?variant=${encodeURIComponent(chosen.id)}`
            : `/products/${product.id}`
        const availableShades = hasMultiVariant
            ? variants
                .filter((v) => Number(v.stock ?? 0) > 0 && v.title && v.title !== "Default")
                .map((v) => v.title.trim())
                .slice(0, 6)
            : undefined
        const variantOptions: AdvisorVariantOption[] | undefined = hasMultiVariant
            ? variants
                .filter((v) => Number(v.stock ?? 0) > 0 && v.title && v.title !== "Default")
                .slice(0, 6)
                .map((v) => {
                    const vp = productFlashPricing(
                        { ...product, product_variants: [v] },
                        sales,
                        now,
                        userTier
                    )
                    const vPrice = Math.round(Number(vp.salePrice || v.price || product.base_price || 0))
                    const vMrp = Math.round(Number(vp.mrp || v.price || vPrice))
                    return {
                        id: v.id,
                        title: v.title.trim(),
                        price: vPrice,
                        mrp: vMrp,
                        stock: Number(v.stock ?? 0),
                        image: v.image_url || product.thumbnail_url || null,
                    }
                })
            : undefined

        candidates.push({
            id: product.id,
            variantId: chosen.id,
            name: product.name,
            brand: product.brand || null,
            categoryId: product.category_id || null,
            categoryIds: [...new Set([product.category_id, ...(product.product_categories || []).map((pc) => pc.category_id)].filter(Boolean))] as string[],
            variantTitle: chosen.title || null,
            ...(availableShades && availableShades.length > 0 ? { availableShades } : {}),
            ...(variantOptions && variantOptions.length > 1 ? { variants: variantOptions } : {}),
            price: salePrice,
            mrp,
            stock,
            image: chosen.image_url || product.thumbnail_url || null,
            url,
            summary: stripCompactDescription(product.description, 160),
        })

        if (candidates.length >= limit) break
    }

    return candidates
}

export function buildContextSummaryLabel(
    beautyProfile?: BeautyProfileData | null,
    storeContext: AdvisorStoreContext = {}
): string | null {
    const tags: string[] = []
    if (beautyProfile?.skinType) tags.push(`${beautyProfile.skinType} skin`)
    if (storeContext.focusedProduct?.name) tags.push(storeContext.focusedProduct.name)
    if (storeContext.delivery?.pincode) tags.push(`PIN ${storeContext.delivery.pincode}`)
    if (storeContext.bag && storeContext.bag.subtotal > 0) {
        tags.push(`₹${Math.round(storeContext.bag.subtotal).toLocaleString("en-IN")} bag`)
    }
    return tags.length > 0 ? tags.slice(0, 2).join(" · ") : null
}

export function buildContextualFollowUps(options: {
    intent: AdvisorSearchIntent
    products?: ReadonlyArray<AdvisorCandidate>
    storeContext?: AdvisorStoreContext
}): string[] {
    const { intent, products = [], storeContext = {} } = options

    if (storeContext.bag && storeContext.bag.freeShippingRemaining > 0 && intent.kind === "bag") {
        const gap = storeContext.bag.freeShippingRemaining
        return [
            `Recommend an add-on under ₹${gap + 150} for free delivery`,
            "Compare with Store Pickup timing",
        ]
    }

    if (storeContext.focusedProduct) {
        const fp = storeContext.focusedProduct
        const out = [`How do I use ${fp.name} in my routine?`]
        if (fp.availableShades && fp.availableShades.length > 1) {
            out.push(`Which shade of ${fp.name} fits my tone?`)
        } else {
            out.push(`Any alternatives under ₹${Math.max(300, Math.round(fp.price))}?`)
        }
        return out
    }

    if (products.length >= 2) {
        const lowest = Math.min(...products.map((p) => p.price))
        return [
            "Compare the top 2 picks for me",
            "How do I layer these together?",
            `Show options under ₹${Math.max(250, lowest + 100)}`,
        ]
    }

    if (products.length === 1) {
        const only = products[0]
        return [
            `How do I use ${only.name}?`,
            only.availableShades && only.availableShades.length > 1
                ? `Which shade of ${only.name} should I pick?`
                : `Does ${only.name} suit sensitive skin?`,
        ]
    }

    if (intent.kind === "delivery") {
        return [
            "How fast is Wangkhei store pickup?",
            "Build an oily skin routine under ₹1,500",
        ]
    }

    if (intent.kind === "order") {
        return [
            "Check Wangkhei pickup hours",
            "Suggest a cleanser & sunscreen duo",
        ]
    }

    if (intent.kind === "advice") {
        return [
            "Recommend gentle in-stock products for this",
            "Any ingredients I should avoid mixing?",
        ]
    }

    return DEFAULT_FOLLOW_UPS
}

export function buildCatalogFallbackReply(
    candidates: ReadonlyArray<AdvisorCandidate>,
    intent: AdvisorSearchIntent,
    storeContext: AdvisorStoreContext = {}
): {
    reply: string
    products: AdvisorCandidate[]
    followUps: string[]
    orderCard?: AdvisorOrderCard | null
    deliveryInfo?: AdvisorDeliveryInfo | null
    bagInfo?: AdvisorBagInfo | null
} {
    if (intent.kind === "off_topic") {
        return {
            reply: "I can help strictly with The Makeup Store Wangkhei — skincare, makeup shades, routines, live inventory, offers, PIN delivery, and orders. What would you like help with today?",
            products: [],
            followUps: DEFAULT_FOLLOW_UPS,
        }
    }

    if (intent.kind === "order") {
        const latest = storeContext.orders?.[0] || null
        if (!storeContext.signedIn) {
            return {
                reply: "Sign in to view your live order status, or check any order directly on the Track Order page using your order ID.",
                products: [],
                followUps: buildContextualFollowUps({ intent, storeContext }),
            }
        }
        if (!latest) {
            return {
                reply: "I checked your account and couldn't find any orders yet. Want help picking a routine or checking active offers?",
                products: [],
                followUps: buildContextualFollowUps({ intent, storeContext }),
            }
        }
        return {
            reply: `Your latest order (${latest.code}) is currently marked as ${latest.status.replace(/_/g, " ")} for ₹${Math.round(latest.total).toLocaleString("en-IN")}. Tap below to open full tracking details.`,
            products: [],
            orderCard: latest,
            followUps: buildContextualFollowUps({ intent, storeContext }),
        }
    }

    if (intent.kind === "delivery") {
        const cutoff = getDispatchCutoffStatus()
        const delivery = storeContext.delivery ?? {
            deliverable: true,
            cutoffHeadline: cutoff.headline,
            pickupNote: cutoff.pickupNote,
        }
        const reply = delivery.pincode
            ? delivery.deliverable
                ? `Courier delivery to PIN ${delivery.pincode} (${delivery.areaLabel}) is ${delivery.effectiveFee === 0 ? "FREE" : `₹${delivery.effectiveFee}`} (${delivery.deliveryEstimate}). ${delivery.cutoffHeadline}.`
                : `Online courier isn't configured for PIN ${delivery.pincode} yet, but Free Store Pickup is available at Wangkhei Store (~2 hrs during 9 AM – 6 PM IST).`
            : `${delivery.cutoffHeadline}. ${delivery.pickupNote}. Free delivery applies on orders of ₹${FREE_SHIPPING_THRESHOLD.toLocaleString("en-IN")}+.`

        return {
            reply,
            products: [],
            deliveryInfo: delivery,
            followUps: buildContextualFollowUps({ intent, storeContext }),
        }
    }

    if (intent.kind === "bag") {
        const bag = storeContext.bag
        if (!bag || bag.subtotal <= 0) {
            return {
                reply: `Your bag is currently empty. Add favorites to unlock free delivery at ₹${FREE_SHIPPING_THRESHOLD.toLocaleString("en-IN")}+ or use Free Wangkhei Store Pickup anytime.${bag?.bestPromoCode ? ` Active code ${bag.bestPromoCode} (${bag.bestPromoSummary}) is live.` : ""}`,
                products: [],
                bagInfo: bag ?? null,
                followUps: DEFAULT_FOLLOW_UPS,
            }
        }
        const shippingMsg =
            bag.freeShippingRemaining > 0
                ? `You are ₹${bag.freeShippingRemaining.toLocaleString("en-IN")} away from free delivery (or use Free Wangkhei Store Pickup at checkout).`
                : "Your bag qualifies for FREE home delivery!"
        const promoMsg = bag.bestPromoCode ? ` Active offer: ${bag.bestPromoCode} (${bag.bestPromoSummary}).` : ""
        const addOnProducts = bag.freeShippingRemaining > 0 ? candidates.slice(0, 3) : []

        return {
            reply: `Your bag has ${bag.itemCount} item${bag.itemCount === 1 ? "" : "s"} totaling ₹${Math.round(bag.subtotal).toLocaleString("en-IN")}. ${shippingMsg}${promoMsg}`,
            products: addOnProducts,
            bagInfo: bag,
            followUps: buildContextualFollowUps({ intent, products: addOnProducts, storeContext }),
        }
    }

    if (intent.kind === "advice") {
        if (storeContext.focusedProduct?.details) {
            return {
                reply: `${storeContext.focusedProduct.name}: ${storeContext.focusedProduct.details}${storeContext.focusedProduct.reviewsSummary ? ` Customer note: ${storeContext.focusedProduct.reviewsSummary}` : ""}`,
                products: [],
                followUps: buildContextualFollowUps({ intent, storeContext }),
            }
        }
        return {
            reply: "AI Chat couldn't reach the live AI model right now to answer that question directly. Please try a product, routine, or PIN delivery query.",
            products: [],
            followUps: buildContextualFollowUps({ intent, storeContext }),
        }
    }

    if (candidates.length === 0) {
        return {
            reply: intent.maxPrice
                ? `I couldn't find an exact in-stock match under ₹${intent.maxPrice.toLocaleString("en-IN")} right now. Try broadening your budget or browsing /shop.`
                : "I couldn't find an exact in-stock match for that request right now. Try describing your skin type, shade finish, or ask a beauty question.",
            products: [],
            followUps: DEFAULT_FOLLOW_UPS,
        }
    }

    const picks = candidates.slice(0, 4)
    const budgetNote = intent.maxPrice ? ` under ₹${intent.maxPrice.toLocaleString("en-IN")}` : ""
    return {
        reply:
            intent.kind === "routine"
                ? `Here is a step-by-step routine${budgetNote} using in-stock store products. Patch-test new skincare formulas before full application.`
                : `Here are the top in-stock picks${budgetNote} matching your request right now. Patch-test new skincare formulas before full application.`,
        products: picks,
        followUps: buildContextualFollowUps({ intent, products: picks, storeContext }),
    }
}

export interface GeminiAdvisorResult {
    reply: string
    products: AdvisorCandidate[]
    followUps: string[]
    orderCard?: AdvisorOrderCard | null
    deliveryInfo?: AdvisorDeliveryInfo | null
    bagInfo?: AdvisorBagInfo | null
    contextLabel?: string | null
    source: "gemini" | "catalog-fallback"
}

function parseGeminiJsonOutput(rawText: string): {
    reply?: string
    recommendedProductIds?: string[]
    followUpPrompts?: string[]
} | null {
    const cleaned = rawText
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```$/i, "")
        .trim()

    try {
        return JSON.parse(cleaned) as {
            reply?: string
            recommendedProductIds?: string[]
            followUpPrompts?: string[]
        }
    } catch {
        const start = cleaned.indexOf("{")
        const end = cleaned.lastIndexOf("}")
        if (start !== -1 && end > start) {
            try {
                return JSON.parse(cleaned.slice(start, end + 1)) as {
                    reply?: string
                    recommendedProductIds?: string[]
                    followUpPrompts?: string[]
                }
            } catch {
                // Fall back to plain-text recovery below
            }
        }
        return cleaned.length > 0 ? { reply: cleaned, recommendedProductIds: [] } : null
    }
}

export async function generateBeautyAdvisorReply(params: {
    message: string
    history?: AdvisorTurn[]
    beautyProfile?: BeautyProfileData | null
    cartSubtotal?: number
    candidates: AdvisorCandidate[]
    intent: AdvisorSearchIntent
    storeContext?: AdvisorStoreContext
}): Promise<GeminiAdvisorResult> {
    const apiKey = (process.env.GEMINI_API_KEY || process.env["GEMINI-API_KEY"] || "").trim()
    const groqKey = (process.env.GROQ_API_KEY || "").trim()
    const storeContext = params.storeContext || {}

    if (params.intent.kind === "off_topic" || (!apiKey && !groqKey)) {
        return {
            ...buildCatalogFallbackReply(params.candidates, params.intent, storeContext),
            source: "catalog-fallback",
        }
    }

    const modelList = [
        process.env.GEMINI_MODEL?.trim(),
        "gemini-2.5-flash",
        "gemini-2.0-flash",
        "gemini-flash-latest",
    ].filter((m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx)

    const cutoff = getDispatchCutoffStatus()
    const systemInstruction = [
        "You are AI Chat, a sharp beauty, skincare, and shopping specialist strictly for The Makeup Store Wangkhei (Michael Plaza 1st Floor, Wangkhei Angom Leikai, Imphal, Manipur).",
        `Store policies: Free delivery at ₹${FREE_SHIPPING_THRESHOLD}+ across serviceable PINs; Free Wangkhei Store pickup (~2 hours during 9 AM - 6 PM IST); M Beauty Rewards earns coins on pre-tax/pre-discount merchandise (forfeited on returned/cancelled items); current dispatch status: ${cutoff.headline}.`,
        "Strict rules:",
        "1. Stay 100% focused on The Makeup Store, skincare/makeup advice, shades, routines, offers, delivery, and customer orders. Never suggest external websites, competitor stores, or searching Google/the web. Politely decline unrelated non-store topics.",
        "2. ALWAYS answer the customer's question directly, thoughtfully, and clearly first using STORE_CONTEXT (beauty profile, focusedProduct, recentlyShownProducts, availableShades, bagSummary, deliveryCheck, orders).",
        "3. Use recentlyShownProducts and Recent Chat to resolve follow-ups like 'the second one', 'it', 'which shades', or 'cheaper option'.",
        "4. Do NOT recommend products unless the customer asks for picks, routines, shades, or alternatives. For pure skincare/how-to/order/delivery Q&A, return recommendedProductIds: [].",
        "5. When recommending products, pick ONLY exact id strings from CANDIDATES (max 4) and never invent names, shades, prices, or policies. Remind customers to patch-test actives when giving skincare advice.",
    ].join("\n")

    const profileSummary = params.beautyProfile
        ? `Customer Beauty Profile: skinType=${params.beautyProfile.skinType || "unspecified"}, skinTone=${params.beautyProfile.skinTone || "unspecified"}, concerns=${params.beautyProfile.skinConcerns.join(", ") || "none"}`
        : "Customer Beauty Profile: not saved"

    const historyText = (params.history || [])
        .slice(-4)
        .map((turn) => `${turn.role === "user" ? "Customer" : "Assistant"}: ${turn.text.slice(0, 260)}`)
        .join("\n")

    const compactCandidates = params.candidates.map((c, idx) => ({
        id: c.id,
        name: c.name,
        brand: c.brand,
        shade: c.variantTitle,
        ...(c.availableShades?.length ? { shadesInStock: c.availableShades } : {}),
        price_inr: c.price,
        stock: c.stock,
        ...(idx < 3 && c.summary ? { details: c.summary } : {}),
    }))

    const userPrompt = [
        profileSummary,
        `Detected Intent: ${params.intent.kind}`,
        `STORE_CONTEXT:\n${JSON.stringify({
            signedIn: Boolean(storeContext.signedIn),
            recentOrders: storeContext.orders || [],
            deliveryCheck: storeContext.delivery || null,
            bagSummary: storeContext.bag || { subtotal: Math.round(params.cartSubtotal || 0) },
            focusedProduct: storeContext.focusedProduct || null,
            recentlyShownProducts: (storeContext.recentProducts || []).slice(0, 4),
        })}`,
        historyText ? `Recent Chat:\n${historyText}` : "",
        `Customer Question: ${params.message}`,
        compactCandidates.length > 0 ? `CANDIDATES:\n${JSON.stringify(compactCandidates)}` : "CANDIDATES: []",
    ]
        .filter(Boolean)
        .join("\n\n")

    const payload = {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 1200,
            responseMimeType: "application/json",
            responseSchema: {
                type: "OBJECT",
                properties: {
                    reply: { type: "STRING" },
                    recommendedProductIds: {
                        type: "ARRAY",
                        items: { type: "STRING" },
                    },
                    followUpPrompts: {
                        type: "ARRAY",
                        items: { type: "STRING" },
                    },
                },
                required: ["reply", "recommendedProductIds"],
            },
        },
    }

    const byId = new Map(params.candidates.map((c) => [c.id, c]))

    const formatSuccess = (parsed: {
        reply?: string
        recommendedProductIds?: string[]
        followUpPrompts?: string[]
    }): GeminiAdvisorResult | null => {
        const replyText = typeof parsed?.reply === "string" && parsed.reply.trim()
            ? parsed.reply.trim()
            : null
        if (!replyText) return null

        const verifiedProducts: AdvisorCandidate[] = []
        const seen = new Set<string>()
        for (const id of Array.isArray(parsed?.recommendedProductIds) ? parsed.recommendedProductIds : []) {
            const candidate = byId.get(String(id))
            if (candidate && !seen.has(candidate.id)) {
                seen.add(candidate.id)
                verifiedProducts.push(candidate)
            }
            if (verifiedProducts.length >= 4) break
        }

        const allowAutoRecommend =
            params.intent.kind === "product" || params.intent.kind === "routine"
        const finalProducts =
            verifiedProducts.length > 0
                ? verifiedProducts
                : allowAutoRecommend && !Array.isArray(parsed?.recommendedProductIds)
                    ? params.candidates.slice(0, 3)
                    : []

        const contextualFallbackFollowUps = buildContextualFollowUps({
            intent: params.intent,
            products: finalProducts,
            storeContext,
        })
        const followUps = Array.isArray(parsed?.followUpPrompts)
            ? parsed.followUpPrompts.filter((q): q is string => typeof q === "string" && q.trim().length > 0).slice(0, 3)
            : []

        return {
            reply: replyText,
            products: finalProducts,
            followUps: followUps.length > 0 ? followUps : contextualFallbackFollowUps,
            orderCard: params.intent.kind === "order" ? storeContext.orders?.[0] || null : null,
            deliveryInfo: params.intent.kind === "delivery" ? storeContext.delivery || null : null,
            bagInfo: params.intent.kind === "bag" ? storeContext.bag || null : null,
            contextLabel: buildContextSummaryLabel(params.beautyProfile, storeContext),
            source: "gemini",
        }
    }

    if (apiKey) {
        for (const model of modelList) {
            try {
                const response = await fetch(
                    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            "x-goog-api-key": apiKey,
                        },
                        body: JSON.stringify(payload),
                        signal: AbortSignal.timeout(16_000),
                    }
                )

                if (!response.ok) {
                    console.warn("[AI Chat] Gemini error:", model, response.status)
                    if (response.status === 401 || response.status === 402 || response.status === 403) {
                        break
                    }
                    continue
                }

                const data = (await response.json()) as {
                    candidates?: Array<{
                        content?: { parts?: Array<{ text?: string }> }
                    }>
                }
                const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text
                if (!rawText) continue

                const parsed = parseGeminiJsonOutput(rawText)
                const formatted = parsed ? formatSuccess(parsed) : null
                if (formatted) return formatted
            } catch (err) {
                console.warn("[AI Chat] Gemini request failed:", model, err instanceof Error ? err.message : "error")
                continue
            }
        }
    }

    if (groqKey) {
        try {
            const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${groqKey}`,
                },
                body: JSON.stringify({
                    model: (process.env.GROQ_MODEL || "llama-3.3-70b-versatile").trim(),
                    temperature: 0.4,
                    max_tokens: 650,
                    response_format: { type: "json_object" },
                    messages: [
                        {
                            role: "system",
                            content: `${systemInstruction}\nReturn valid JSON with keys: "reply" (string), "recommendedProductIds" (string[]), "followUpPrompts" (string[]).`,
                        },
                        { role: "user", content: userPrompt },
                    ],
                }),
                signal: AbortSignal.timeout(16_000),
            })

            if (response.ok) {
                const data = (await response.json()) as {
                    choices?: Array<{ message?: { content?: string } }>
                }
                const rawText = data?.choices?.[0]?.message?.content
                const parsed = rawText ? parseGeminiJsonOutput(rawText) : null
                const formatted = parsed ? formatSuccess(parsed) : null
                if (formatted) return formatted
            } else {
                console.warn("[AI Chat] Groq error:", response.status)
            }
        } catch (err) {
            console.warn("[AI Chat] Groq request failed:", err instanceof Error ? err.message : "error")
        }
    }

    return {
        ...buildCatalogFallbackReply(params.candidates, params.intent, storeContext),
        contextLabel: buildContextSummaryLabel(params.beautyProfile, storeContext),
        source: "catalog-fallback",
    }
}
