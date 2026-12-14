"use server"

import { createClient } from "@/utils/supabase/server"
import { rateLimit } from "@/lib/rate-limit"
import { uploadStoreImage } from "@/lib/storage"

const returnLimiter = rateLimit("return-request", { windowMs: 60_000, max: 3 })

export async function submitReturnRequest(formData: FormData) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error("You must be logged in")

    const { success } = returnLimiter.check(`user:${user.id}`)
    if (!success) throw new Error("Too many requests. Please try again later.")

    const orderId = formData.get("order_id") as string
    const orderItemId = formData.get("order_item_id") as string
    const reason = ((formData.get("reason") as string) || "").trim()
    const requestType = formData.get("request_type") === "exchange" ? "exchange" : "return"
    const returnMethod = formData.get("return_method") === "store" ? "store" : "pickup"
    const preferredRefundMethod = requestType === "return" && formData.get("preferred_refund_method") === "wallet" ? "wallet" : "original"
    const exchangeVariantId = (formData.get("exchange_variant_id") as string) || null
    const imageFiles = (formData.getAll("images") as File[]).filter(f => f.size > 0)

    if (!orderId || !orderItemId || !reason) {
        throw new Error("Missing required fields")
    }
    if (reason.length > 500) throw new Error("Reason is too long")
    if (imageFiles.length === 0) {
        throw new Error("Please upload at least one proof image")
    }
    if (imageFiles.length > 5) throw new Error("Upload up to 5 proof images")
    if (requestType === "exchange" && !exchangeVariantId) {
        throw new Error("Choose the shade or variant you want instead")
    }

    const { data: order } = await supabase
        .from("orders")
        .select("id, status")
        .eq("id", orderId)
        .eq("user_id", user.id)
        .in("status", ["delivered", "picked_up"])
        .maybeSingle()

    if (!order) throw new Error("This order is not eligible for a return or exchange")

    const { data: orderItem } = await supabase
        .from("order_items")
        .select("product_id, product_variant_id, order_id")
        .eq("id", orderItemId)
        .eq("order_id", orderId)
        .single()

    if (!orderItem) throw new Error("Order item not found")

    const { data: existing } = await supabase
        .from("return_requests")
        .select("id")
        .eq("order_id", orderId)
        .eq("product_id", orderItem.product_id)
        .limit(1)
        .maybeSingle()

    if (existing) throw new Error("This item already has a return or exchange request")

    if (requestType === "exchange") {
        if (exchangeVariantId === orderItem.product_variant_id) {
            throw new Error("Choose a different shade or variant")
        }
        const { data: variant } = await supabase
            .from("product_variants")
            .select("id, stock")
            .eq("id", exchangeVariantId)
            .eq("product_id", orderItem.product_id)
            .maybeSingle()
        if (!variant || Number(variant.stock || 0) <= 0) {
            throw new Error("That shade is not available for exchange")
        }
    }

    const imageUrls: string[] = []
    for (const file of imageFiles) {
        try {
            imageUrls.push(await uploadStoreImage("returns/proof-images", file))
        } catch (error) {
            console.error("Image upload failed:", error)
        }
    }
    if (imageUrls.length === 0) throw new Error("Could not upload proof images. Please try again.")

    const { data: returnReq, error } = await supabase
        .from("return_requests")
        .insert({
            user_id: user.id,
            order_id: orderId,
            product_id: orderItem.product_id,
            product_variant_id: orderItem.product_variant_id,
            request_type: requestType,
            return_method: returnMethod,
            preferred_refund_method: preferredRefundMethod,
            exchange_variant_id: requestType === "exchange" ? exchangeVariantId : null,
            reason,
            images: imageUrls,
            status: "pending",
        })
        .select()
        .single()

    if (error) {
        console.error("Return request error:", error)
        throw new Error("Failed to submit return request")
    }

    const { error: logError } = await supabase.from("return_status_logs").insert({
        return_request_id: returnReq.id,
        status: "pending",
        note: requestType === "exchange" ? "Exchange requested" : "Return requested",
    })
    if (logError) console.error("Return status log failed:", logError)

    return { id: returnReq.id, requestType }
}
