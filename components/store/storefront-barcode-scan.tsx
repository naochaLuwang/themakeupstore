"use client"

import { useState, useCallback } from "react"
import dynamic from "next/dynamic"
import { ScanBarcode, Loader2, Search, AlertCircle } from "lucide-react"
import { rememberViewedProduct } from "@/lib/storefront-history"
import { discoveryEvent } from "@/lib/storefront-events"
import { rememberBrowseOrigin } from "@/lib/storefront-navigation"
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog"

const DynamicBarcodeScanner = dynamic(() => import("@/components/pos/barcode-scanner"), {
    ssr: false,
    loading: () => (
        <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400"
        >
            <ScanBarcode className="h-4 w-4" />
        </span>
    ),
})

interface BarcodeApiResponse {
    found?: boolean
    code?: string
    url?: string
    error?: string
    product?: {
        id: string
        name: string
        thumbnail_url: string | null
    }
}

export function StorefrontBarcodeScan({
    buttonClassName,
    iconClassName = "h-4 w-4 shrink-0",
    source = "search",
    onNavigate,
    onSearchFallback,
}: {
    buttonClassName?: string
    iconClassName?: string
    source?: string
    onNavigate?: (url: string) => void
    onSearchFallback?: () => void
}) {
    const [lookingUp, setLookingUp] = useState(false)
    const [statusModal, setStatusModal] = useState<{
        title: string
        description: string
        code?: string
    } | null>(null)

    const goToUrl = useCallback(
        (url: string) => {
            if (onNavigate) {
                onNavigate(url)
            } else if (typeof window !== "undefined") {
                window.location.assign(url)
            }
        },
        [onNavigate]
    )

    const handleDetect = useCallback(
        async (rawCode: string) => {
            const code = rawCode.trim()
            if (!code) return

            setLookingUp(true)
            setStatusModal(null)

            try {
                const res = await fetch(`/api/products/barcode?${new URLSearchParams({ code })}`)
                const data = (await res.json().catch(() => ({}))) as BarcodeApiResponse

                if (!res.ok) {
                    setStatusModal({
                        title: "Couldn't check barcode",
                        description: data.error || "Please try scanning again or search by product name.",
                        code,
                    })
                    return
                }

                if (data.found && data.url) {
                    if (data.product?.id && data.product?.name) {
                        rememberViewedProduct({
                            id: data.product.id,
                            name: data.product.name,
                            thumbnail_url: data.product.thumbnail_url ?? null,
                        })
                    }
                    rememberBrowseOrigin(source)
                    discoveryEvent("search", { query: code, source: "barcode" })
                    goToUrl(data.url)
                    return
                }

                setStatusModal({
                    title: "Product not linked yet",
                    description:
                        "We couldn't find a product linked to this barcode. Try searching by product name or brand instead.",
                    code: data.code || code,
                })
            } catch {
                setStatusModal({
                    title: "Connection error",
                    description: "Please check your connection and try scanning again.",
                    code,
                })
            } finally {
                setLookingUp(false)
            }
        },
        [goToUrl, source]
    )

    return (
        <>
            <DynamicBarcodeScanner
                facingMode="environment"
                modalTitle="Scan Product Barcode"
                triggerTitle="Scan product barcode"
                disabled={lookingUp}
                triggerIcon={
                    lookingUp ? (
                        <Loader2 className={`${iconClassName} animate-spin text-[#fc2779]`} />
                    ) : (
                        <ScanBarcode className={iconClassName} strokeWidth={1.75} />
                    )
                }
                triggerClassName={
                    buttonClassName ||
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-pink-50 hover:text-[#fc2779] transition-colors disabled:opacity-50"
                }
                onDetect={handleDetect}
            />

            <Dialog open={Boolean(statusModal)} onOpenChange={(open) => !open && setStatusModal(null)}>
                <DialogContent className="sm:max-w-sm rounded-2xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-base">
                            <AlertCircle className="h-5 w-5 text-amber-500 shrink-0" />
                            <span>{statusModal?.title}</span>
                        </DialogTitle>
                        <DialogDescription className="text-sm text-slate-600 pt-1">
                            {statusModal?.description}
                        </DialogDescription>
                    </DialogHeader>

                    {statusModal?.code && (
                        <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-mono text-slate-700">
                            Scanned: {statusModal.code}
                        </div>
                    )}

                    <DialogFooter className="gap-2 sm:gap-2">
                        <button
                            type="button"
                            onClick={() => setStatusModal(null)}
                            className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                            Close
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setStatusModal(null)
                                if (onSearchFallback) onSearchFallback()
                                else goToUrl("/search")
                            }}
                            className="h-10 px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                        >
                            <Search className="h-3.5 w-3.5" />
                            Search by Name
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
