import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { fetchOrderPromoMeta } from "@/lib/order-promo-meta"
import { CartClearer } from "@/components/store/cart-clearer"
import { ReceiptPage } from "./receipt"
import { redirect } from "next/navigation"

export default async function OrderSuccessPage(props: { searchParams: Promise<{ orderId?: string }> }) {
    const searchParams = await props.searchParams
    const orderId = searchParams.orderId

    if (!orderId) redirect("/")

    const supabase = await createClient()

    const { data: order } = await supabase
        .from("orders")
        .select(`
            id, created_at, order_type, total, shipping_price, shipping_label,
            payment_method, payment_status, razorpay_payment_id,
            promo_code, promo_discount_amount, bxgy_discount_amount, coin_discount_amount, gift_card_discount,
            manual_discount_amount, additional_charges, additional_charges_label, offer_snapshot,
            shipping_address,
            order_items (
                id, product_name, variant_title, quantity, unit_price, mrp, is_gift
            )
        `)
        .eq("id", orderId)
        .maybeSingle()

    if (!order) redirect("/")

    const promoMeta = order.promo_code
        ? await createAdminClient().then((db) => fetchOrderPromoMeta(db, order.promo_code)).catch(() => null)
        : null

    return (
        <>
            <CartClearer />
            <ReceiptPage order={order} promoMeta={promoMeta} />
        </>
    )
}