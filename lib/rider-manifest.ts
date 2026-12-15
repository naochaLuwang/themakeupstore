export interface ManifestSettlement {
    id: string
    expected_amount: number
    collected_amount: number
    collection_mode: "cash" | "upi_to_rider" | "short_paid"
    note?: string | null
    settled_at: string
}

export interface ManifestOrderRow {
    id: string
    status: string
    payment_method: string
    payment_status: string
    total: number
    created_at: string
    delivery_partner_id: string | null
    tracking_number?: string | null
    customer_phone?: string | null
    shipping_address?: {
        full_name?: string | null
        phone?: string | null
        street?: string | null
        area_name?: string | null
        city?: string | null
        pincode?: string | null
    } | null
    profiles?: { full_name?: string | null; phone?: string | null } | null
    delivery_partners?: { id: string; name: string } | null
    settlement?: ManifestSettlement | null
}

export interface ManifestSummary {
    totalStops: number
    codOrders: number
    prepaidOrders: number
    codExpected: number
    codSettled: number
    codPending: number
}

export function isCodOrder(order: Pick<ManifestOrderRow, "payment_method">): boolean {
    return String(order.payment_method || "").toLowerCase() === "cod"
}

export function computeManifestSummary(orders: ReadonlyArray<ManifestOrderRow>): ManifestSummary {
    let codOrders = 0
    let prepaidOrders = 0
    let codExpected = 0
    let codSettled = 0
    let codPending = 0

    for (const order of orders) {
        const total = Math.max(0, Number(order.total || 0))
        if (isCodOrder(order)) {
            codOrders += 1
            codExpected += total
            if (order.settlement) {
                const collected = Math.max(0, Number(order.settlement.collected_amount || 0))
                codSettled += collected
                codPending += Math.max(0, total - collected)
            } else if (String(order.payment_status || "").toLowerCase() === "paid") {
                codSettled += total
            } else {
                codPending += total
            }
        } else {
            prepaidOrders += 1
        }
    }

    return {
        totalStops: orders.length,
        codOrders,
        prepaidOrders,
        codExpected: Math.round(codExpected),
        codSettled: Math.round(codSettled),
        codPending: Math.round(codPending),
    }
}

export function formatOrderAddressLine(order: ManifestOrderRow): string {
    const addr = order.shipping_address
    if (!addr) return "Address not provided"
    return [addr.street, addr.area_name, addr.city, addr.pincode].filter(Boolean).join(", ") || "Address not provided"
}

export function formatWhatsAppRunSheet(
    partnerName: string,
    orders: ReadonlyArray<ManifestOrderRow>,
    dateLabel = "Today",
): string {
    const summary = computeManifestSummary(orders)
    const lines: string[] = [
        `*Run Sheet — ${partnerName}* (${dateLabel})`,
        `Stops: ${summary.totalStops} | Pending COD to collect: ₹${summary.codPending.toLocaleString("en-IN")}`,
        "",
    ]

    orders.forEach((order, index) => {
        const name = order.shipping_address?.full_name || order.profiles?.full_name || "Customer"
        const phone = order.shipping_address?.phone || order.customer_phone || order.profiles?.phone || "No phone"
        const addrLine = formatOrderAddressLine(order)
        const total = Math.round(Number(order.total || 0))
        const payLine = isCodOrder(order)
            ? order.payment_status === "paid" || order.settlement
                ? `COD ₹${total.toLocaleString("en-IN")} (Settled)`
                : `COLLECT COD: ₹${total.toLocaleString("en-IN")}`
            : `PREPAID (Paid · ₹${total.toLocaleString("en-IN")})`

        lines.push(`${index + 1}. *MUS-${order.id.slice(0, 8).toUpperCase()}* — ${name} (${phone})`)
        lines.push(`   ${addrLine}`)
        lines.push(`   ${payLine}`)
    })

    return lines.join("\n")
}
