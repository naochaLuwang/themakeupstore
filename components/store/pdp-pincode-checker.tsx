"use client"

import { MapPin, Truck, Store } from "lucide-react"
import { FREE_SHIPPING_THRESHOLD } from "@/lib/cart-constants"
import type { PincodeQuote } from "@/lib/pincode-delivery"

interface PdpPincodeCheckerProps {
    pincode: string
    onPincodeChange: (next: string) => void
    checking: boolean
    status: "idle" | "available" | "unavailable"
    showInput: boolean
    onOpenInput: () => void
    onCheck: () => void
    onOpenList: () => void
    quote: PincodeQuote | null
    className?: string
}

export function PdpPincodeChecker({
    pincode,
    onPincodeChange,
    checking,
    status,
    showInput,
    onOpenInput,
    onCheck,
    onOpenList,
    quote,
    className = "",
}: PdpPincodeCheckerProps) {
    return (
        <div
            data-pincode-checker
            className={`border border-gray-200 rounded-xl bg-gray-50/80 p-3 space-y-2 ${className}`}
        >
            {status === "idle" || showInput ? (
                <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-gray-400 shrink-0" />
                    <input
                        type="text"
                        inputMode="numeric"
                        placeholder="Enter 6-digit delivery PIN"
                        aria-label="Enter delivery pincode"
                        value={pincode}
                        onChange={(e) => onPincodeChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault()
                                onCheck()
                            }
                        }}
                        maxLength={6}
                        className="flex-1 min-w-0 bg-transparent text-sm text-gray-800 placeholder:text-gray-400 rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                    />
                    <button
                        type="button"
                        onClick={onCheck}
                        disabled={checking || pincode.trim().length !== 6}
                        className="px-3.5 py-1.5 bg-gray-900 text-white text-xs font-bold rounded-lg disabled:opacity-45 hover:bg-black transition-colors shrink-0"
                    >
                        {checking ? (
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : "Check"}
                    </button>
                </div>
            ) : status === "available" && quote ? (
                <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                            <Truck className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                            <div className="min-w-0">
                                <p className="text-xs font-bold text-gray-900 leading-snug">
                                    {quote.deliveryEstimate}
                                </p>
                                <p className="text-[11px] text-gray-600 mt-0.5 leading-snug">
                                    PIN {quote.pincode} ({quote.areaLabel}) ·{" "}
                                    {quote.qualifiesFreeDelivery ? (
                                        <span className="font-bold text-emerald-700">FREE delivery</span>
                                    ) : (
                                        <>
                                            <span className="font-bold text-gray-900">
                                                ₹{quote.effectiveFee.toLocaleString("en-IN")}
                                            </span>{" "}
                                            ({quote.methodName} · free at ₹{FREE_SHIPPING_THRESHOLD.toLocaleString("en-IN")}+)
                                        </>
                                    )}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onOpenInput}
                            className="text-[#fc2779] text-xs font-bold shrink-0 hover:underline"
                        >
                            Change
                        </button>
                    </div>
                </div>
            ) : (
                <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                            <MapPin className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                            <div className="min-w-0">
                                <p className="text-xs text-red-600 font-semibold leading-snug">
                                    Courier delivery unavailable for {pincode}
                                </p>
                                <p className="text-[11px] text-gray-600 mt-0.5 flex items-center gap-1">
                                    <Store className="w-3 h-3 text-[#fc2779] shrink-0" />
                                    <span>Free Store Pickup available at Wangkhei Store</span>
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onOpenInput}
                            className="text-[#fc2779] text-xs font-bold shrink-0 hover:underline"
                        >
                            Change
                        </button>
                    </div>
                </div>
            )}

            <button
                type="button"
                onClick={onOpenList}
                className="text-[11px] font-semibold text-[#fc2779] hover:underline transition-colors"
            >
                See serviceable pincodes
            </button>
        </div>
    )
}
