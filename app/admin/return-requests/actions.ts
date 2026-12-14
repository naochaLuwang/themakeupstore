"use server"

import { createClient } from "@/utils/supabase/server"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireAdmin } from "@/lib/admin"

export async function updateReturnStatus(formData: FormData) {
    const { supabase } = await requireAdmin()
    const id = formData.get("id") as string
    const status = formData.get("status") as string
    const adminNote = (formData.get("admin_note") as string) || null

    if (!id || !["approved", "rejected"].includes(status)) return

    const { data: req } = await supabase
        .from("return_requests")
        .select("id, status, request_type, exchange_variant_id")
        .eq("id", id)
        .maybeSingle()

    if (!req || req.status !== "pending") return

    const { data: updated, error } = await supabase
        .from("return_requests")
        .update({
            status,
            admin_note: adminNote,
        })
        .eq("id", id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle()

    if (error || !updated) return

    if (status === "approved" && req.request_type === "exchange") {
        if (!req.exchange_variant_id) {
            await supabase.from("return_requests").update({ status: "pending" }).eq("id", id)
            redirect(`/admin/return-requests/${id}?error=missing_variant`)
        }

        const { data: reserved, error: stockError } = await supabase.rpc("decrement_stock", {
            row_id: req.exchange_variant_id,
            amount: 1,
        })

        if (stockError || reserved === false) {
            await supabase.from("return_requests").update({ status: "pending" }).eq("id", id)
            redirect(`/admin/return-requests/${id}?error=stock`)
        }
    }

    const label = req.request_type === "exchange" ? "Exchange" : "Return"
    const note = status === "approved"
        ? `${label} approved${req.request_type === "exchange" ? " · replacement stock reserved" : ""}`
        : `${label} rejected`

    const { error: logError } = await supabase.from("return_status_logs").insert({
        return_request_id: id,
        status,
        note,
    })
    if (logError) console.error("Return status log failed:", logError)

    revalidatePath("/admin/return-requests")
    revalidatePath(`/admin/return-requests/${id}`)
}

export async function markRefunded(formData: FormData) {
    const { supabase, user } = await requireAdmin()
    const id = formData.get("id") as string
    const refundTo = (formData.get("refund_to") as string) || "original"

    const { data: req } = await supabase
        .from("return_requests")
        .select(`
            order_id,
            status,
            request_type,
            preferred_refund_method,
            orders!inner(payment_method, razorpay_payment_id)
        `)
        .eq("id", id)
        .maybeSingle()

    // Exchanges reserve replacement stock on approval. Money never goes back,
    // so they must not reach the refunded status or start a Razorpay refund.
    if (!req || req.status !== "approved" || req.request_type !== "return") return

    if (refundTo === "wallet") {
        const { error: walletError } = await supabase.rpc("refund_return_request_to_wallet", {
            p_return_id: id,
            p_actor: user.id,
        })
        if (walletError) {
            console.error("Wallet return refund error:", walletError.message)
            return
        }
        revalidatePath("/admin/return-requests")
        revalidatePath(`/admin/return-requests/${id}`)
        revalidatePath("/admin/orders")
        revalidatePath(`/admin/orders/${req.order_id}`)
        revalidatePath(`/profile/orders/${req.order_id}`)
        revalidatePath("/wallet")
        return
    }

    const orderData = Array.isArray(req.orders) ? req.orders[0] : req.orders
    let transactionId: string | null = null

    // Auto-process Razorpay refund if applicable
    if (orderData?.payment_method === "razorpay" && orderData?.razorpay_payment_id) {
        try {
            const { default: Razorpay } = await import("razorpay")
            const razorpay = new Razorpay({
                key_id: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID!,
                key_secret: process.env.RAZORPAY_KEY_SECRET!,
            })
            const refund = await razorpay.payments.refund(orderData.razorpay_payment_id, {})
            transactionId = refund.id || null
        } catch (err) {
            console.error("Razorpay auto-refund failed:", err)
        }
    }

    // Fallback to manually entered transaction ID if no auto-refund
    if (!transactionId) {
        transactionId = formData.get("transaction_id") as string
    }

    const { error } = await supabase
        .from("return_requests")
        .update({
            status: "refunded",
            transaction_id: transactionId || null,
        })
        .eq("id", id)
        .eq("status", "approved")

    if (error) {
        console.error("Refund error:", error.message)
        return
    }

    const { error: logError } = await supabase.from("return_status_logs").insert({
        return_request_id: id,
        status: "refunded",
        note: transactionId ? `Refund processed · ${transactionId}` : "Refund processed",
    })
    if (logError) console.error("Return status log failed:", logError)

    revalidatePath("/admin/return-requests")
    revalidatePath(`/admin/return-requests/${id}`)
}
