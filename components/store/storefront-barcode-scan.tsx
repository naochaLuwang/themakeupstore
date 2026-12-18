"use client"

import { useState, useCallback, useMemo } from "react"
import dynamic from "next/dynamic"
import { ScanBarcode, Loader2, Search, AlertCircle, ShoppingBag, Eye, Check, ScanFace } from "lucide-react"
import { toast } from "sonner"
import { rememberViewedProduct } from "@/lib/storefront-history"
import { discoveryEvent } from "@/lib/storefront-events"
import { rememberBrowseOrigin } from "@/lib/storefront-navigation"
import { useCart } from "@/components/store/use-cart"
import { useFlashSales } from "@/components/store/flash-sales-provider"
import { variantFlashPricing } from "@/lib/flash-sale-helper"
import { detectTryOnProfile, isValidTryOnHex } from "@/lib/virtual-try-on"
import { hapticLight } from "@/lib/haptics"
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

const DynamicVirtualTryOnModal = dynamic(
    () => import("@/components/store/virtual-try-on-modal").then((m) => ({ default: m.VirtualTryOnModal })),
    { ssr: false }
)

interface MatchedProduct {
    id: string
    name: string
    brand: string | null
    slug: string | null
    thumbnail_url: string | null
    has_variants: boolean
    category_id?: string | null
    category_ids?: string[]
    category_tokens?: string[]
    discount_type?: string | null
    discount_value?: number | null
}

interface MatchedVariant {
    id: string
    title: string | null
    price: number | null
    stock: number | null
    hex_code: string | null
    image_url: string | null
    discount_type?: string | null
    discount_value?: number | null
}

interface BarcodeApiResponse {
    found?: boolean
    code?: string
    url?: string
    error?: string
    product?: MatchedProduct
    variant?: MatchedVariant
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
    const addItem = useCart((s) => s.addItem)
    const openDrawer = useCart((s) => s.openDrawer)
    const { sales, now, userTier } = useFlashSales()

    const [lookingUp, setLookingUp] = useState(false)
    const [addedToBag, setAddedToBag] = useState(false)
    const [tryOnOpen, setTryOnOpen] = useState(false)
    const [matchedResult, setMatchedResult] = useState<{
        code: string
        url: string
        product: MatchedProduct
        variant: MatchedVariant
    } | null>(null)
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
            setAddedToBag(false)
            setMatchedResult(null)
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

                if (data.found && data.url && data.product && data.variant) {
                    rememberViewedProduct({
                        id: data.product.id,
                        name: data.product.name,
                        thumbnail_url: data.product.thumbnail_url ?? null,
                    })
                    rememberBrowseOrigin(source)
                    discoveryEvent("search", { query: code, source: "barcode" })
                    setMatchedResult({
                        code: data.code || code,
                        url: data.url,
                        product: data.product,
                        variant: data.variant,
                    })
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
        [source]
    )

    const pricing = useMemo(() => {
        if (!matchedResult) return null
        const { product, variant } = matchedResult
        return variantFlashPricing(
            {
                id: variant.id,
                price: Number(variant.price ?? 0),
                discount_type: variant.discount_type ?? null,
                discount_value: variant.discount_value ?? null,
            },
            {
                id: product.id,
                brand: product.brand ?? null,
                category_id: product.category_id ?? null,
                categoryIds: product.category_ids || [],
                discount_type: product.discount_type ?? null,
                discount_value: product.discount_value ?? null,
            },
            sales,
            now || Date.now(),
            userTier
        )
    }, [matchedResult, sales, now, userTier])

    const handleAddToBag = () => {
        if (!matchedResult || !pricing) return
        const { product, variant } = matchedResult
        const stock = Number(variant.stock ?? 0)
        if (stock <= 0) return

        hapticLight()
        const categoryIds = product.category_ids || (product.category_id ? [product.category_id] : [])
        const result = addItem({
            id: variant.id || product.id,
            productId: product.id,
            variantId: variant.id || product.id,
            name: product.name,
            price: pricing.salePrice,
            regularPrice: pricing.regularPrice,
            mrp: pricing.mrp,
            originalPrice: pricing.mrp,
            image: variant.image_url || product.thumbnail_url || "",
            quantity: 1,
            variantTitle: variant.title || "Standard",
            categoryId: product.category_id || categoryIds[0] || "",
            categoryIds,
            brand: product.brand || "",
            stock,
        })

        if (result?.capped) {
            toast.info(`Only ${result.maxQty} in stock — quantity capped`)
        } else {
            toast.success("Added to bag")
        }
        setAddedToBag(true)
    }

    const handleViewProduct = () => {
        if (!matchedResult) return
        const targetUrl = matchedResult.url
        setMatchedResult(null)
        goToUrl(targetUrl)
    }

    const matchedStock = Number(matchedResult?.variant.stock ?? 0)
    const isOutOfStock = matchedResult ? matchedStock <= 0 : false
    const discountPct =
        pricing && pricing.mrp > pricing.salePrice
            ? Math.round(((pricing.mrp - pricing.salePrice) / pricing.mrp) * 100)
            : 0
    const tryOnProfile = useMemo(() => {
        if (!matchedResult || !isValidTryOnHex(matchedResult.variant.hex_code)) return null
        return detectTryOnProfile(
            matchedResult.product.name,
            matchedResult.product.category_tokens || []
        )
    }, [matchedResult])

    return (
        <>
            <DynamicBarcodeScanner
                facingMode="environment"
                theme="boutique"
                modalTitle="Scan Product"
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

            {/* Matched Product Quick Action Dialog */}
            <Dialog
                open={Boolean(matchedResult)}
                onOpenChange={(open) => {
                    if (!open) {
                        setMatchedResult(null)
                        setAddedToBag(false)
                    }
                }}
            >
                <DialogContent className="sm:max-w-md rounded-2xl p-5 sm:p-6">
                    <DialogHeader className="text-left">
                        <DialogTitle className="text-sm font-bold uppercase tracking-wider text-[#fc2779]">
                            Barcode Matched
                        </DialogTitle>
                        <DialogDescription className="sr-only">
                            View product details or add this item directly to your bag
                        </DialogDescription>
                    </DialogHeader>

                    {matchedResult && pricing && (
                        <div className="space-y-5">
                            <div className="flex gap-4 items-start">
                                {matchedResult.variant.image_url || matchedResult.product.thumbnail_url ? (
                                    <img
                                        src={matchedResult.variant.image_url || matchedResult.product.thumbnail_url || ""}
                                        alt={matchedResult.product.name}
                                        className="w-20 h-20 rounded-2xl object-cover border border-slate-100 bg-slate-50 shrink-0"
                                    />
                                ) : (
                                    <div className="w-20 h-20 rounded-2xl border border-slate-100 bg-slate-100 shrink-0" />
                                )}

                                <div className="min-w-0 flex-1 space-y-1">
                                    {matchedResult.product.brand && (
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                            {matchedResult.product.brand}
                                        </p>
                                    )}
                                    <h3 className="text-base font-bold text-slate-900 leading-snug">
                                        {matchedResult.product.name}
                                    </h3>

                                    {(matchedResult.product.has_variants ||
                                        (matchedResult.variant.title &&
                                            matchedResult.variant.title !== "Standard")) && (
                                        <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                                            {matchedResult.variant.hex_code && (
                                                <span
                                                    className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                                                    style={{ backgroundColor: matchedResult.variant.hex_code }}
                                                />
                                            )}
                                            <span>{matchedResult.variant.title}</span>
                                        </div>
                                    )}

                                    <div className="flex items-baseline gap-2 pt-1 flex-wrap">
                                        <span className="text-lg font-black text-slate-900">
                                            ₹{Math.round(pricing.salePrice).toLocaleString()}
                                        </span>
                                        {pricing.mrp > pricing.salePrice && (
                                            <>
                                                <span className="text-xs text-slate-400 line-through">
                                                    ₹{Math.round(pricing.mrp).toLocaleString()}
                                                </span>
                                                {discountPct > 0 && (
                                                    <span className="text-[11px] font-bold text-[#fc2779]">
                                                        {discountPct}% OFF
                                                    </span>
                                                )}
                                            </>
                                        )}
                                        {isOutOfStock && (
                                            <span className="text-xs font-semibold text-rose-600">
                                                Out of stock
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-2.5">
                                {tryOnProfile && (
                                    <button
                                        type="button"
                                        onClick={() => setTryOnOpen(true)}
                                        className="w-full h-10 px-4 rounded-xl bg-pink-50 border border-pink-200 text-xs font-bold text-[#fc2779] hover:bg-pink-100 inline-flex items-center justify-center gap-2 transition-colors"
                                    >
                                        <ScanFace className="w-4 h-4" />
                                        Try On Shade Live
                                    </button>
                                )}
                                <div className="grid grid-cols-2 gap-2.5">
                                    <button
                                        type="button"
                                        onClick={handleViewProduct}
                                        className="h-11 px-4 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900 hover:bg-slate-50 inline-flex items-center justify-center gap-2 transition-colors"
                                    >
                                        <Eye className="w-4 h-4" />
                                        View Product
                                    </button>

                                    {addedToBag ? (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setMatchedResult(null)
                                                setAddedToBag(false)
                                                openDrawer()
                                            }}
                                            className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                                        >
                                            <Check className="w-4 h-4" />
                                            View Bag
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={handleAddToBag}
                                            disabled={isOutOfStock}
                                            className="h-11 px-4 rounded-xl bg-[#fc2779] hover:bg-pink-600 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                                        >
                                            <ShoppingBag className="w-4 h-4" />
                                            {isOutOfStock ? "Out of Stock" : "Add to Bag"}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            {tryOnOpen && tryOnProfile && matchedResult && pricing && (
                <DynamicVirtualTryOnModal
                    open={tryOnOpen}
                    onClose={() => setTryOnOpen(false)}
                    productName={matchedResult.product.name}
                    brand={matchedResult.product.brand}
                    profile={tryOnProfile}
                    variants={[matchedResult.variant]}
                    selectedVariantId={matchedResult.variant.id}
                    getVariantPrice={() => ({ salePrice: pricing.salePrice, mrp: pricing.mrp })}
                    onQuickAddVariant={() => {
                        handleAddToBag()
                        setTryOnOpen(false)
                    }}
                />
            )}

            {/* Error / Unmapped Fallback Dialog */}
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
