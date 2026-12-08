"use client"

import { useEffect, useState } from "react"
import { Clock } from "lucide-react"
import { getDispatchCutoffStatus, type DispatchCutoffStatus } from "@/lib/dispatch-cutoff"

interface DispatchCutoffNoticeProps {
    variant?: "product" | "pickup"
    className?: string
}

export function DispatchCutoffNotice({ variant = "product", className = "" }: DispatchCutoffNoticeProps) {
    const [status, setStatus] = useState<DispatchCutoffStatus | null>(null)

    useEffect(() => {
        const update = () => setStatus(getDispatchCutoffStatus())
        update()
        const intervalId = window.setInterval(update, 1000)
        return () => window.clearInterval(intervalId)
    }, [])

    if (!status) return null

    if (variant === "pickup") {
        return (
            <div
                data-dispatch-cutoff="pickup"
                className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] font-medium ${
                    status.isSameDayActive
                        ? "bg-emerald-50 border border-emerald-200/80 text-emerald-800"
                        : "bg-amber-50 border border-amber-200/80 text-amber-800"
                } ${className}`}
            >
                <Clock className={`w-3.5 h-3.5 shrink-0 ${status.isSameDayActive ? "text-emerald-600" : "text-amber-600"}`} />
                <span className="leading-snug">
                    {status.isSameDayActive ? (
                        <>
                            Order within <strong className="font-bold tabular-nums">{status.formattedRemaining}</strong> for today&apos;s pickup · {status.pickupNote}
                        </>
                    ) : (
                        status.pickupNote
                    )}
                </span>
            </div>
        )
    }

    return (
        <div
            data-dispatch-cutoff="product"
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                status.isSameDayActive
                    ? "border-emerald-200/80 bg-emerald-50/70 text-emerald-900"
                    : "border-slate-200 bg-slate-50 text-slate-700"
            } ${className}`}
        >
            <Clock className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${status.isSameDayActive ? "text-emerald-600" : "text-slate-500"}`} />
            <div className="min-w-0 leading-snug">
                <p className="font-semibold">{status.headline}</p>
                <p className="text-[11px] opacity-85 mt-0.5">{status.pickupNote}</p>
            </div>
        </div>
    )
}
