"use server"

import { createClient } from "@/utils/supabase/server"
import { getActivePromos } from "@/app/actions/promo"

export interface LiveFlashSaleSummary {
    id: string
    name: string
    discount_type: string
    discount_value: number
    starts_at: string
    ends_at: string
}

export interface LivePromoSummary {
    id: string
    code: string
    description: string | null
    discount_type: string
    discount_value: number
    min_order_amount: number | null
    max_discount_amount: number | null
    expires_at: string | null
    assigned_user_id: string | null
}

export interface LiveBxgySummary {
    id: string
    name: string
    description: string | null
    buy_quantity: number
    get_discount_type: string
    get_discount_value: number | null
    expires_at: string | null
}

export interface LiveFreeGiftSummary {
    id: string
    name: string
    description: string | null
    trigger_type: string
    trigger_threshold: number | null
    min_cart_amount: number | null
    expires_at: string | null
}

export interface LiveOffersPayload {
    flashSales: LiveFlashSaleSummary[]
    promos: LivePromoSummary[]
    bxgy: LiveBxgySummary[]
    freeGifts: LiveFreeGiftSummary[]
}

function isWithinWindow(startsAt?: string | null, expiresAt?: string | null, nowMs = Date.now()): boolean {
    if (startsAt) {
        const startMs = Date.parse(startsAt)
        if (!Number.isNaN(startMs) && startMs > nowMs) return false
    }
    if (expiresAt) {
        const endMs = Date.parse(expiresAt)
        if (!Number.isNaN(endMs) && endMs <= nowMs) return false
    }
    return true
}

export async function getLiveOffers(): Promise<LiveOffersPayload> {
    const supabase = await createClient()
    const nowIso = new Date().toISOString()

    const [promos, flashRes, bxgyRes, giftRes] = await Promise.all([
        getActivePromos().catch(() => []),
        supabase
            .from("flash_sales")
            .select("id, name, discount_type, discount_value, starts_at, ends_at")
            .eq("is_active", true)
            .lte("starts_at", nowIso)
            .gt("ends_at", nowIso)
            .order("ends_at", { ascending: true })
            .limit(6),
        supabase
            .from("buy_x_get_y")
            .select("id, name, description, buy_quantity, get_discount_type, get_discount_value, starts_at, expires_at")
            .eq("is_active", true)
            .limit(8),
        supabase
            .from("free_gifts")
            .select("id, name, description, trigger_type, trigger_threshold, min_cart_amount, starts_at, expires_at")
            .eq("is_active", true)
            .limit(8),
    ])

    const nowMs = Date.now()

    return {
        flashSales: (flashRes.data || []) as LiveFlashSaleSummary[],
        promos: (promos || []) as LivePromoSummary[],
        bxgy: ((bxgyRes.data || []) as Array<LiveBxgySummary & { starts_at?: string | null }>).filter((row) =>
            isWithinWindow(row.starts_at, row.expires_at, nowMs)
        ),
        freeGifts: ((giftRes.data || []) as Array<LiveFreeGiftSummary & { starts_at?: string | null }>).filter((row) =>
            isWithinWindow(row.starts_at, row.expires_at, nowMs)
        ),
    }
}
