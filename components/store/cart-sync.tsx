"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useCart } from "./use-cart"
import { createClient } from "@/utils/supabase/client"
import { CART_SYNC_DEBOUNCE_MS } from "@/lib/cart-constants"
import { variantFlashPricing, type FlashSaleRow } from "@/lib/flash-sale-helper"
import { normalizeLoyaltyTier, type LoyaltyTier } from "@/lib/loyalty-tiers"
import { getEffectiveLoyaltyTier } from "@/app/actions/loyalty"

export function CartSync({ userId }: { userId: string | null }) {
    const { items, setItems, clearCart } = useCart()
    const supabase = useMemo(() => createClient(), [])

    // Track if we have successfully merged the DB state into our Local State
    const [isSynced, setIsSynced] = useState(false)
    const initialPullDone = useRef(false)
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    // 1. CLEAR ON LOGOUT (avoid writes against an invalidated post-signout RLS session)
    const prevUserId = useRef(userId)
    useEffect(() => {
        if (prevUserId.current && !userId) {
            if (debounceRef.current) {
                clearTimeout(debounceRef.current)
                debounceRef.current = null
            }
            clearCart()
            initialPullDone.current = false
            setIsSynced(false)
        }
        prevUserId.current = userId
    }, [userId, clearCart])

    // 2. PULL & MERGE ON LOGIN (with live price/stock refresh)
    useEffect(() => {
        if (!userId || initialPullDone.current) return
        let cancelled = false

        async function pullAndMergeCart() {
            initialPullDone.current = true
            // Get user's cart
            const { data: cart } = await supabase
                .from('carts')
                .select('id')
                .eq('user_id', userId)
                .single()

            if (!cart) {
                setIsSynced(true)
                return
            }

            // Fetch items with joined product and LIVE variant data
            const { data: dbItems, error } = await supabase
                .from('cart_items')
                .select(`
                    quantity, 
                    unit_price, 
                    product_id, 
                    product_variant_id, 
                    products!inner(name, thumbnail_url, category_id, base_price, brand, discount_type, discount_value),
                    product_variants!inner(id,title, stock, price, discount_type, discount_value, image_url)
                `)
                .eq('cart_id', cart.id)

            if (dbItems && dbItems.length > 0) {
                // Fetch active/early-access flash sales and the user's tier
                const now = new Date().toISOString()
                const productIds = [...new Set(dbItems.map((ci: any) => ci.product_id))]
                const [{ data: flashRows }, { data: junctionRows }, effectiveTier] = await Promise.all([
                    supabase.from('flash_sales').select('*')
                        .eq('is_active', true).gte('ends_at', now),
                    supabase.from('product_categories').select('product_id, category_id').in('product_id', productIds),
                    getEffectiveLoyaltyTier().catch(() => null),
                ])
                const userTier: LoyaltyTier = normalizeLoyaltyTier(effectiveTier)
                const prodCats = new Map<string, string[]>()
                for (const row of junctionRows || []) {
                    const list = prodCats.get(row.product_id) || []
                    list.push(row.category_id)
                    prodCats.set(row.product_id, list)
                }

                // Build formatted items using LIVE variant price/stock (not stale unit_price/stock)
                const formatted = dbItems.map((ci: any) => {
                    const variant = ci.product_variants
                    const basePrice = Number(variant.price)
                    const pricing = variantFlashPricing({ ...variant, id:ci.product_variant_id }, { ...ci.products, id:ci.product_id, categoryIds:prodCats.get(ci.product_id) || [] }, (flashRows || []) as FlashSaleRow[], Date.now(), userTier)
                    return {
                        id: ci.product_variant_id,
                        productId: ci.product_id,
                        variantId: ci.product_variant_id,
                        categoryId: ci.products.category_id,
                        categoryIds: [...new Set([ci.products.category_id, ...(prodCats.get(ci.product_id) || [])].filter(Boolean))],
                        brand: ci.products.brand || '',
                        name: ci.products.name,
                        variantTitle: variant.title,
                        price: pricing.salePrice,
                        regularPrice: pricing.regularPrice,
                        mrp: basePrice,
                        originalPrice: basePrice,
                        image: variant.image_url || ci.products.thumbnail_url,
                        quantity: ci.quantity,
                        stock: variant.stock
                    }
                })

                if (cancelled) return

                // --- IDEMPOTENT RECONCILE ---
                // Read current local bag at merge time to avoid re-running effect on item changes
                const localItems = useCart.getState().items
                const merged = [...formatted]; // Start with DB items

                localItems.forEach(localItem => {
                    const existingIndex = merged.findIndex(i => i.variantId === localItem.variantId);
                    if (existingIndex > -1) {
                        // RECONCILE: Use max to avoid duplication but respect updates
                        merged[existingIndex].quantity = Math.max(localItem.quantity, merged[existingIndex].quantity);
                        // Use live stock from DB if available, otherwise keep local
                        merged[existingIndex].stock = merged[existingIndex].stock || localItem.stock;
                    } else {
                        // ADD: New items added while guest (includes gift/BXGY items)
                        merged.push(localItem);
                    }
                });

                // Filter out DB-originated gift/BXGY items (they shouldn't persist to DB)
                // and deduplicate items that exist in both DB and local as gifts
                const localGiftIds = new Set(localItems.filter(i => i.is_gift || i.is_bxgy_free).map(i => i.variantId))
                const seenVariantIds = new Set<string>()
                const finalMerged = merged.filter(item => {
                    // If it's a local gift/BXGY item, keep it
                    if (localGiftIds.has(item.variantId)) return true
                    // If it came from DB but is also a local gift, skip (local copy wins)
                    if (localItems.find(l => l.variantId === item.variantId && (l.is_gift || l.is_bxgy_free))) return false
                    // Deduplicate by variantId
                    if (seenVariantIds.has(item.variantId)) return false
                    seenVariantIds.add(item.variantId)
                    return true
                })

                // Restore gift/BXGY flags and price from local items
                const finalWithGiftFlags = finalMerged.map(item => {
                    const localMatch = localItems.find(l => l.variantId === item.variantId)
                    if (localMatch?.is_gift || localMatch?.is_bxgy_free) {
                        return {
                            ...item,
                            is_gift: localMatch.is_gift,
                            is_bxgy_free: localMatch.is_bxgy_free,
                            gift_rule_id: localMatch.gift_rule_id,
                            bxgy_rule_id: localMatch.bxgy_rule_id,
                            price: 0, // Always 0 for gifts/BXGY free items
                        }
                    }
                    return item
                })

                if (!cancelled) setItems(finalWithGiftFlags)
            }

            if (!cancelled) setIsSynced(true)
        }

        void pullAndMergeCart()
        return () => {
            cancelled = true
        }
    }, [userId, supabase, setItems])

    // 3. PUSH CHANGES TO DB (Debounced) — diff-based upsert to avoid race with cart page writes
    useEffect(() => {
        // Only push if: 1. User is logged in, 2. We've finished the initial pull
        if (!userId || !isSynced) return

        const syncToDb = async () => {
            try {
                // Use your RPC to ensure cart exists
                const { data: cartId, error: rpcError } = await supabase.rpc('get_or_create_cart', {
                    p_user_id: userId
                })

                if (!cartId || rpcError) return

                // Fetch existing DB items to compute a diff (avoids delete-all-reinsert race)
                const { data: existingRows } = await supabase
                    .from('cart_items')
                    .select('id, product_variant_id, quantity')
                    .eq('cart_id', cartId)

                const existingMap = new Map<string, { id: string; quantity: number }>()
                    ;(existingRows || []).forEach((r: any) => {
                        existingMap.set(r.product_variant_id, { id: r.id, quantity: r.quantity })
                    })

                const localVariantIds = new Set(items.map(i => i.variantId))

                // Deletes: rows in DB not in local cart
                const toDelete: string[] = []
                existingMap.forEach((val, variantId) => {
                    if (!localVariantIds.has(variantId)) toDelete.push(val.id)
                })

                // Upserts: rows in local cart (insert new, or update quantity if changed)
                // Skip gift/BXGY items — they are ephemeral and shouldn't persist to DB
                const toInsert: any[] = []
                const toUpdate: { id: string; quantity: number }[] = []
                items.forEach(i => {
                    if (i.is_gift || i.is_bxgy_free) return
                    const existing = existingMap.get(i.variantId)
                    if (!existing) {
                        toInsert.push({
                            cart_id: cartId,
                            product_id: i.productId,
                            product_variant_id: i.variantId,
                            quantity: i.quantity,
                            unit_price: i.price,
                            currency: 'INR'
                        })
                    } else if (existing.quantity !== i.quantity) {
                        toUpdate.push({ id: existing.id, quantity: i.quantity })
                    }
                })

                // Execute deletes
                if (toDelete.length > 0) {
                    await supabase.from('cart_items').delete().in('id', toDelete)
                }
                // Execute inserts
                if (toInsert.length > 0) {
                    await supabase.from('cart_items').insert(toInsert)
                }
                // Execute updates in parallel
                if (toUpdate.length > 0) {
                    await Promise.all(
                        toUpdate.map((u) =>
                            supabase.from('cart_items').update({ quantity: u.quantity }).eq('id', u.id)
                        )
                    )
                }
            } catch (err) {
                console.error("Cart Sync Error:", err)
            }
        }

        const debounce = setTimeout(syncToDb, CART_SYNC_DEBOUNCE_MS)
        debounceRef.current = debounce
        return () => {
            clearTimeout(debounce)
            if (debounceRef.current === debounce) debounceRef.current = null
        }
    }, [items, userId, isSynced, supabase])

    return null
}
