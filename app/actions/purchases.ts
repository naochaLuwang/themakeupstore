'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin'
import { notifyRestockedAfterIncrements } from '@/lib/restock-alerts'
import {
    purchaseCSV,
    purchaseFilters,
    validatePurchaseDraft,
    validPurchaseDate,
    type PurchaseDirectory,
    type PurchaseDraft,
    type PurchaseDetail,
    type PurchaseParams,
    type PurchaseProduct,
    type Supplier,
} from '@/lib/purchases'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function assertId(id: string) {
    if (!uuid.test(id)) throw new Error('Invalid purchase reference.')
}
function failure(error: { code?: string; message?: string } | null) {
    if (error?.code === 'P0001')
        return { ok: false as const, error: error.message || 'Review this purchase.', uncertain: false }
    if (error?.code === '23505')
        return {
            ok: false as const,
            error: 'This reference is already in use. Choose another reference.',
            uncertain: false,
        }
    if (error?.code === 'P0002')
        return { ok: false as const, error: 'Purchase not found. Reload the page.', uncertain: false }
    return {
        ok: false as const,
        error: 'Unable to confirm the save. Retry the same request or reload to check its saved state.',
        uncertain: true,
    }
}

export async function searchPurchaseProducts(search: string): Promise<PurchaseProduct[]> {
    const { supabase } = await requireAdmin()
    const q = search.trim().slice(0, 200)
    if (q.length < 2) return []
    const { data, error } = await supabase.rpc('admin_purchase_catalog', { p_search: q })
    if (error) throw new Error('Unable to search products. Try again.')
    return data as PurchaseProduct[]
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getPurchaseProductsByVariantIds(variantIds: string[]): Promise<PurchaseProduct[]> {
    const { supabase } = await requireAdmin()
    const uniqueIds = [...new Set(variantIds.map((id) => id.trim()).filter((id) => UUID_REGEX.test(id)))].slice(0, 50)
    if (uniqueIds.length === 0) return []

    const [{ data: variants, error }, { data: costRows }] = await Promise.all([
        supabase
            .from('product_variants')
            .select('id, product_id, title, sku, stock, price, products!inner(id, name, brand, status)')
            .in('id', uniqueIds),
        supabase
            .from('purchase_order_items')
            .select('variant_id, unit_cost, purchase_orders!inner(created_at, received_at)')
            .in('variant_id', uniqueIds)
            .gt('received_quantity', 0)
            .gte('unit_cost', 0),
    ])

    if (error || !variants?.length) return []

    const latestCost = new Map<string, { cost: number; ts: number }>()
    for (const row of (costRows || []) as Array<{
        variant_id: string
        unit_cost: number | string
        purchase_orders: { created_at?: string | null; received_at?: string | null } | { created_at?: string | null; received_at?: string | null }[] | null
    }>) {
        const po = Array.isArray(row.purchase_orders) ? row.purchase_orders[0] : row.purchase_orders
        const ts = new Date(po?.received_at || po?.created_at || 0).getTime() || 0
        const cost = Number(row.unit_cost)
        if (!Number.isFinite(cost) || cost < 0) continue
        const prev = latestCost.get(row.variant_id)
        if (!prev || ts >= prev.ts) {
            latestCost.set(row.variant_id, { cost, ts })
        }
    }

    const byId = new Map<string, PurchaseProduct>()
    for (const v of variants as Array<{
        id: string
        product_id: string
        title: string | null
        sku: string | null
        stock: number | null
        price: number | null
        products:
            | { id: string; name: string; brand: string | null; status: string }
            | { id: string; name: string; brand: string | null; status: string }[]
    }>) {
        const p = Array.isArray(v.products) ? v.products[0] : v.products
        if (!p) continue
        byId.set(v.id, {
            variant_id: v.id,
            product_id: v.product_id,
            name: p.name,
            title: v.title,
            sku: v.sku,
            brand: p.brand,
            stock: Number(v.stock ?? 0),
            selling_price: Number(v.price ?? 0),
            last_cost: latestCost.get(v.id)?.cost ?? null,
            status: p.status,
        })
    }

    return uniqueIds.map((id) => byId.get(id)).filter((item): item is PurchaseProduct => Boolean(item))
}

export async function searchPurchaseSuppliers(search = ''): Promise<Supplier[]> {
    const { supabase } = await requireAdmin()
    const q = search
        .trim()
        .slice(0, 200)
        .replace(/[\\%_]/g, '\\$&')
    const { data, error } = await supabase
        .from('suppliers')
        .select('id,name,email,phone,address,contact_person')
        .ilike('name', `%${q}%`)
        .order('name')
        .order('id')
        .limit(25)
    if (error) throw new Error('Unable to load suppliers. Try again.')
    return data || []
}

export async function createPurchaseSupplier(input: Supplier) {
    const { supabase } = await requireAdmin()
    assertId(input.id)
    const value = {
        id: input.id,
        name: input.name.trim(),
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
        address: input.address?.trim() || null,
        contact_person: input.contact_person?.trim() || null,
    }
    if (
        !value.name ||
        value.name.length > 150 ||
        (value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) ||
        (value.email?.length || 0) > 254 ||
        (value.phone?.length || 0) > 40 ||
        (value.address?.length || 0) > 1000 ||
        (value.contact_person?.length || 0) > 150
    )
        throw new Error('Check the supplier name and contact details.')
    const { error } = await supabase
        .from('suppliers')
        .upsert(value, { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw new Error('Unable to save supplier. Retry to check the same request.')
    const result = await supabase
        .from('suppliers')
        .select('id,name,email,phone,address,contact_person')
        .eq('id', value.id)
        .single()
    if (
        result.error ||
        !result.data ||
        (Object.keys(value) as (keyof typeof value)[]).some((key) => result.data[key] !== value[key])
    )
        throw new Error('Unable to confirm supplier details. Retry the same request.')
    return result.data as Supplier
}

export async function getPurchaseDirectory(
    params: PurchaseParams = {},
    exportRows = false
): Promise<PurchaseDirectory> {
    const { supabase } = await requireAdmin()
    const filters = purchaseFilters(params)
    const { data, error } = await supabase.rpc('admin_purchase_list', {
        p_search: filters.q,
        p_status: filters.status,
        p_from: filters.from || null,
        p_to: filters.to || null,
        p_page: exportRows ? 1 : filters.page,
        p_size: exportRows ? 5001 : 25,
    })
    if (error) throw new Error('Unable to load purchases. Refresh to try again.')
    return data as PurchaseDirectory
}

export async function exportPurchases(params: PurchaseParams) {
    const report = await getPurchaseDirectory(params, true)
    if (report.total > 5000)
        throw new Error('Narrow the filters to 5,000 purchases or fewer before exporting.')
    return purchaseCSV(report.orders)
}

export async function getPurchaseDetail(id: string): Promise<PurchaseDetail | null> {
    const { supabase } = await requireAdmin()
    assertId(id)
    const { data, error } = await supabase.rpc('admin_purchase_detail', { p_id: id })
    if (error) throw new Error('Unable to load this purchase. Refresh to try again.')
    return data as PurchaseDetail | null
}

export async function savePurchase(id: string, version: number, payload: PurchaseDraft) {
    const { supabase, user } = await requireAdmin()
    assertId(id)
    if (!Number.isSafeInteger(version) || version < 0) throw new Error('Reload the purchase before saving.')
    validatePurchaseDraft(payload)
    const { data, error } = await supabase.rpc('admin_purchase_save', {
        p_id: id,
        p_version: version,
        p_payload: payload,
        p_actor: user.id,
    })
    if (error) return failure(error)
    revalidatePath('/admin/purchase/list')
    revalidatePath(`/admin/purchase/${id}`)
    return { ok: true as const, purchase: data as PurchaseDetail }
}

export async function transitionPurchase(id: string, version: number, status: 'ordered' | 'cancelled') {
    const { supabase, user } = await requireAdmin()
    assertId(id)
    if (!Number.isSafeInteger(version) || version < 1 || !['ordered', 'cancelled'].includes(status))
        throw new Error('Invalid purchase status change.')
    const { data, error } = await supabase.rpc('admin_purchase_transition', {
        p_id: id,
        p_version: version,
        p_status: status,
        p_actor: user.id,
    })
    if (error) return failure(error)
    revalidatePath('/admin/purchase/list')
    return { ok: true as const, purchase: data as PurchaseDetail }
}

export async function receivePurchase(
    id: string,
    version: number,
    receipt: string,
    payload: {
        received_on: string
        notes: string
        lines: { item_id: string; accepted: number; damaged: number }[]
    }
) {
    const { supabase, user } = await requireAdmin()
    assertId(id)
    assertId(receipt)
    if (
        !Number.isSafeInteger(version) ||
        version < 1 ||
        !validPurchaseDate(payload.received_on) ||
        payload.notes.length > 2000 ||
        !Array.isArray(payload.lines) ||
        !payload.lines.length ||
        payload.lines.length > 500 ||
        payload.lines.some(
            (line) =>
                !uuid.test(line.item_id) ||
                !Number.isSafeInteger(line.accepted) ||
                !Number.isSafeInteger(line.damaged) ||
                line.accepted < 0 ||
                line.damaged < 0 ||
                line.accepted + line.damaged > 1000000
        )
    )
        throw new Error('Check the delivery date, notes and whole-unit quantities.')
    const { data, error } = await supabase.rpc('admin_purchase_receive', {
        p_id: id,
        p_version: version,
        p_receipt: receipt,
        p_payload: payload,
        p_actor: user.id,
    })
    if (error) return failure(error)
    const purchase = data as PurchaseDetail
    const increments = new Map<string, number>()
    const variantByItemId = new Map((purchase?.items || []).map((item) => [item.id, item.variant_id]))
    for (const line of payload.lines) {
        const variantId = variantByItemId.get(line.item_id)
        if (variantId && line.accepted > 0) {
            increments.set(variantId, (increments.get(variantId) ?? 0) + line.accepted)
        }
    }
    if (increments.size > 0) {
        await notifyRestockedAfterIncrements(supabase, increments)
    }
    revalidatePath('/admin/purchase/list')
    revalidatePath('/admin/inventory')
    revalidatePath('/admin')
    return { ok: true as const, purchase }
}
