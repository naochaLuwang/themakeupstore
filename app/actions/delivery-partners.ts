"use server"

import { revalidatePath } from "next/cache"
import { requireAdmin } from "@/lib/admin"
import { createAdminClient } from "@/utils/supabase/admin"
import type { ManifestOrderRow, ManifestSettlement } from "@/lib/rider-manifest"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type ManifestWindow = "today" | "yesterday" | "7d" | "unsettled"

function istRangeBounds(window: ManifestWindow): { startIso: string; endIso: string | null } {
    // IST is UTC+05:30
    const offsetMs = 5.5 * 60 * 60 * 1000
    const istNow = new Date(Date.now() + offsetMs)
    const y = istNow.getUTCFullYear()
    const m = istNow.getUTCMonth()
    const d = istNow.getUTCDate()

    const todayStartUtc = new Date(Date.UTC(y, m, d, 0, 0, 0) - offsetMs)
    if (window === "today") {
        return { startIso: todayStartUtc.toISOString(), endIso: null }
    }
    if (window === "yesterday") {
        const yestStart = new Date(todayStartUtc.getTime() - 24 * 60 * 60 * 1000)
        return { startIso: yestStart.toISOString(), endIso: todayStartUtc.toISOString() }
    }
    if (window === "7d") {
        const sevenDaysAgo = new Date(todayStartUtc.getTime() - 6 * 24 * 60 * 60 * 1000)
        return { startIso: sevenDaysAgo.toISOString(), endIso: null }
    }
    // "unsettled" spans the last 45 days for unsettled COD / active assigned deliveries
    const fallbackStart = new Date(todayStartUtc.getTime() - 45 * 24 * 60 * 60 * 1000)
    return { startIso: fallbackStart.toISOString(), endIso: null }
}

export async function getDeliveryPartners() {
    const { supabase } = await requireAdmin()
    const { data, error } = await supabase
        .from("delivery_partners")
        .select("*")
        .order("name", { ascending: true })
    if (error) throw new Error(error.message)
    return data
}

export async function createDeliveryPartner(payload: { name: string }) {
    const { supabase } = await requireAdmin()
    const { error } = await supabase.from("delivery_partners").insert([payload])
    if (error) throw new Error(error.message)
    revalidatePath("/admin/delivery-partners")
}

export async function updateDeliveryPartner(id: string, payload: { name: string; is_active: boolean }) {
    const { supabase } = await requireAdmin()
    const { error } = await supabase.from("delivery_partners").update(payload).eq("id", id)
    if (error) throw new Error(error.message)
    revalidatePath("/admin/delivery-partners")
}

export async function deleteDeliveryPartner(id: string) {
    const { supabase } = await requireAdmin()
    await supabase.from("orders").update({ delivery_partner_id: null }).eq("delivery_partner_id", id)
    const { error } = await supabase.from("delivery_partners").delete().eq("id", id)
    if (error) throw new Error(error.message)
    revalidatePath("/admin/delivery-partners")
}

export async function getRiderManifestData(options: {
    window?: ManifestWindow
    partnerId?: string | null
} = {}) {
    await requireAdmin()
    const db = await createAdminClient()
    const window = options.window || "today"
    const partnerId = options.partnerId && UUID_REGEX.test(options.partnerId) ? options.partnerId : null
    const { startIso, endIso } = istRangeBounds(window)

    const [{ data: partners, error: partnersErr }, assignedRes, unassignedRes] = await Promise.all([
        db.from("delivery_partners").select("*").order("name", { ascending: true }),
        (() => {
            let query = db
                .from("orders")
                .select(
                    "id, status, payment_method, payment_status, total, created_at, delivery_partner_id, tracking_number, shipping_address, profiles!orders_user_id_fkey(full_name, phone), delivery_partners(id, name)",
                )
                .eq("order_type", "delivery")
                .neq("status", "cancelled")
                .not("delivery_partner_id", "is", null)
                .gte("created_at", startIso)
                .order("created_at", { ascending: false })
                .limit(200)

            if (endIso) query = query.lt("created_at", endIso)
            if (partnerId) query = query.eq("delivery_partner_id", partnerId)
            return query
        })(),
        db
            .from("orders")
            .select(
                "id, status, payment_method, payment_status, total, created_at, delivery_partner_id, tracking_number, shipping_address, profiles!orders_user_id_fkey(full_name, phone)",
            )
            .eq("order_type", "delivery")
            .in("status", ["confirmed", "packed", "shipped", "out_for_delivery"])
            .is("delivery_partner_id", null)
            .order("created_at", { ascending: false })
            .limit(40),
    ])

    if (partnersErr) throw new Error(partnersErr.message)
    if (assignedRes.error) throw new Error(assignedRes.error.message)
    if (unassignedRes.error) throw new Error(unassignedRes.error.message)

    const rawAssigned = (assignedRes.data || []) as unknown as Array<
        Omit<ManifestOrderRow, "settlement" | "profiles" | "delivery_partners"> & {
            profiles?: { full_name?: string | null; phone?: string | null } | Array<{ full_name?: string | null; phone?: string | null }> | null
            delivery_partners?: { id: string; name: string } | Array<{ id: string; name: string }> | null
        }
    >

    const orderIds = rawAssigned.map((o) => o.id)
    const settlementByOrderId = new Map<string, ManifestSettlement>()
    if (orderIds.length > 0) {
        const { data: settlements } = await db
            .from("rider_cod_settlements")
            .select("id, order_id, expected_amount, collected_amount, collection_mode, note, settled_at")
            .in("order_id", orderIds)
        for (const row of settlements || []) {
            settlementByOrderId.set(row.order_id, {
                id: row.id,
                expected_amount: Number(row.expected_amount || 0),
                collected_amount: Number(row.collected_amount || 0),
                collection_mode: row.collection_mode,
                note: row.note,
                settled_at: row.settled_at,
            })
        }
    }

    const normalizeOrder = (row: (typeof rawAssigned)[number]): ManifestOrderRow => ({
        ...row,
        profiles: Array.isArray(row.profiles) ? row.profiles[0] || null : row.profiles || null,
        delivery_partners: Array.isArray(row.delivery_partners) ? row.delivery_partners[0] || null : row.delivery_partners || null,
        settlement: settlementByOrderId.get(row.id) || null,
    })

    let assignedOrders = rawAssigned.map(normalizeOrder)
    if (window === "unsettled") {
        assignedOrders = assignedOrders.filter((o) => {
            const isCod = String(o.payment_method || "").toLowerCase() === "cod"
            if (!isCod) return false
            if (o.settlement) {
                return Number(o.settlement.collected_amount) < Number(o.settlement.expected_amount)
            }
            return o.payment_status !== "paid"
        })
    }

    const unassignedOrders: ManifestOrderRow[] = (
        (unassignedRes.data || []) as unknown as (typeof rawAssigned)
    ).map((row) => ({
        ...row,
        profiles: Array.isArray(row.profiles) ? row.profiles[0] || null : row.profiles || null,
        delivery_partners: null,
        settlement: null,
    }))

    return {
        partners: partners || [],
        assignedOrders,
        unassignedOrders,
    }
}

export async function assignOrderToRider(orderId: string, deliveryPartnerId: string | null) {
    await requireAdmin()
    if (!UUID_REGEX.test(orderId)) throw new Error("Invalid order id")
    if (deliveryPartnerId !== null && !UUID_REGEX.test(deliveryPartnerId)) {
        throw new Error("Invalid delivery partner id")
    }

    const db = await createAdminClient()
    const { error } = await db
        .from("orders")
        .update({ delivery_partner_id: deliveryPartnerId, updated_at: new Date().toISOString() })
        .eq("id", orderId)

    if (error) throw new Error(error.message)
    revalidatePath("/admin/delivery-partners")
    revalidatePath("/admin/orders")
    revalidatePath(`/admin/orders/${orderId}`)
}

export async function settleRiderCodOrder(input: {
    orderId: string
    deliveryPartnerId: string
    collectedAmount: number
    collectionMode: "cash" | "upi_to_rider" | "short_paid"
    note?: string
}) {
    const { user } = await requireAdmin()
    if (!UUID_REGEX.test(input.orderId) || !UUID_REGEX.test(input.deliveryPartnerId)) {
        throw new Error("Invalid order or delivery partner")
    }

    const amount = Number(input.collectedAmount)
    if (!Number.isFinite(amount) || amount < 0) {
        throw new Error("Enter a valid collected amount")
    }

    const db = await createAdminClient()
    const { data, error } = await db.rpc("settle_rider_cod_order", {
        p_order_id: input.orderId,
        p_delivery_partner_id: input.deliveryPartnerId,
        p_collected_amount: amount,
        p_collection_mode: input.collectionMode,
        p_note: input.note?.trim() || "",
        p_admin_id: user.id,
    })

    if (error) throw new Error(error.message)

    revalidatePath("/admin/delivery-partners")
    revalidatePath("/admin/orders")
    revalidatePath(`/admin/orders/${input.orderId}`)
    revalidatePath(`/profile/orders/${input.orderId}`)
    return data as { settled: boolean; order_id: string; expected_amount: number; collected_amount: number; marked_paid: boolean }
}
