"use client"

import { useState, useRef, useEffect, useCallback } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
    Loader2,
    Send,
    Check,
    Plus,
    ChevronRight,
    RotateCcw,
    Layers,
    Truck,
    PackageCheck,
    X,
    MessageSquareText,
    HelpCircle,
} from "lucide-react"
import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetDescription,
    SheetTitle,
} from "@/components/ui/sheet"
import { useCart } from "@/components/store/use-cart"
import { hapticLight } from "@/lib/haptics"
import type {
    AdvisorBagInfo,
    AdvisorCandidate,
    AdvisorDeliveryInfo,
    AdvisorOrderCard,
} from "@/lib/beauty-advisor"

interface ChatMessage {
    id: string
    role: "user" | "assistant"
    text: string
    products?: AdvisorCandidate[]
    followUps?: string[]
    orderCard?: AdvisorOrderCard | null
    deliveryInfo?: AdvisorDeliveryInfo | null
    bagInfo?: AdvisorBagInfo | null
    contextLabel?: string | null
}

const CAPABILITY_TILES = [
    {
        id: "advice",
        title: "Skincare & Beauty Q&A",
        subtitle: "Layering, ingredients & how-to tips",
        prompt: "Can I layer niacinamide and vitamin C?",
        icon: HelpCircle,
    },
    {
        id: "routine",
        title: "Build a Routine",
        subtitle: "AM/PM steps by skin type & budget",
        prompt: "Oily skin routine under ₹1,500",
        icon: Layers,
    },
    {
        id: "delivery",
        title: "Delivery & Pickup",
        subtitle: "Check PIN fee & same-day cutoff",
        prompt: "Check delivery & pickup for 795008",
        icon: Truck,
    },
    {
        id: "order",
        title: "Orders & Bag Offers",
        subtitle: "Live order status & coupon help",
        prompt: "Where is my latest order?",
        icon: PackageCheck,
    },
] as const

const HIDDEN_PATH_PREFIXES = [
    "/checkout",
    "/cart",
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
    "/admin",
    "/pos",
]

const OPEN_ADVISOR_EVENT = "tms:open-beauty-advisor"

export function isAiChatEnabled(): boolean {
    return process.env.NEXT_PUBLIC_AI_CHAT_ENABLED === "true"
}

export function openBeautyAdvisor(prompt?: string, productId?: string, productName?: string) {
    if (typeof window === "undefined" || !isAiChatEnabled()) return
    window.dispatchEvent(new CustomEvent(OPEN_ADVISOR_EVENT, { detail: { prompt, productId, productName } }))
}

export function BeautyAdvisorTrigger({
    prompt,
    productId,
    productName,
    label = "AI Chat",
    className = "",
}: {
    prompt?: string
    productId?: string
    productName?: string
    label?: string
    className?: string
}) {
    const pathname = usePathname() || "/"
    if (!isAiChatEnabled() || HIDDEN_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
        return null
    }

    return (
        <button
            type="button"
            onClick={() => openBeautyAdvisor(prompt, productId, productName)}
            aria-label="Open AI Chat"
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-slate-950 px-3 text-[11px] font-semibold text-white hover:bg-[#fc2779] active:scale-[0.98] transition-colors shrink-0 ${className}`}
        >
            <MessageSquareText className="w-3.5 h-3.5" strokeWidth={2} />
            <span>{label}</span>
        </button>
    )
}

export function BeautyAdvisorWidget() {
    const pathname = usePathname() || "/"
    const [open, setOpen] = useState(false)
    const [input, setInput] = useState("")
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState("")
    const [messages, setMessages] = useState<ChatMessage[]>([])
    const [addedIds, setAddedIds] = useState<Record<string, true>>({})
    const [focusedProduct, setFocusedProduct] = useState<{ id: string; name: string } | null>(null)
    const [selectedShades, setSelectedShades] = useState<Record<string, string>>({})

    const items = useCart((s) => s.items)
    const addItem = useCart((s) => s.addItem)
    const getSubtotal = useCart((s) => s.getSubtotal)
    const scrollEndRef = useRef<HTMLDivElement | null>(null)
    const messagesRef = useRef<ChatMessage[]>(messages)
    const loadingRef = useRef<boolean>(loading)
    const focusedProductIdRef = useRef<string | null>(null)
    messagesRef.current = messages
    loadingRef.current = loading

    useEffect(() => {
        if (!pathname.startsWith("/products/")) {
            focusedProductIdRef.current = null
            setFocusedProduct(null)
        }
    }, [pathname])

    useEffect(() => {
        if (!open) return
        scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
    }, [messages, open, loading])

    const sendQuestion = useCallback(
        async (rawPrompt?: string, explicitProductId?: string, explicitProductName?: string) => {
            const text = (rawPrompt ?? input).trim()
            if (!text || loadingRef.current) return

            hapticLight()
            setError("")
            if (!rawPrompt) setInput("")

            if (explicitProductId) {
                focusedProductIdRef.current = explicitProductId
                if (explicitProductName) {
                    setFocusedProduct({ id: explicitProductId, name: explicitProductName })
                }
            }
            const activeProductId = explicitProductId ?? focusedProductIdRef.current

            const userMsg: ChatMessage = {
                id: `u-${Date.now()}`,
                role: "user",
                text,
            }
            const historySnapshot = messagesRef.current.slice(-6).map((m) => ({
                role: m.role,
                text: m.text,
            }))
            const lastWithProducts = [...messagesRef.current]
                .reverse()
                .find((m) => m.role === "assistant" && m.products && m.products.length > 0)
            const recentProducts = (lastWithProducts?.products || []).slice(0, 4).map((p) => ({
                id: p.id,
                name: p.name,
                brand: p.brand,
                price: p.price,
                variantTitle: p.variantTitle,
            }))

            setMessages((prev) => [...prev, userMsg])
            setLoading(true)

            try {
                const cartState = useCart.getState()
                const response = await fetch("/api/beauty-advisor", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        message: text,
                        history: historySnapshot,
                        cartProductIds: (cartState.items || items).map((i) => i.productId),
                        cartSubtotal:
                            typeof cartState.getSubtotal === "function"
                                ? cartState.getSubtotal()
                                : getSubtotal(),
                        ...(activeProductId ? { productId: activeProductId } : {}),
                        ...(recentProducts.length > 0 ? { recentProducts } : {}),
                    }),
                })

                const data = (await response.json()) as {
                    ok?: boolean
                    error?: string
                    reply?: string
                    products?: AdvisorCandidate[]
                    followUps?: string[]
                    orderCard?: AdvisorOrderCard | null
                    deliveryInfo?: AdvisorDeliveryInfo | null
                    bagInfo?: AdvisorBagInfo | null
                    contextLabel?: string | null
                    focusedProduct?: { id: string; name: string } | null
                }

                if (!response.ok || !data?.reply) {
                    setError(data?.error || "Could not reach AI Chat right now. Please try again.")
                    return
                }

                if (data.focusedProduct?.id && data.focusedProduct?.name) {
                    focusedProductIdRef.current = data.focusedProduct.id
                    setFocusedProduct(data.focusedProduct)
                }

                setMessages((prev) => [
                    ...prev,
                    {
                        id: `a-${Date.now()}`,
                        role: "assistant",
                        text: data.reply!,
                        products: Array.isArray(data.products) ? data.products : [],
                        followUps: Array.isArray(data.followUps) ? data.followUps : [],
                        orderCard: data.orderCard ?? null,
                        deliveryInfo: data.deliveryInfo ?? null,
                        bagInfo: data.bagInfo ?? null,
                        contextLabel: data.contextLabel ?? null,
                    },
                ])
            } catch {
                setError("Connection issue while reaching AI Chat. Please retry.")
            } finally {
                setLoading(false)
            }
        },
        [getSubtotal, input, items]
    )

    useEffect(() => {
        const handler = (event: Event) => {
            const custom = event as CustomEvent<{ prompt?: string; productId?: string; productName?: string }>
            setOpen(true)
            const incomingProductId = custom.detail?.productId?.trim()
            const incomingProductName = custom.detail?.productName?.trim()
            if (incomingProductId) {
                focusedProductIdRef.current = incomingProductId
                if (incomingProductName) {
                    setFocusedProduct({ id: incomingProductId, name: incomingProductName })
                }
            }
            const prefill = custom.detail?.prompt?.trim()
            if (prefill) {
                void sendQuestion(prefill, incomingProductId || undefined, incomingProductName || undefined)
            }
        }
        window.addEventListener(OPEN_ADVISOR_EVENT, handler)
        return () => window.removeEventListener(OPEN_ADVISOR_EVENT, handler)
    }, [sendQuestion])

    if (!isAiChatEnabled() || HIDDEN_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
        return null
    }

    const addCandidate = (product: AdvisorCandidate) => {
        addItem({
            id: product.variantId,
            productId: product.id,
            variantId: product.variantId,
            name: product.name,
            price: product.price,
            regularPrice: product.price,
            mrp: product.mrp,
            originalPrice: product.mrp,
            image: product.image || "",
            quantity: 1,
            variantTitle: product.variantTitle || "Default",
            categoryId: product.categoryId || "",
            categoryIds: product.categoryIds,
            brand: product.brand || "",
            stock: product.stock,
        })
        setAddedIds((prev) => ({ ...prev, [product.variantId]: true }))
    }

    const handleAddToBag = (product: AdvisorCandidate) => {
        hapticLight()
        addCandidate(product)
    }

    const handleAddRoutine = (products: AdvisorCandidate[]) => {
        hapticLight()
        for (const product of products) {
            addCandidate(product)
        }
    }

    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetContent
                side="right"
                className="w-full sm:max-w-[440px] sm:my-4 sm:mr-4 sm:h-[calc(100dvh-2rem)] sm:rounded-2xl sm:border sm:border-neutral-200 sm:shadow-2xl p-0 flex flex-col bg-[#FAFAFA] z-[520] overflow-hidden [&>button]:hidden"
            >
                {/* Clean Editorial Header */}
                <div className="bg-white border-b border-neutral-200 px-5 py-4 shrink-0">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-white">
                                <MessageSquareText className="w-4 h-4" strokeWidth={1.75} />
                            </span>
                            <div className="min-w-0">
                                <SheetTitle className="text-sm font-bold tracking-tight text-slate-950 flex items-center gap-2 leading-none">
                                    <span>AI Chat</span>
                                    <span className="rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-semibold text-[#fc2779]">
                                        Beauty Assistant
                                    </span>
                                </SheetTitle>
                                <SheetDescription className="text-xs text-neutral-500 truncate mt-1">
                                    Skincare Q&amp;A, products, delivery &amp; orders
                                </SheetDescription>
                            </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                            {messages.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setMessages([])
                                        setError("")
                                        focusedProductIdRef.current = null
                                        setFocusedProduct(null)
                                    }}
                                    className="inline-flex h-8 items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-slate-300 transition-colors"
                                >
                                    <RotateCcw className="w-3 h-3" />
                                    New
                                </button>
                            )}
                            <SheetClose
                                aria-label="Close AI Chat"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-neutral-100 hover:text-slate-950 transition-colors"
                            >
                                <X className="w-4 h-4" />
                            </SheetClose>
                        </div>
                    </div>
                </div>

                {/* Conversation Surface */}
                <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                    {messages.length === 0 ? (
                        <div className="space-y-4">
                            <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-1.5">
                                <p className="text-sm font-bold text-slate-950 leading-snug">
                                    How can I help today?
                                </p>
                                <p className="text-xs text-neutral-600 leading-relaxed">
                                    Ask any beauty or ingredient question, get routine picks in budget, check PIN delivery, or track your order.
                                </p>
                            </div>

                            <div className="space-y-2">
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 px-0.5">
                                    Try asking
                                </p>
                                <div className="grid grid-cols-2 gap-2.5">
                                    {CAPABILITY_TILES.map((tile) => {
                                        const Icon = tile.icon
                                        return (
                                            <button
                                                key={tile.id}
                                                type="button"
                                                onClick={() => { void sendQuestion(tile.prompt) }}
                                                className="text-left rounded-xl border border-neutral-200 bg-white p-3 hover:border-[#fc2779] transition-colors group"
                                            >
                                                <Icon className="w-4 h-4 text-slate-700 group-hover:text-[#fc2779] transition-colors mb-2" strokeWidth={1.75} />
                                                <p className="text-xs font-bold text-slate-950 leading-tight">{tile.title}</p>
                                                <p className="text-[11px] text-neutral-500 mt-0.5 leading-snug">{tile.subtitle}</p>
                                            </button>
                                        )
                                    })}
                                </div>
                            </div>
                        </div>
                    ) : (
                        messages.map((msg, idx) => {
                            const resolvedProducts = (msg.products || []).map((product) => {
                                const cardKey = `${msg.id}-${product.id}`
                                const selectedVariantId = selectedShades[cardKey] || product.variantId
                                const activeVariant = product.variants?.find((v) => v.id === selectedVariantId)
                                return activeVariant
                                    ? {
                                          ...product,
                                          variantId: activeVariant.id,
                                          variantTitle: activeVariant.title,
                                          price: activeVariant.price,
                                          mrp: activeVariant.mrp,
                                          stock: activeVariant.stock,
                                          image: activeVariant.image || product.image,
                                          url: `/products/${product.id}?variant=${encodeURIComponent(activeVariant.id)}`,
                                      }
                                    : product
                            })
                            const bundleTotal = resolvedProducts.reduce((sum, p) => sum + p.price, 0)
                            const allAdded =
                                resolvedProducts.length > 0 &&
                                resolvedProducts.every((p) => Boolean(addedIds[p.variantId]))

                            return (
                                <div
                                    key={msg.id}
                                    className={`space-y-2.5 ${msg.role === "user" ? "flex justify-end" : ""}`}
                                >
                                    {msg.role === "user" ? (
                                        <div className="max-w-[84%] rounded-2xl rounded-br-sm bg-slate-950 px-3.5 py-2.5 text-xs font-medium text-white leading-relaxed">
                                            {msg.text}
                                        </div>
                                    ) : (
                                        <div className="rounded-2xl rounded-tl-sm border border-neutral-200 bg-white p-3.5 shadow-2xs space-y-1.5">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="rounded bg-pink-50 px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase text-[#fc2779]">
                                                    AI Chat
                                                </span>
                                                {msg.contextLabel && (
                                                    <span className="text-[10px] font-medium text-neutral-400 truncate">
                                                        · {msg.contextLabel}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">{msg.text}</p>
                                        </div>
                                    )}

                                    {/* Live Order Card */}
                                    {msg.role === "assistant" && msg.orderCard && (
                                        <div className="rounded-xl border border-neutral-200 bg-white p-3 flex items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                                                    Order {msg.orderCard.code}
                                                </p>
                                                <p className="text-xs font-bold text-slate-950 capitalize mt-0.5">
                                                    {msg.orderCard.status.replace(/_/g, " ")} · ₹{Math.round(msg.orderCard.total).toLocaleString("en-IN")}
                                                </p>
                                            </div>
                                            <Link
                                                href={msg.orderCard.href}
                                                onClick={() => setOpen(false)}
                                                className="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-950 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#fc2779] transition-colors"
                                            >
                                                Track <ChevronRight className="w-3 h-3" />
                                            </Link>
                                        </div>
                                    )}

                                    {/* Live Delivery Quote Card */}
                                    {msg.role === "assistant" && msg.deliveryInfo && (
                                        <div className="rounded-xl border border-neutral-200 bg-white p-3 space-y-1">
                                            <p className="text-xs font-bold text-slate-950">
                                                {msg.deliveryInfo.pincode
                                                    ? msg.deliveryInfo.deliverable
                                                        ? `PIN ${msg.deliveryInfo.pincode} (${msg.deliveryInfo.areaLabel}) · ${msg.deliveryInfo.effectiveFee === 0 ? "FREE" : `₹${msg.deliveryInfo.effectiveFee}`}`
                                                        : `Courier unavailable for ${msg.deliveryInfo.pincode}`
                                                    : "Imphal Dispatch & Store Pickup"}
                                            </p>
                                            {msg.deliveryInfo.deliveryEstimate && (
                                                <p className="text-[11px] text-emerald-700 font-semibold">
                                                    {msg.deliveryInfo.deliveryEstimate}
                                                </p>
                                            )}
                                            <p className="text-[11px] text-neutral-600">{msg.deliveryInfo.pickupNote}</p>
                                        </div>
                                    )}

                                    {/* Bag & Offer Card */}
                                    {msg.role === "assistant" && msg.bagInfo && (
                                        <div className="rounded-xl border border-neutral-200 bg-white p-3 flex items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-slate-950">
                                                    Bag Subtotal: ₹{Math.round(msg.bagInfo.subtotal).toLocaleString("en-IN")}
                                                </p>
                                                <p className="text-[11px] text-neutral-600 mt-0.5">
                                                    {msg.bagInfo.freeShippingRemaining > 0
                                                        ? `₹${msg.bagInfo.freeShippingRemaining.toLocaleString("en-IN")} away from free delivery`
                                                        : "Free home delivery unlocked"}
                                                    {msg.bagInfo.bestPromoCode ? ` · Code ${msg.bagInfo.bestPromoCode}` : ""}
                                                </p>
                                            </div>
                                            <Link
                                                href="/cart"
                                                onClick={() => setOpen(false)}
                                                className="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-950 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#fc2779] transition-colors"
                                            >
                                                View Bag <ChevronRight className="w-3 h-3" />
                                            </Link>
                                        </div>
                                    )}

                                    {/* Product Recommendations */}
                                    {msg.role === "assistant" && resolvedProducts.length > 0 && (
                                        <div className="space-y-2">
                                            {resolvedProducts.map((activeProduct) => {
                                                const cardKey = `${msg.id}-${activeProduct.id}`
                                                const added = Boolean(addedIds[activeProduct.variantId])

                                                return (
                                                    <div
                                                        key={cardKey}
                                                        className="rounded-xl border border-neutral-200 bg-white p-2.5 space-y-2"
                                                    >
                                                        <div className="flex items-center gap-2.5">
                                                            <Link
                                                                href={activeProduct.url}
                                                                onClick={() => setOpen(false)}
                                                                className="w-12 h-14 rounded-lg bg-neutral-50 overflow-hidden shrink-0 border border-neutral-100"
                                                            >
                                                                <Image
                                                                    src={activeProduct.image || "/placeholder.png"}
                                                                    alt={activeProduct.name}
                                                                    width={48}
                                                                    height={56}
                                                                    className="w-full h-full object-cover"
                                                                />
                                                            </Link>
                                                            <div className="min-w-0 flex-1">
                                                                {activeProduct.brand && (
                                                                    <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 truncate">
                                                                        {activeProduct.brand}
                                                                    </p>
                                                                )}
                                                                <Link
                                                                    href={activeProduct.url}
                                                                    onClick={() => setOpen(false)}
                                                                    className="text-xs font-semibold text-slate-950 line-clamp-1 hover:underline"
                                                                >
                                                                    {activeProduct.name}
                                                                </Link>
                                                                <div className="flex items-center gap-1.5 mt-0.5">
                                                                    <span className="text-xs font-bold text-slate-950 tabular-nums">
                                                                        ₹{activeProduct.price.toLocaleString("en-IN")}
                                                                    </span>
                                                                    {activeProduct.mrp > activeProduct.price && (
                                                                        <span className="text-[10px] text-neutral-400 line-through tabular-nums">
                                                                            ₹{activeProduct.mrp.toLocaleString("en-IN")}
                                                                        </span>
                                                                    )}
                                                                    {activeProduct.variantTitle && activeProduct.variantTitle !== "Default" && (
                                                                        <span className="text-[10px] text-neutral-500 truncate">
                                                                            · {activeProduct.variantTitle}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleAddToBag(activeProduct)}
                                                                className={`h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors ${
                                                                    added
                                                                        ? "bg-emerald-50 border border-emerald-200 text-emerald-700"
                                                                        : "bg-slate-950 text-white hover:bg-[#fc2779]"
                                                                }`}
                                                            >
                                                                {added ? (
                                                                    <>
                                                                        <Check className="w-3 h-3" />
                                                                        Added
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <Plus className="w-3 h-3" />
                                                                        Add
                                                                    </>
                                                                )}
                                                            </button>
                                                        </div>

                                                        {activeProduct.variants && activeProduct.variants.length > 1 && (
                                                            <div className="flex flex-wrap gap-1 pt-0.5">
                                                                {activeProduct.variants.map((variant) => {
                                                                    const active = variant.id === activeProduct.variantId
                                                                    return (
                                                                        <button
                                                                            key={variant.id}
                                                                            type="button"
                                                                            onClick={() =>
                                                                                setSelectedShades((prev) => ({
                                                                                    ...prev,
                                                                                    [cardKey]: variant.id,
                                                                                }))
                                                                            }
                                                                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                                                                                active
                                                                                    ? "border-[#fc2779] bg-pink-50 text-[#fc2779]"
                                                                                    : "border-neutral-200 bg-neutral-50 text-slate-600 hover:border-slate-300"
                                                                            }`}
                                                                        >
                                                                            {variant.title}
                                                                        </button>
                                                                    )
                                                                })}
                                                            </div>
                                                        )}

                                                        <div className="flex flex-wrap items-center gap-1.5 border-t border-neutral-100 pt-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    void sendQuestion(
                                                                        `How should I use ${activeProduct.name} and does it suit my skin?`,
                                                                        activeProduct.id,
                                                                        activeProduct.name
                                                                    )
                                                                }}
                                                                className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-[#fc2779] hover:text-[#fc2779] transition-colors"
                                                            >
                                                                How to use
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    void sendQuestion(
                                                                        `Why does ${activeProduct.name} match my request?`,
                                                                        activeProduct.id,
                                                                        activeProduct.name
                                                                    )
                                                                }}
                                                                className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-[#fc2779] hover:text-[#fc2779] transition-colors"
                                                            >
                                                                Why this?
                                                            </button>
                                                        </div>
                                                    </div>
                                                )
                                            })}

                                            {resolvedProducts.length >= 2 && (
                                                <button
                                                    type="button"
                                                    disabled={allAdded}
                                                    onClick={() => handleAddRoutine(resolvedProducts)}
                                                    className={`w-full h-9 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                                                        allAdded
                                                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                                            : "border-slate-950 bg-slate-950 text-white hover:bg-[#fc2779] hover:border-[#fc2779]"
                                                    }`}
                                                >
                                                    {allAdded ? "All Items Added to Bag ✓" : `Add All ${resolvedProducts.length} to Bag (₹${bundleTotal.toLocaleString("en-IN")})`}
                                                </button>
                                            )}
                                        </div>
                                    )}

                                    {msg.role === "assistant" &&
                                        idx === messages.length - 1 &&
                                        msg.followUps &&
                                        msg.followUps.length > 0 &&
                                        !loading && (
                                            <div className="flex flex-wrap gap-1.5 pt-1">
                                                {msg.followUps.map((followUp) => (
                                                    <button
                                                        key={followUp}
                                                        type="button"
                                                        onClick={() => { void sendQuestion(followUp) }}
                                                        className="rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#fc2779] hover:text-[#fc2779] transition-colors"
                                                    >
                                                        {followUp}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                </div>
                            )
                        })
                    )}

                    {loading && (
                        <div role="status" className="inline-flex items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#fc2779]" />
                            Thinking…
                        </div>
                    )}

                    {error && (
                        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                            {error}
                        </div>
                    )}
                    <div ref={scrollEndRef} />
                </div>

                {/* Composer */}
                <div className="border-t border-neutral-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-2 shrink-0">
                    {focusedProduct && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-pink-100 bg-pink-50/70 px-2.5 py-1.5">
                            <p className="text-[11px] text-slate-700 truncate">
                                Asking about: <span className="font-semibold text-slate-950">{focusedProduct.name}</span>
                            </p>
                            <button
                                type="button"
                                aria-label="Clear focused product"
                                onClick={() => {
                                    focusedProductIdRef.current = null
                                    setFocusedProduct(null)
                                }}
                                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-white hover:text-slate-950"
                            >
                                <X className="w-3 h-3" />
                            </button>
                        </div>
                    )}
                    <form
                        onSubmit={(e) => {
                            e.preventDefault()
                            void sendQuestion()
                        }}
                        className="flex items-center gap-2"
                    >
                        <label htmlFor="beauty-advisor-input" className="sr-only">
                            Message AI Chat
                        </label>
                        <input
                            id="beauty-advisor-input"
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder="Ask a beauty question, product, PIN delivery..."
                            maxLength={400}
                            className="flex-1 h-10 rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-xs text-slate-950 placeholder:text-neutral-400 focus:bg-white focus:outline-none focus:border-[#fc2779]"
                        />
                        <button
                            type="submit"
                            disabled={loading || !input.trim()}
                            aria-label="Send beauty question"
                            className="h-10 w-10 rounded-xl bg-slate-950 text-white flex items-center justify-center shrink-0 hover:bg-[#fc2779] disabled:opacity-40 transition-colors"
                        >
                            <Send className="w-4 h-4" />
                        </button>
                    </form>
                    <p className="text-[10px] text-neutral-400 text-center">
                        AI Chat uses live store inventory &amp; pricing · Patch-test new actives
                    </p>
                </div>
            </SheetContent>
        </Sheet>
    )
}
