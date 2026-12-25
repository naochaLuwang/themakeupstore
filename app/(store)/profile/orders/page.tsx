import { createClient } from "@/utils/supabase/server"
import OrdersHistoryClient from "@/components/orders-history-client"

export default async function OrdersHistoryPage() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    const [{ data: orders, error }, { data: storePurchases }] = await Promise.all([
        supabase
            .from("orders")
            .select(`
                id,
                created_at,
                status,
                order_type,
                total,
                payment_status,
                payment_method,
                shipping_address,
                delivered_at,
                return_requests (status),
                order_items (id, product_id, product_name, variant_title, quantity, unit_price)
            `)
            .eq("user_id", user?.id)
            .order("created_at", { ascending: false }),
        user?.id
            ? supabase
                  .from("pos_store_purchases")
                  .select(
                      "id, sale_no, location_name, status, grand_total, paid_total, due_total, returned_total, discount_total, bill_discount_amount, extra_charge_amount, extra_charge_label, gst_total, coins_earned, tenders, items, purchased_at",
                  )
                  .eq("user_id", user.id)
                  .order("purchased_at", { ascending: false })
            : Promise.resolve({ data: [] }),
    ])

    if (error) return <div>Error loading orders.</div>

    let ordersWithThumbs = orders || []

    if (orders && orders.length > 0) {
        const productIds = orders
            .flatMap(o => o.order_items || [])
            .map((i: any) => i.product_id)
            .filter(Boolean)
        const uniqueIds = [...new Set(productIds)]

        const { data: products } = uniqueIds.length > 0
            ? await supabase.from('products').select('id, thumbnail_url').in('id', uniqueIds)
            : { data: null }

        const thumbMap: Record<string, string> = {}
        if (products) {
            for (const p of products) thumbMap[p.id] = p.thumbnail_url
        }

        ordersWithThumbs = orders.map(o => ({
            ...o,
            order_items: o.order_items?.map((oi: any) => ({
                ...oi,
                image_url: oi.product_id ? thumbMap[oi.product_id] : null,
            })),
        }))
    }

    const rawStorePurchases = (storePurchases || []) as Array<any>
    const storeBarcodes = [
        ...new Set(
            rawStorePurchases
                .flatMap((s) => (Array.isArray(s.items) ? s.items : []))
                .map((i: any) => (typeof i?.barcode === "string" ? i.barcode.trim() : ""))
                .filter(Boolean),
        ),
    ]
    const storeSkus = [
        ...new Set(
            rawStorePurchases
                .flatMap((s) => (Array.isArray(s.items) ? s.items : []))
                .map((i: any) => (typeof i?.sku === "string" ? i.sku.trim() : ""))
                .filter(Boolean),
        ),
    ]
    const barcodeThumbMap: Record<string, string> = {}
    const skuThumbMap: Record<string, string> = {}
    const [byBarcode, bySku] = await Promise.all([
        storeBarcodes.length > 0
            ? supabase
                  .from("product_variants")
                  .select("barcode, products(thumbnail_url)")
                  .in("barcode", storeBarcodes)
            : Promise.resolve({ data: null }),
        storeSkus.length > 0
            ? supabase
                  .from("product_variants")
                  .select("sku, products(thumbnail_url)")
                  .in("sku", storeSkus)
            : Promise.resolve({ data: null }),
    ])
    for (const row of (byBarcode.data || []) as Array<any>) {
        const prod = Array.isArray(row.products) ? row.products[0] : row.products
        if (row.barcode && prod?.thumbnail_url) {
            barcodeThumbMap[String(row.barcode).trim()] = prod.thumbnail_url
        }
    }
    for (const row of (bySku.data || []) as Array<any>) {
        const prod = Array.isArray(row.products) ? row.products[0] : row.products
        if (row.sku && prod?.thumbnail_url) {
            skuThumbMap[String(row.sku).toUpperCase()] = prod.thumbnail_url
        }
    }

    const storePurchasesWithThumbs = rawStorePurchases.map((s) => ({
        ...s,
        items: (Array.isArray(s.items) ? s.items : []).map((item: any) => {
            const barcodeKey =
                typeof item?.barcode === "string" ? item.barcode.trim() : ""
            const skuKey =
                typeof item?.sku === "string" ? item.sku.trim().toUpperCase() : ""
            return {
                ...item,
                image_url:
                    (barcodeKey ? barcodeThumbMap[barcodeKey] : null) ??
                    (skuKey ? skuThumbMap[skuKey] : null) ??
                    null,
            }
        }),
    }))

    return (
        <OrdersHistoryClient
            initialOrders={ordersWithThumbs}
            initialStorePurchases={storePurchasesWithThumbs}
        />
    )
}
