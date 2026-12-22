"use client"

import { useState, useMemo, useRef, useEffect, useCallback } from "react"
import Link from "next/link"
import { toast } from "sonner"
import {
    ScanBarcode,
    Search,
    Save,
    Loader2,
    Trash2,
    CheckCircle2,
    AlertTriangle,
    Zap,
    SkipForward,
    ChevronLeft,
    ChevronRight,
    Copy,
    Volume2,
    VolumeX,
    ExternalLink,
    X,
} from "lucide-react"
import BarcodeScanner from "@/components/pos/barcode-scanner"
import { Input } from "@/components/ui/input"
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog"
import {
    updateVariantBarcode,
    lookupAdminBarcode,
    type BarcodeConflictInfo,
    type BarcodeLookupVariant,
} from "@/app/actions/barcodes"
import { classifyBarcodeFormat } from "@/lib/barcodes"

export interface BarcodeVariantRow {
    id: string
    title: string | null
    sku: string | null
    barcode: string | null
    stock: number | null
    price: number | null
    hex_code: string | null
    image_url: string | null
    is_default: boolean | null
}

export interface BarcodeProduct {
    id: string
    name: string
    brand: string | null
    slug: string | null
    status: string | null
    thumbnail_url: string | null
    has_variants: boolean | null
    product_categories?: { category_id: string }[] | null
    product_variants?: BarcodeVariantRow[] | null
}

export interface BarcodeCategory {
    id: string
    name: string
}

interface FlattenedVariant {
    variantId: string
    productId: string
    productName: string
    productBrand: string | null
    productStatus: string | null
    productSlug: string | null
    productThumbnail: string | null
    hasVariants: boolean
    categoryIds: string[]
    variantTitle: string
    sku: string | null
    barcode: string | null
    stock: number
    price: number
    hexCode: string | null
    imageUrl: string | null
    isDefault: boolean
}

type BarcodeFilter = "all" | "missing" | "mapped"
type StatusFilter = "active" | "all"

const PAGE_SIZE = 60

function playSuccessBeep(enabled: boolean) {
    if (!enabled || typeof window === "undefined") return
    try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        if (!AudioCtx) return
        const ctx = new AudioCtx()
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = "sine"
        osc.frequency.setValueAtTime(1046.5, ctx.currentTime)
        gain.gain.setValueAtTime(0.06, ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start()
        osc.stop(ctx.currentTime + 0.14)
    } catch {
        // Ignore audio restrictions cleanly
    }
}

export default function BarcodeManager({
    initialProducts,
    categories,
}: {
    initialProducts: BarcodeProduct[]
    categories: BarcodeCategory[]
}) {
    const [products, setProducts] = useState<BarcodeProduct[]>(initialProducts)
    const [drafts, setDrafts] = useState<Record<string, string>>({})
    const [savingId, setSavingId] = useState<string | null>(null)
    const [filterMode, setFilterMode] = useState<BarcodeFilter>("all")
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("active")
    const [brandFilter, setBrandFilter] = useState<string>("all")
    const [categoryFilter, setCategoryFilter] = useState<string>("all")
    const [searchQuery, setSearchQuery] = useState("")
    const [page, setPage] = useState(1)

    // Rapid Scan Queue state
    const [rapidMode, setRapidMode] = useState(false)
    const [activeQueueVariantId, setActiveQueueVariantId] = useState<string | null>(null)
    const [soundEnabled, setSoundEnabled] = useState(true)
    const rowInputRefs = useRef<Record<string, HTMLInputElement | null>>({})

    // Top Quick Scan / Lookup state
    const [quickCode, setQuickCode] = useState("")
    const [lookingUp, setLookingUp] = useState(false)
    const [lookupBanner, setLookupBanner] = useState<{
        barcode: string
        found: boolean
        variant?: BarcodeLookupVariant
        skuMatch?: BarcodeLookupVariant
    } | null>(null)
    const [bindModalBarcode, setBindModalBarcode] = useState<string | null>(null)
    const [bindSearch, setBindSearch] = useState("")

    // Duplicate conflict confirmation state
    const [conflictModal, setConflictModal] = useState<{
        targetVariantId: string
        targetProductName: string
        targetVariantTitle: string
        barcode: string
        conflict: BarcodeConflictInfo
    } | null>(null)

    useEffect(() => {
        setProducts(initialProducts)
    }, [initialProducts])

    const allVariants = useMemo<FlattenedVariant[]>(() => {
        const list: FlattenedVariant[] = []
        for (const p of products) {
            const catIds = (p.product_categories || []).map((c) => c.category_id)
            const variants = [...(p.product_variants || [])].sort((a, b) => {
                if (a.is_default && !b.is_default) return -1
                if (!a.is_default && b.is_default) return 1
                return (a.title || "").localeCompare(b.title || "")
            })
            for (const v of variants) {
                list.push({
                    variantId: v.id,
                    productId: p.id,
                    productName: p.name,
                    productBrand: p.brand || null,
                    productStatus: p.status || null,
                    productSlug: p.slug || null,
                    productThumbnail: p.thumbnail_url || null,
                    hasVariants: Boolean(p.has_variants),
                    categoryIds: catIds,
                    variantTitle: v.title || (v.is_default ? "Standard" : "Default"),
                    sku: v.sku || null,
                    barcode: v.barcode || null,
                    stock: Number(v.stock ?? 0),
                    price: Number(v.price ?? 0),
                    hexCode: v.hex_code || null,
                    imageUrl: v.image_url || null,
                    isDefault: Boolean(v.is_default),
                })
            }
        }
        return list
    }, [products])

    const brands = useMemo(() => {
        const set = new Set<string>()
        for (const p of products) {
            if (p.brand && p.brand.trim()) set.add(p.brand.trim())
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b))
    }, [products])

    const statusScopedVariants = useMemo(() => {
        if (statusFilter === "all") return allVariants
        return allVariants.filter((v) => v.productStatus === "active")
    }, [allVariants, statusFilter])

    const stats = useMemo(() => {
        const total = statusScopedVariants.length
        const mapped = statusScopedVariants.filter((v) => Boolean(v.barcode)).length
        const missing = total - mapped
        const percent = total > 0 ? Math.round((mapped / total) * 100) : 0
        return { total, mapped, missing, percent }
    }, [statusScopedVariants])

    const filteredVariants = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return statusScopedVariants.filter((v) => {
            if (filterMode === "missing" && v.barcode) return false
            if (filterMode === "mapped" && !v.barcode) return false
            if (brandFilter !== "all" && (v.productBrand || "").trim() !== brandFilter) return false
            if (categoryFilter !== "all" && !v.categoryIds.includes(categoryFilter)) return false
            if (q) {
                const match =
                    v.productName.toLowerCase().includes(q) ||
                    (v.productBrand || "").toLowerCase().includes(q) ||
                    v.variantTitle.toLowerCase().includes(q) ||
                    (v.sku || "").toLowerCase().includes(q) ||
                    (v.barcode || "").toLowerCase().includes(q)
                if (!match) return false
            }
            return true
        })
    }, [statusScopedVariants, filterMode, brandFilter, categoryFilter, searchQuery])

    const totalPages = Math.max(1, Math.ceil(filteredVariants.length / PAGE_SIZE))
    const currentPage = Math.min(page, totalPages)
    const pagedVariants = useMemo(() => {
        const start = (currentPage - 1) * PAGE_SIZE
        return filteredVariants.slice(start, start + PAGE_SIZE)
    }, [filteredVariants, currentPage])

    useEffect(() => {
        setPage(1)
    }, [filterMode, statusFilter, brandFilter, categoryFilter, searchQuery])

    const applyVariantBarcodeLocally = useCallback(
        (variantId: string, barcode: string | null, clearedFromVariantId?: string) => {
            setProducts((prev) =>
                prev.map((p) => {
                    const hasMatch = p.product_variants?.some(
                        (v) => v.id === variantId || (clearedFromVariantId && v.id === clearedFromVariantId)
                    )
                    if (!hasMatch) return p
                    return {
                        ...p,
                        product_variants: (p.product_variants || []).map((v) => {
                            if (v.id === variantId) return { ...v, barcode }
                            if (clearedFromVariantId && v.id === clearedFromVariantId) {
                                return { ...v, barcode: null }
                            }
                            return v
                        }),
                    }
                })
            )
            setDrafts((prev) => {
                const next = { ...prev }
                delete next[variantId]
                if (clearedFromVariantId) delete next[clearedFromVariantId]
                return next
            })
        },
        []
    )

    const focusVariantRow = useCallback(
        (variantId: string) => {
            const idx = filteredVariants.findIndex((v) => v.variantId === variantId)
            if (idx >= 0) {
                const targetPage = Math.floor(idx / PAGE_SIZE) + 1
                if (targetPage !== currentPage) setPage(targetPage)
            }
            setActiveQueueVariantId(variantId)
            setTimeout(() => {
                const el = rowInputRefs.current[variantId]
                if (!el) return
                const isFinePointer =
                    typeof window !== "undefined" &&
                    typeof window.matchMedia === "function" &&
                    window.matchMedia("(pointer: fine)").matches
                if (isFinePointer) {
                    el.focus()
                    el.select()
                }
                el.scrollIntoView({ behavior: "smooth", block: "center" })
            }, 60)
        },
        [filteredVariants, currentPage]
    )

    const advanceRapidQueueAfterSave = useCallback(
        (savedVariantId: string) => {
            if (!rapidMode) return
            const unmappedAfter = filteredVariants.filter(
                (v) => v.variantId !== savedVariantId && !v.barcode
            )
            if (unmappedAfter.length === 0) {
                toast.success("All unmapped variants in this view are now complete!")
                setRapidMode(false)
                setActiveQueueVariantId(null)
                return
            }
            const currentIdx = filteredVariants.findIndex((v) => v.variantId === savedVariantId)
            const nextInOrder =
                filteredVariants.slice(currentIdx + 1).find((v) => !v.barcode && v.variantId !== savedVariantId) ||
                unmappedAfter[0]
            if (nextInOrder) {
                focusVariantRow(nextInOrder.variantId)
            }
        },
        [rapidMode, filteredVariants, focusVariantRow]
    )

    const handleSaveBarcode = useCallback(
        async (
            variant: FlattenedVariant,
            rawValue: string | null,
            forceReassign = false
        ): Promise<boolean> => {
            setSavingId(variant.variantId)
            try {
                const res = await updateVariantBarcode(variant.variantId, rawValue, { forceReassign })
                if (!res.success) {
                    if (res.conflict && rawValue) {
                        setConflictModal({
                            targetVariantId: variant.variantId,
                            targetProductName: variant.productName,
                            targetVariantTitle: variant.variantTitle,
                            barcode: rawValue.trim(),
                            conflict: res.conflict,
                        })
                        return false
                    }
                    toast.error(res.error || "Unable to update barcode")
                    return false
                }

                const savedCode = res.barcode ?? null
                applyVariantBarcodeLocally(variant.variantId, savedCode, res.clearedFromVariantId)
                playSuccessBeep(soundEnabled)

                if (savedCode) {
                    toast.success(`Saved ${savedCode} -> ${variant.productName} (${variant.variantTitle})`)
                    advanceRapidQueueAfterSave(variant.variantId)
                } else {
                    toast.success(`Cleared barcode from ${variant.productName} (${variant.variantTitle})`)
                }
                return true
            } catch (err: unknown) {
                toast.error(err instanceof Error ? err.message : "Failed to save barcode")
                return false
            } finally {
                setSavingId(null)
            }
        },
        [applyVariantBarcodeLocally, soundEnabled, advanceRapidQueueAfterSave]
    )

    const handleConfirmConflictReassign = async () => {
        if (!conflictModal) return
        const target = allVariants.find((v) => v.variantId === conflictModal.targetVariantId)
        const barcodeToMove = conflictModal.barcode
        setConflictModal(null)
        if (!target) return
        await handleSaveBarcode(target, barcodeToMove, true)
    }

    const toggleRapidMode = () => {
        if (rapidMode) {
            setRapidMode(false)
            setActiveQueueVariantId(null)
            return
        }
        const firstUnmapped = filteredVariants.find((v) => !v.barcode) || filteredVariants[0]
        if (!firstUnmapped) {
            toast.error("No variants in current filter to scan")
            return
        }
        setRapidMode(true)
        focusVariantRow(firstUnmapped.variantId)
    }

    const skipRapidQueue = () => {
        if (!activeQueueVariantId) return
        const currentIdx = filteredVariants.findIndex((v) => v.variantId === activeQueueVariantId)
        const remaining = filteredVariants.slice(currentIdx + 1).find((v) => !v.barcode)
        const wrap = filteredVariants.find((v) => !v.barcode && v.variantId !== activeQueueVariantId)
        const next = remaining || wrap
        if (next) focusVariantRow(next.variantId)
        else toast.info("No other unmapped variants in this view")
    }

    const handleQuickLookup = async (codeOverride?: string) => {
        const raw = (codeOverride ?? quickCode).trim()
        if (!raw) return
        setQuickCode(raw)
        setLookingUp(true)
        try {
            const res = await lookupAdminBarcode(raw)
            if (!res.success) {
                toast.error(res.error || "Lookup failed")
                return
            }
            playSuccessBeep(soundEnabled)
            setLookupBanner({
                barcode: res.barcode || raw,
                found: res.found,
                variant: res.variant,
                skuMatch: res.skuMatch,
            })
            if (!res.found) {
                setBindSearch("")
                setBindModalBarcode(res.barcode || raw)
            }
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Lookup failed")
        } finally {
            setLookingUp(false)
        }
    }

    const bindCandidates = useMemo(() => {
        const q = bindSearch.trim().toLowerCase()
        const base = q
            ? allVariants.filter(
                  (v) =>
                      v.productName.toLowerCase().includes(q) ||
                      (v.productBrand || "").toLowerCase().includes(q) ||
                      v.variantTitle.toLowerCase().includes(q) ||
                      (v.sku || "").toLowerCase().includes(q)
              )
            : allVariants.filter((v) => !v.barcode)
        return base.slice(0, 40)
    }, [allVariants, bindSearch])

    const activeQueueVariant = useMemo(
        () => filteredVariants.find((v) => v.variantId === activeQueueVariantId) || null,
        [filteredVariants, activeQueueVariantId]
    )

    return (
        <div className="space-y-6">
            {/* Progress KPI Bar */}
            <div className="rounded-2xl border bg-white p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-6 flex-wrap">
                        <div>
                            <div className="text-xs font-semibold text-slate-500">Mapped Variants</div>
                            <div className="text-2xl font-black tracking-tight text-slate-900 tabular-nums">
                                {stats.mapped.toLocaleString()}
                                <span className="text-sm font-semibold text-slate-400 ml-1">
                                    / {stats.total.toLocaleString()}
                                </span>
                            </div>
                        </div>
                        <div className="h-8 w-px bg-slate-200 hidden sm:block" />
                        <div>
                            <div className="text-xs font-semibold text-slate-500">Missing Barcodes</div>
                            <div className="text-2xl font-black tracking-tight text-amber-600 tabular-nums">
                                {stats.missing.toLocaleString()}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setSoundEnabled((s) => !s)}
                            className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"
                            title={soundEnabled ? "Mute scan beep" : "Enable scan beep"}
                        >
                            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
                            <span className="hidden sm:inline">{soundEnabled ? "Beep On" : "Muted"}</span>
                        </button>
                        <button
                            type="button"
                            onClick={toggleRapidMode}
                            className={`h-9 px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                                rapidMode
                                    ? "bg-slate-900 text-white hover:bg-slate-800"
                                    : "bg-pink-600 text-white hover:bg-pink-700"
                            }`}
                        >
                            <Zap className="w-4 h-4" />
                            {rapidMode ? "Exit Rapid Scan" : "Rapid Scan Queue"}
                        </button>
                    </div>
                </div>

                <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                            style={{ width: `${stats.percent}%` }}
                        />
                    </div>
                    <div className="flex justify-between text-[11px] font-medium text-slate-500 tabular-nums">
                        <span>{stats.percent}% catalog barcode coverage ({statusFilter === "active" ? "active products" : "all products"})</span>
                        <span>Supports USB handheld trigger &amp; phone/webcam scanner</span>
                    </div>
                </div>
            </div>

            {/* Quick Scan Lookup / Bind Card */}
            <div className="rounded-2xl border bg-white p-4 shadow-sm space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex items-center justify-between gap-2 shrink-0">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                            <ScanBarcode className="w-4 h-4 text-pink-600" />
                            Quick Check / Bind Box
                        </div>
                        <div className="sm:hidden">
                            <BarcodeScanner
                                facingMode="environment"
                                theme="boutique"
                                modalTitle="Scan Retail Box Barcode"
                                triggerTitle="Scan box with phone camera"
                                triggerLabel="Scan Box"
                                triggerClassName="h-9 px-3.5 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                                onDetect={(code) => handleQuickLookup(code)}
                            />
                        </div>
                    </div>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault()
                            handleQuickLookup()
                        }}
                        className="flex flex-1 items-center gap-2"
                    >
                        <div className="relative flex-1">
                            <Input
                                value={quickCode}
                                onChange={(e) => setQuickCode(e.target.value)}
                                placeholder="Scan or type barcode..."
                                className="h-10 sm:h-9 text-sm font-mono bg-slate-50 border-slate-200 rounded-lg pr-8"
                            />
                            {quickCode && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setQuickCode("")
                                        setLookupBanner(null)
                                    }}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                    aria-label="Clear quick scan"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            )}
                        </div>
                        <button
                            type="submit"
                            disabled={lookingUp || !quickCode.trim()}
                            className="h-10 sm:h-9 px-3.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1.5 shrink-0"
                        >
                            {lookingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                            Check
                        </button>
                        <div className="hidden sm:block">
                            <BarcodeScanner
                                facingMode="environment"
                                theme="boutique"
                                modalTitle="Scan Retail Box Barcode"
                                triggerTitle="Scan box with camera"
                                triggerLabel="Camera"
                                triggerClassName="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 shrink-0"
                                onDetect={(code) => handleQuickLookup(code)}
                            />
                        </div>
                    </form>
                </div>

                {lookupBanner && (
                    <div
                        className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm ${
                            lookupBanner.found
                                ? "bg-emerald-50/70 border-emerald-200"
                                : "bg-amber-50/70 border-amber-200"
                        }`}
                    >
                        {lookupBanner.found && lookupBanner.variant ? (
                            <>
                                <div className="flex items-center gap-3 min-w-0">
                                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                                    <div className="min-w-0">
                                        <div className="font-semibold text-slate-900 truncate">
                                            {lookupBanner.variant.productName}{" "}
                                            <span className="text-slate-500 font-normal">
                                                — {lookupBanner.variant.title || "Standard"}
                                            </span>
                                        </div>
                                        <div className="text-xs text-slate-600 font-mono">
                                            Barcode: {lookupBanner.barcode} · Stock:{" "}
                                            {lookupBanner.variant.stock ?? 0} · ₹{lookupBanner.variant.price ?? 0}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            navigator.clipboard?.writeText(lookupBanner.barcode)
                                            toast.success("Barcode copied")
                                        }}
                                        className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                                    >
                                        <Copy className="w-3.5 h-3.5" />
                                        Copy
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFilterMode("all")
                                            setSearchQuery(lookupBanner.barcode)
                                        }}
                                        className="h-8 px-3 rounded-lg bg-white border border-emerald-300 text-xs font-semibold text-emerald-800 hover:bg-emerald-100/60"
                                    >
                                        Filter Row
                                    </button>
                                    <Link
                                        href={`/admin/products/edit/${lookupBanner.variant.product_id}`}
                                        className="h-8 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                                    >
                                        Product <ExternalLink className="w-3 h-3" />
                                    </Link>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="flex items-center gap-3 min-w-0">
                                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                                    <div className="min-w-0">
                                        <div className="font-semibold text-slate-900">
                                            Unmapped barcode <span className="font-mono">{lookupBanner.barcode}</span>
                                        </div>
                                        <div className="text-xs text-slate-600">
                                            {lookupBanner.skuMatch
                                                ? `Note: Internal SKU "${lookupBanner.skuMatch.sku}" belongs to ${lookupBanner.skuMatch.productName} (${lookupBanner.skuMatch.title || "Standard"}).`
                                                : "Not yet linked to any product or shade."}
                                        </div>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setBindSearch(lookupBanner.skuMatch?.productName || "")
                                        setBindModalBarcode(lookupBanner.barcode)
                                    }}
                                    className="h-8 px-3.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 shrink-0"
                                >
                                    Pick Shade to Link
                                </button>
                            </>
                        )}
                    </div>
                )}
            </div>

            {/* Active Rapid Scan Banner */}
            {rapidMode && activeQueueVariant && (
                <div className="sticky top-3 z-20 rounded-2xl border-2 border-pink-500 bg-slate-900 text-white p-4 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-pink-600 flex items-center justify-center shrink-0">
                            <Zap className="w-5 h-5 text-white" />
                        </div>
                        <div className="min-w-0">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-pink-300">
                                Rapid Scan Active — Scan box or press Enter to save &amp; advance
                            </div>
                            <div className="text-sm font-bold flex items-start gap-2">
                                {activeQueueVariant.hexCode && (
                                    <span
                                        className="w-3 h-3 rounded-full border border-white/40 inline-block shrink-0 mt-1"
                                        style={{ backgroundColor: activeQueueVariant.hexCode }}
                                    />
                                )}
                                <span className="break-words">
                                    {activeQueueVariant.productName} — {activeQueueVariant.variantTitle}
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <BarcodeScanner
                            facingMode="environment"
                            theme="boutique"
                            continuous={true}
                            continuousTarget={{
                                title: activeQueueVariant.productName,
                                subtitle: `${activeQueueVariant.variantTitle} · Stock ${activeQueueVariant.stock}`,
                                onSkip: skipRapidQueue,
                            }}
                            modalTitle="Continuous Barcode Scan"
                            triggerTitle="Scan continuously with phone camera"
                            triggerLabel="Continuous Camera"
                            triggerClassName="h-10 sm:h-9 px-3.5 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                            onDetect={(code) => handleSaveBarcode(activeQueueVariant, code)}
                        />
                        <button
                            type="button"
                            onClick={skipRapidQueue}
                            className="h-10 sm:h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                            <SkipForward className="w-3.5 h-3.5" />
                            Skip
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setRapidMode(false)
                                setActiveQueueVariantId(null)
                            }}
                            className="h-10 sm:h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold"
                        >
                            Stop
                        </button>
                    </div>
                </div>
            )}

            {/* Filter Toolbar */}
            <div className="rounded-2xl border bg-white p-4 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
                        {(
                            [
                                { id: "all", label: `All (${stats.total})` },
                                { id: "missing", label: `Missing (${stats.missing})` },
                                { id: "mapped", label: `Mapped (${stats.mapped})` },
                            ] as { id: BarcodeFilter; label: string }[]
                        ).map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setFilterMode(tab.id)}
                                className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors tabular-nums ${
                                    filterMode === tab.id
                                        ? "bg-white text-slate-900 shadow-xs"
                                        : "text-slate-600 hover:text-slate-900"
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    <div className="text-xs font-medium text-slate-500 tabular-nums">
                        Showing {filteredVariants.length.toLocaleString()} variants
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <Input
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search product, shade, barcode..."
                            className="pl-9 h-9 text-sm border-slate-200 bg-slate-50 rounded-lg"
                        />
                    </div>

                    <select
                        value={brandFilter}
                        onChange={(e) => setBrandFilter(e.target.value)}
                        aria-label="Filter by brand"
                        className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700"
                    >
                        <option value="all">All Brands ({brands.length})</option>
                        {brands.map((b) => (
                            <option key={b} value={b}>
                                {b}
                            </option>
                        ))}
                    </select>

                    <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        aria-label="Filter by category"
                        className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700"
                    >
                        <option value="all">All Categories</option>
                        {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
                    </select>

                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                        aria-label="Filter by product status"
                        className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700"
                    >
                        <option value="active">Active Products Only</option>
                        <option value="all">All Product Statuses</option>
                    </select>
                </div>
            </div>

            {/* Variants List (Phone Cards + Desktop Table without SKU) */}
            <div className="rounded-2xl border bg-white overflow-hidden shadow-sm">
                {/* Mobile / Phone Touch Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                    {pagedVariants.map((variant) => {
                        const draftValue =
                            drafts[variant.variantId] !== undefined
                                ? drafts[variant.variantId]
                                : variant.barcode || ""
                        const isDirty = draftValue.trim() !== (variant.barcode || "").trim()
                        const isSaving = savingId === variant.variantId
                        const isQueueTarget = rapidMode && activeQueueVariantId === variant.variantId
                        const formatLabel = classifyBarcodeFormat(variant.barcode)

                        return (
                            <div
                                key={variant.variantId}
                                className={`p-4 space-y-3 transition-colors ${
                                    isQueueTarget ? "bg-pink-50/70" : ""
                                }`}
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-center gap-3 min-w-0">
                                        {(variant.imageUrl || variant.productThumbnail) ? (
                                            <img
                                                src={variant.imageUrl || variant.productThumbnail || ""}
                                                alt={variant.productName}
                                                className="w-11 h-11 rounded-xl object-cover border border-slate-200 bg-slate-50 shrink-0"
                                                loading="lazy"
                                            />
                                        ) : (
                                            <div className="w-11 h-11 rounded-xl border border-slate-200 bg-slate-100 shrink-0" />
                                        )}
                                        <div className="min-w-0">
                                            <Link
                                                href={`/admin/products/edit/${variant.productId}`}
                                                className="text-sm font-bold text-slate-900 hover:text-pink-600 block break-words leading-snug"
                                            >
                                                {variant.productName}
                                            </Link>
                                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 mt-0.5">
                                                {variant.hexCode && (
                                                    <span
                                                        className="w-3 h-3 rounded-full border border-slate-300 shrink-0"
                                                        style={{ backgroundColor: variant.hexCode }}
                                                    />
                                                )}
                                                <span className="font-medium break-words">{variant.variantTitle}</span>
                                                <span className="text-slate-400">·</span>
                                                <span className="text-slate-500 shrink-0">Stock {variant.stock}</span>
                                            </div>
                                        </div>
                                    </div>
                                    {formatLabel && !isDirty && (
                                        <span className="shrink-0 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                            {formatLabel}
                                        </span>
                                    )}
                                </div>

                                <div className="flex items-center gap-2">
                                    <Input
                                        value={draftValue}
                                        onChange={(e) =>
                                            setDrafts((prev) => ({
                                                ...prev,
                                                [variant.variantId]: e.target.value,
                                            }))
                                        }
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault()
                                                handleSaveBarcode(variant, draftValue)
                                            }
                                        }}
                                        placeholder="Tap Scan or enter..."
                                        aria-label={`Mobile barcode for ${variant.productName} ${variant.variantTitle}`}
                                        className={`flex-1 h-11 text-sm font-mono rounded-xl ${
                                            isQueueTarget
                                                ? "border-pink-500 ring-2 ring-pink-500/20 bg-white"
                                                : variant.barcode
                                                ? "border-emerald-200 bg-emerald-50/40"
                                                : "border-slate-200 bg-slate-50"
                                        }`}
                                    />
                                    <BarcodeScanner
                                        facingMode="environment"
                                        theme="boutique"
                                        modalTitle={`Scan: ${variant.productName} (${variant.variantTitle})`}
                                        triggerTitle={`Mobile scan for ${variant.productName} ${variant.variantTitle}`}
                                        triggerLabel="Scan"
                                        disabled={isSaving}
                                        triggerClassName="h-11 px-4 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-40"
                                        onDetect={(code) => handleSaveBarcode(variant, code)}
                                    />
                                    {isDirty && (
                                        <button
                                            type="button"
                                            onClick={() => handleSaveBarcode(variant, draftValue)}
                                            disabled={isSaving}
                                            title="Save barcode"
                                            aria-label={`Mobile save barcode for ${variant.productName} ${variant.variantTitle}`}
                                            className="h-11 w-11 rounded-xl bg-slate-900 text-white hover:bg-slate-800 inline-flex items-center justify-center shrink-0 disabled:opacity-40"
                                        >
                                            {isSaving ? (
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                            ) : (
                                                <Save className="w-4 h-4" />
                                            )}
                                        </button>
                                    )}
                                    {variant.barcode && !isDirty && (
                                        <button
                                            type="button"
                                            onClick={() => handleSaveBarcode(variant, null)}
                                            disabled={isSaving}
                                            title="Clear barcode"
                                            aria-label={`Mobile clear barcode for ${variant.productName} ${variant.variantTitle}`}
                                            className="h-11 w-11 rounded-xl border border-slate-200 bg-white text-slate-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 inline-flex items-center justify-center shrink-0 disabled:opacity-30"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    )}
                                </div>
                            </div>
                        )
                    })}

                    {pagedVariants.length === 0 && (
                        <div className="h-28 flex items-center justify-center text-xs text-slate-500">
                            No products or shades match your current filters.
                        </div>
                    )}
                </div>

                {/* Desktop Table (No SKU Column) */}
                <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/70">
                                <th className="py-3.5 px-4 text-left text-xs font-semibold text-slate-500">Product</th>
                                <th className="py-3.5 px-4 text-left text-xs font-semibold text-slate-500">Shade / Variant</th>
                                <th className="py-3.5 px-4 text-left text-xs font-semibold text-slate-500">Barcode</th>
                                <th className="py-3.5 px-4 text-right text-xs font-semibold text-slate-500">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {pagedVariants.map((variant) => {
                                const draftValue =
                                    drafts[variant.variantId] !== undefined
                                        ? drafts[variant.variantId]
                                        : variant.barcode || ""
                                const isDirty = draftValue.trim() !== (variant.barcode || "").trim()
                                const isSaving = savingId === variant.variantId
                                const isQueueTarget = rapidMode && activeQueueVariantId === variant.variantId
                                const formatLabel = classifyBarcodeFormat(variant.barcode)

                                return (
                                    <tr
                                        key={variant.variantId}
                                        className={`transition-colors ${
                                            isQueueTarget ? "bg-pink-50/70" : "hover:bg-slate-50/60"
                                        }`}
                                    >
                                        <td className="py-3.5 px-4 align-middle">
                                            <div className="flex items-start gap-3 min-w-[200px]">
                                                {(variant.imageUrl || variant.productThumbnail) ? (
                                                    <img
                                                        src={variant.imageUrl || variant.productThumbnail || ""}
                                                        alt={variant.productName}
                                                        className="w-9 h-9 rounded-lg object-cover border border-slate-200 bg-slate-50 shrink-0"
                                                        loading="lazy"
                                                    />
                                                ) : (
                                                    <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-100 shrink-0" />
                                                )}
                                                <div className="min-w-0">
                                                    <Link
                                                        href={`/admin/products/edit/${variant.productId}`}
                                                        className="font-semibold text-slate-900 hover:text-pink-600 transition-colors block break-words leading-snug"
                                                    >
                                                        {variant.productName}
                                                    </Link>
                                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                                        {variant.productBrand || "No brand"} · Stock {variant.stock}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>

                                        <td className="py-3.5 px-4 align-middle">
                                            <div className="flex items-center gap-2 min-w-[120px]">
                                                {variant.hexCode && (
                                                    <span
                                                        className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                                                        style={{ backgroundColor: variant.hexCode }}
                                                    />
                                                )}
                                                <span className="text-xs font-medium text-slate-700">
                                                    {variant.variantTitle}
                                                </span>
                                            </div>
                                        </td>

                                        <td className="py-3.5 px-4 align-middle">
                                            <div className="flex items-center gap-2">
                                                <Input
                                                    ref={(el) => {
                                                        rowInputRefs.current[variant.variantId] = el
                                                    }}
                                                    value={draftValue}
                                                    onChange={(e) =>
                                                        setDrafts((prev) => ({
                                                            ...prev,
                                                            [variant.variantId]: e.target.value,
                                                        }))
                                                    }
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Enter") {
                                                            e.preventDefault()
                                                            handleSaveBarcode(variant, draftValue)
                                                        }
                                                    }}
                                                    placeholder="Scan or enter barcode..."
                                                    aria-label={`Barcode for ${variant.productName} ${variant.variantTitle}`}
                                                    className={`w-52 h-9 text-xs font-mono rounded-lg ${
                                                        isQueueTarget
                                                            ? "border-pink-500 ring-2 ring-pink-500/20 bg-white"
                                                            : variant.barcode
                                                            ? "border-emerald-200 bg-emerald-50/40"
                                                            : "border-slate-200 bg-slate-50"
                                                    }`}
                                                />
                                                {formatLabel && !isDirty && (
                                                    <span className="hidden xl:inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                                        {formatLabel}
                                                    </span>
                                                )}
                                            </div>
                                        </td>

                                        <td className="py-3.5 px-4 align-middle text-right">
                                            <div className="inline-flex items-center justify-end gap-1.5">
                                                <BarcodeScanner
                                                    facingMode="environment"
                                                    theme="boutique"
                                                    modalTitle={`Scan: ${variant.productName} (${variant.variantTitle})`}
                                                    triggerTitle={`Camera scan for ${variant.productName} ${variant.variantTitle}`}
                                                    disabled={isSaving}
                                                    triggerClassName="rounded-lg h-9 w-9 border border-slate-200 bg-white text-slate-600 hover:bg-slate-900 hover:text-white hover:border-slate-900 inline-flex items-center justify-center transition-colors disabled:opacity-40"
                                                    onDetect={(code) => handleSaveBarcode(variant, code)}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => handleSaveBarcode(variant, draftValue)}
                                                    disabled={isSaving || !isDirty}
                                                    title="Save barcode"
                                                    aria-label={`Save barcode for ${variant.productName} ${variant.variantTitle}`}
                                                    className="rounded-lg h-9 w-9 border border-slate-200 bg-white text-slate-600 hover:bg-slate-900 hover:text-white hover:border-slate-900 inline-flex items-center justify-center transition-colors disabled:opacity-30 disabled:pointer-events-none"
                                                >
                                                    {isSaving ? (
                                                        <Loader2 className="w-4 h-4 animate-spin" />
                                                    ) : (
                                                        <Save className="w-4 h-4" />
                                                    )}
                                                </button>
                                                {variant.barcode && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleSaveBarcode(variant, null)}
                                                        disabled={isSaving}
                                                        title="Clear barcode"
                                                        aria-label={`Clear barcode for ${variant.productName} ${variant.variantTitle}`}
                                                        className="rounded-lg h-9 w-9 border border-slate-200 bg-white text-slate-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 inline-flex items-center justify-center transition-colors disabled:opacity-30"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                )
                            })}

                            {pagedVariants.length === 0 && (
                                <tr>
                                    <td colSpan={4} className="h-28 text-center text-xs text-slate-500">
                                        No products or shades match your current filters.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="border-t border-slate-100 px-4 py-3 flex items-center justify-between bg-slate-50/50 text-xs text-slate-600">
                        <span className="tabular-nums">
                            Page {currentPage} of {totalPages}
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                disabled={currentPage <= 1}
                                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1 font-medium"
                            >
                                <ChevronLeft className="w-4 h-4" />
                                Prev
                            </button>
                            <button
                                type="button"
                                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                disabled={currentPage >= totalPages}
                                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1 font-medium"
                            >
                                Next
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Bind Unmapped Scanned Barcode Modal */}
            <Dialog open={Boolean(bindModalBarcode)} onOpenChange={(open) => !open && setBindModalBarcode(null)}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Link Scanned Barcode</DialogTitle>
                        <DialogDescription>
                            Choose which product and shade should be assigned barcode{" "}
                            <span className="font-mono font-semibold text-slate-900">{bindModalBarcode}</span>.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                            <Input
                                value={bindSearch}
                                onChange={(e) => setBindSearch(e.target.value)}
                                placeholder="Search product name, brand, shade, or SKU..."
                                className="pl-9 h-9 text-sm"
                                autoFocus
                            />
                        </div>

                        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                            {bindCandidates.map((candidate) => (
                                <div
                                    key={candidate.variantId}
                                    className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50"
                                >
                                    <div className="min-w-0">
                                        <div className="text-sm font-semibold text-slate-900 break-words">
                                            {candidate.productName}
                                        </div>
                                        <div className="text-xs text-slate-500 flex items-center gap-2">
                                            {candidate.hexCode && (
                                                <span
                                                    className="w-2.5 h-2.5 rounded-full border border-slate-300 inline-block"
                                                    style={{ backgroundColor: candidate.hexCode }}
                                                />
                                            )}
                                            <span>{candidate.variantTitle}</span>
                                            {candidate.barcode && (
                                                <span className="font-mono text-amber-600">
                                                    (Current: {candidate.barcode})
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={savingId === candidate.variantId}
                                        onClick={async () => {
                                            if (!bindModalBarcode) return
                                            const ok = await handleSaveBarcode(candidate, bindModalBarcode)
                                            if (ok) {
                                                setBindModalBarcode(null)
                                                setLookupBanner(null)
                                                setQuickCode("")
                                            }
                                        }}
                                        className="h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 shrink-0 disabled:opacity-40"
                                    >
                                        {savingId === candidate.variantId ? "Linking..." : "Link"}
                                    </button>
                                </div>
                            ))}
                            {bindCandidates.length === 0 && (
                                <div className="p-6 text-center text-xs text-slate-500">
                                    No matching shades found.
                                </div>
                            )}
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Duplicate Barcode Conflict Dialog */}
            <Dialog open={Boolean(conflictModal)} onOpenChange={(open) => !open && setConflictModal(null)}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="w-5 h-5 text-amber-500" />
                            Barcode Already Assigned
                        </DialogTitle>
                        <DialogDescription>
                            Barcode <span className="font-mono font-semibold text-slate-900">{conflictModal?.barcode}</span>{" "}
                            is currently linked to{" "}
                            <span className="font-semibold text-slate-900">
                                {conflictModal?.conflict.productName} ({conflictModal?.conflict.variantTitle})
                            </span>
                            .
                        </DialogDescription>
                    </DialogHeader>

                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
                        <div>
                            <span className="font-semibold text-slate-800">Moving to:</span>{" "}
                            {conflictModal?.targetProductName} ({conflictModal?.targetVariantTitle})
                        </div>
                        <div>
                            Moving will unlink this barcode from the previous variant so POS and stock scans stay unique.
                        </div>
                    </div>

                    <DialogFooter className="gap-2 sm:gap-2">
                        <button
                            type="button"
                            onClick={() => setConflictModal(null)}
                            className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                            Keep Existing
                        </button>
                        <button
                            type="button"
                            onClick={handleConfirmConflictReassign}
                            className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                        >
                            Move Barcode Here
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
