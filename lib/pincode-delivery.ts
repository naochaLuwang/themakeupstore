import { FREE_SHIPPING_THRESHOLD } from "@/lib/cart-constants"

export interface PincodeQuote {
    pincode: string
    areaLabel: string
    methodName: string
    baseFee: number
    effectiveFee: number
    qualifiesFreeDelivery: boolean
    remainingForFreeShipping: number
    deliveryEstimate: string
}

export function formatEstimatedDeliveryDate(deliveryLabel: string, now: Date = new Date()): string {
    const clean = (deliveryLabel || "").trim()
    if (!clean) return "Delivery estimate available at checkout"

    const opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }

    if (/FRI\/SAT/i.test(clean)) {
        const d = new Date(now)
        const currentDay = d.getDay()
        let diff = 6 - currentDay
        if (diff <= 0) diff += 7
        d.setDate(d.getDate() + diff)
        return `Delivery by ${d.toLocaleDateString("en-IN", opts)}`
    }

    if (/same\s*day/i.test(clean)) {
        return `Delivery by ${now.toLocaleDateString("en-IN", opts)}`
    }

    const rangeMatch = clean.match(/(\d+)\s*-\s*(\d+)/)
    if (rangeMatch) {
        const maxDays = parseInt(rangeMatch[2], 10)
        const d = new Date(now)
        d.setDate(d.getDate() + maxDays)
        return `Delivery by ${d.toLocaleDateString("en-IN", opts)}`
    }

    const singleDayMatch = clean.match(/^(\d+)\s*day/i)
    if (singleDayMatch) {
        const days = parseInt(singleDayMatch[1], 10)
        const d = new Date(now)
        d.setDate(d.getDate() + days)
        return `Delivery by ${d.toLocaleDateString("en-IN", opts)}`
    }

    return `Delivery: ${clean}`
}

export function buildPincodeQuote(input: {
    pincode: string
    areaName?: string | null
    zoneName?: string | null
    methodName?: string | null
    methodPrice: number
    deliveryTimeLabel: string
    itemPrice: number
    cartSubtotal?: number
    now?: Date
}): PincodeQuote {
    const baseFee = Math.max(0, Math.round(Number(input.methodPrice) || 0))
    const qualifyingOrderTotal = Math.max(
        Number(input.itemPrice) || 0,
        Number(input.cartSubtotal) || 0
    )
    const qualifiesFreeDelivery = baseFee === 0 || qualifyingOrderTotal >= FREE_SHIPPING_THRESHOLD
    const effectiveFee = qualifiesFreeDelivery ? 0 : baseFee
    const remainingForFreeShipping = Math.max(0, Math.ceil(FREE_SHIPPING_THRESHOLD - qualifyingOrderTotal))
    const areaLabel = [input.areaName, input.zoneName].find((part) => typeof part === "string" && part.trim().length > 0)?.trim() || `PIN ${input.pincode}`

    return {
        pincode: input.pincode,
        areaLabel,
        methodName: (input.methodName || "Standard Delivery").trim(),
        baseFee,
        effectiveFee,
        qualifiesFreeDelivery,
        remainingForFreeShipping,
        deliveryEstimate: formatEstimatedDeliveryDate(input.deliveryTimeLabel, input.now),
    }
}
