"use server"

import { requireAdmin } from '@/lib/admin'
import { createAdminClient } from '@/utils/supabase/admin'
import { encodeSharedBagParam } from '@/lib/shared-bag'
import {
    customerDateRange, directoryPage,
    type DirectoryParams, type CustomerDirectory, type CustomerOrder, type RecoveryDirectory,
} from '@/lib/admin-directory'

export async function getCustomerDirectory(params: DirectoryParams) {
    const { supabase } = await requireAdmin()
    const dates = customerDateRange(params)
    const { data, error } = await supabase.rpc('admin_customer_directory', {
        p_search: (params.q || '').trim().slice(0, 200), p_from: dates.from, p_before: dates.before,
        p_page: directoryPage(params.page), p_page_size: 25,
    })
    if (error) {
        console.error('[Customer directory] Read failed', { code: error.code })
        throw new Error('Unable to load customers. Please try again.')
    }
    return data as CustomerDirectory
}

export async function getCustomerHistory(id: string, requestedPage?: string) {
    const { supabase } = await requireAdmin()
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
    const [directory, ordersCount] = await Promise.all([
        supabase.rpc('admin_customer_directory', { p_customer_id: id, p_page_size: 1 }),
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('user_id', id),
    ])
    if (directory.error || ordersCount.error) throw new Error('Unable to load customer history. Please try again.')
    const customer = (directory.data as CustomerDirectory).customers[0]
    if (!customer) return null
    const total = ordersCount.count || 0
    const totalPages = Math.max(1, Math.ceil(total / 25))
    const page = Math.min(directoryPage(requestedPage), totalPages)
    const { data, error } = await supabase.from('orders')
        .select('id,total,status,payment_status,created_at').eq('user_id', id)
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .range((page - 1) * 25, page * 25 - 1)
    if (error) throw new Error('Unable to load customer orders. Please try again.')
    return { customer, orders: (data || []) as CustomerOrder[], total, page, totalPages }
}

export async function getCartRecoveryDirectory(params: { page?: string; status?: string } = {}) {
    const { supabase } = await requireAdmin()
    const status = ['pending', 'sent'].includes(params.status || '') ? params.status! : 'all'
    const { data, error } = await supabase.rpc('admin_cart_recovery_directory', {
        p_page: directoryPage(params.page), p_page_size: 25, p_status: status,
    })
    if (error) {
        console.error('[Cart recovery] Read failed', { code: error.code })
        throw new Error('Unable to load abandoned carts. Please try again.')
    }
    const directory = data as RecoveryDirectory
    if (directory?.carts?.length) {
        try {
            const admin = await createAdminClient()
            const cartIds = directory.carts.map(cart => cart.id)
            const { data: rows } = await admin
                .from('cart_items')
                .select('cart_id, product_variant_id, quantity')
                .in('cart_id', cartIds)
                .not('product_variant_id', 'is', null)
            if (rows?.length) {
                const byCart = new Map<string, Array<{ variantId: string; quantity: number }>>()
                for (const row of rows as Array<{ cart_id: string; product_variant_id: string | null; quantity: number }>) {
                    if (!row.product_variant_id) continue
                    const list = byCart.get(row.cart_id) || []
                    list.push({ variantId: row.product_variant_id, quantity: Number(row.quantity) || 1 })
                    byCart.set(row.cart_id, list)
                }
                for (const cart of directory.carts) {
                    const entries = byCart.get(cart.id)
                    if (!entries?.length) continue
                    const encoded = encodeSharedBagParam(entries)
                    if (encoded) cart.recovery_bag = encoded
                }
            }
        } catch {
            // Leave recovery_bag unset if secondary item lookup fails
        }
    }
    return directory
}

export async function getCustomer360Insights(id: string) {
    await requireAdmin()
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null

    const db = await createAdminClient()
    const [profileRes, loyaltyRes, referralsRes, voucherRes, addressesRes, cartRes, pushRes, walletAccRes, walletTxRes] = await Promise.all([
        db.from('profiles').select('referral_code').eq('id', id).maybeSingle(),
        db.from('loyalty_points').select('balance, lifetime_earned, tier').eq('user_id', id).maybeSingle(),
        db.from('referrals').select('status').eq('referrer_id', id),
        db.from('welcome_vouchers')
            .select('code, source, promo_codes(used_count, is_active, expires_at)')
            .eq('user_id', id)
            .maybeSingle(),
        db.from('user_addresses')
            .select('id, label, full_name, phone, street, city, state, pincode, is_default')
            .eq('user_id', id)
            .order('is_default', { ascending: false })
            .limit(10),
        db.from('carts')
            .select('id, updated_at, cart_items(quantity, product_variants(price, title, products(name)))')
            .eq('user_id', id)
            .maybeSingle(),
        db.from('push_subscriptions')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', id)
            .not('fcm_token', 'is', null),
        db.from('wallet_accounts').select('balance, updated_at').eq('user_id', id).maybeSingle(),
        db.from('wallet_transactions')
            .select('id, kind, source, amount, balance_before, balance_after, reference_type, reference_id, note, created_at')
            .eq('user_id', id)
            .order('created_at', { ascending: false })
            .limit(10),
    ])

    const referrals = referralsRes.data || []
    const voucherRow = voucherRes.data as {
        code: string
        source: string
        promo_codes?: { used_count?: number; is_active?: boolean; expires_at?: string | null } | null
    } | null
    let welcomeVoucher: { code: string; source: string; status: 'available' | 'redeemed' | 'expired' } | null = null
    if (voucherRow?.promo_codes) {
        const p = voucherRow.promo_codes
        const isRedeemed = Number(p.used_count || 0) >= 1 || !p.is_active
        const isExpired = !isRedeemed && !!p.expires_at && Date.parse(p.expires_at) <= Date.now()
        welcomeVoucher = {
            code: voucherRow.code,
            source: voucherRow.source,
            status: isRedeemed ? 'redeemed' : isExpired ? 'expired' : 'available',
        }
    }

    const rawCartItems = (cartRes.data as {
        updated_at?: string | null
        cart_items?: Array<{
            quantity: number
            product_variants?: { price?: number; title?: string; products?: { name?: string } | null } | null
        }>
    } | null)
    const cartItems = (rawCartItems?.cart_items || []).map((item) => ({
        name: item.product_variants?.products?.name || 'Product',
        variantTitle: item.product_variants?.title || '',
        quantity: Number(item.quantity || 1),
        price: Number(item.product_variants?.price || 0),
    }))

    return {
        referralCode: profileRes.data?.referral_code || null,
        loyalty: {
            balance: Number(loyaltyRes.data?.balance || 0),
            lifetimeEarned: Number(loyaltyRes.data?.lifetime_earned || 0),
            tier: String(loyaltyRes.data?.tier || 'bronze'),
        },
        referrals: {
            rewarded: referrals.filter((r) => r.status === 'rewarded').length,
            pending: referrals.filter((r) => r.status === 'pending').length,
        },
        welcomeVoucher,
        addresses: addressesRes.data || [],
        activeCart: {
            updatedAt: rawCartItems?.updated_at || null,
            itemCount: cartItems.reduce((sum, i) => sum + i.quantity, 0),
            subtotal: cartItems.reduce((sum, i) => sum + i.price * i.quantity, 0),
            items: cartItems,
        },
        pushDevicesCount: pushRes.count ?? 0,
        wallet: {
            balance: Number(walletAccRes.data?.balance || 0),
            updatedAt: walletAccRes.data?.updated_at || null,
            transactions: (walletTxRes.data || []).map((t) => ({
                id: t.id as string,
                kind: (t.kind === 'debit' ? 'debit' : 'credit') as 'credit' | 'debit',
                source: String(t.source),
                amount: Number(t.amount || 0),
                balance_before: Number(t.balance_before || 0),
                balance_after: Number(t.balance_after || 0),
                reference_type: (t.reference_type as string | null) ?? null,
                reference_id: (t.reference_id as string | null) ?? null,
                note: (t.note as string | null) ?? null,
                created_at: String(t.created_at),
            })),
        },
    }
}
