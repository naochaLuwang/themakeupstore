import { describe, expect, it } from "vitest"
import { computeManifestSummary, formatWhatsAppRunSheet, type ManifestOrderRow } from "./rider-manifest"

const sampleOrders: ManifestOrderRow[] = [
    {
        id: "11111111-1111-4111-8111-111111111111",
        status: "out_for_delivery",
        payment_method: "COD",
        payment_status: "unpaid",
        total: 1250,
        created_at: "2026-12-15T06:00:00Z",
        delivery_partner_id: "rider-1",
        shipping_address: {
            full_name: "Thoi Devi",
            phone: "9876543210",
            street: "Keishampat Junction",
            area_name: "Imphal West",
            city: "Imphal",
            pincode: "795001",
        },
        settlement: null,
    },
    {
        id: "22222222-2222-4222-8222-222222222222",
        status: "delivered",
        payment_method: "COD",
        payment_status: "paid",
        total: 800,
        created_at: "2026-12-15T05:00:00Z",
        delivery_partner_id: "rider-1",
        shipping_address: {
            full_name: "Sanathoi Singh",
            phone: "9862001122",
            street: "Wangkhei",
            city: "Imphal",
            pincode: "795005",
        },
        settlement: {
            id: "s-1",
            expected_amount: 800,
            collected_amount: 800,
            collection_mode: "cash",
            settled_at: "2026-12-15T09:00:00Z",
        },
    },
    {
        id: "33333333-3333-4333-8333-333333333333",
        status: "out_for_delivery",
        payment_method: "razorpay",
        payment_status: "paid",
        total: 1599,
        created_at: "2026-12-15T04:00:00Z",
        delivery_partner_id: "rider-1",
        shipping_address: {
            full_name: "Linthoi Chanu",
            phone: "9856112233",
            street: "Singjamei",
            city: "Imphal",
            pincode: "795008",
        },
        settlement: null,
    },
]

describe("rider manifest summary and WhatsApp formatting", () => {
    it("computes stops, COD expected, settled cash, and pending COD accurately", () => {
        expect(computeManifestSummary(sampleOrders)).toEqual({
            totalStops: 3,
            codOrders: 2,
            prepaidOrders: 1,
            codExpected: 2050,
            codSettled: 800,
            codPending: 1250,
        })
    })

    it("formats a copy-ready WhatsApp run sheet", () => {
        const text = formatWhatsAppRunSheet("THE MAKEUP STORE", sampleOrders, "Today")
        expect(text).toContain("*Run Sheet — THE MAKEUP STORE* (Today)")
        expect(text).toContain("Stops: 3 | Pending COD to collect: ₹1,250")
        expect(text).toContain("COLLECT COD: ₹1,250")
        expect(text).toContain("PREPAID (Paid · ₹1,599)")
    })
})
