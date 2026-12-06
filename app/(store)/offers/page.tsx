"use client"

import { useEffect, useMemo, useState } from "react"
import { createClient } from "@/utils/supabase/client"
import { ArrowRight, Check, Copy, Gift, Sparkles, Tag, Zap } from "lucide-react"
import Link from "next/link"
import { ProductCard } from "@/components/store/product-card"
import { outOfStockLast } from "@/lib/product-stock"
import { readCatalogPages } from "@/lib/catalog-pages"
import type { LiveOffersPayload } from "@/app/actions/live-offers"
import { toast } from "sonner"

const EDITS = [
    { id: "lips", title: "The Lip Edit", subtitle: "Stains, glosses, and lipsticks that define the season", gradient: "from-rose-900 via-rose-800 to-pink-900", accent: "#f43f5e", explore: "/search?q=lip" },
    { id: "face", title: "The Face Edit", subtitle: "Complexion-perfecting bases, blushes, and bronzers", gradient: "from-amber-800 via-amber-700 to-orange-900", accent: "#d97706", explore: "/search?q=face" },
    { id: "skin", title: "The Skin Edit", subtitle: "Serums, moisturisers, and treatments for the ritual", gradient: "from-emerald-900 via-emerald-800 to-teal-900", accent: "#059669", explore: "/search?q=skincare" },
    { id: "eyes", title: "The Eye Edit", subtitle: "Shadow, liner, and brow definers", gradient: "from-indigo-900 via-indigo-800 to-violet-900", accent: "#6366f1", explore: "/search?q=eye" },
    { id: "tools", title: "The Tool Edit", subtitle: "Brushes, sponges, and essentials for the application", gradient: "from-stone-800 via-stone-700 to-zinc-900", accent: "#78716c", explore: "/search?q=tools+brushes" },
] as const

const CATEGORY_MAP: Record<string, string[]> = {
    lips: ["Lipstick", "Lip Gloss", "Lip Liner", "Liquid Lipstick", "Lip Balm", "Lip Tint"],
    face: ["Foundation", "Concealer", "Face Primer", "Blush", "Bronzer & Contour", "Highlighter & Illuminator", "Compact", "Loose Powder"],
    skin: ["Skincare", "Cleansers & Toners", "Moisturisers", "Serum", "Sunscreen", "Sheet Mask"],
    eyes: ["Eye shadow", "Eyeliner", "Mascara", "Eye Brow Enhancers", "False Eyelashes", "Kajal"],
    tools: ["Tools & Brushes", "Makeup Brushes", "Sponges & Applicators", "Makeup Remover"],
}

type CategoryRow = { id: string; name: string; slug?: string }
type ProductRow = { id: string; product_variants?: Array<{ stock?: number | null }> }
type JoinRow = { products?: ProductRow | null }

function formatTimeLeft(endsAt: string): string {
    const diffMs = Date.parse(endsAt) - Date.now()
    if (!Number.isFinite(diffMs) || diffMs <= 0) return "Ending soon"
    const totalMinutes = Math.floor(diffMs / 60_000)
    const days = Math.floor(totalMinutes / (60 * 24))
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
    const minutes = totalMinutes % 60
    if (days > 0) return `${days}d ${hours}h left`
    if (hours > 0) return `${hours}h ${minutes}m left`
    return `${minutes}m left`
}

export default function OffersPage() {
    const [sections, setSections] = useState<Record<string, ProductRow[]>>({})
    const [liveOffers, setLiveOffers] = useState<LiveOffersPayload>({
        flashSales: [],
        promos: [],
        bxgy: [],
        freeGifts: [],
    })
    const [copiedCode, setCopiedCode] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)
    const supabase = useMemo(() => createClient(), [])

    useEffect(() => {
        let cancelled = false

        import("@/app/actions/live-offers")
            .then((mod) => (typeof mod.getLiveOffers === "function" ? mod.getLiveOffers() : null))
            .then((live) => {
                if (!cancelled && live) {
                    setLiveOffers(live)
                }
            })
            .catch(() => { })

        async function load() {
            setLoading(true)
            try {
                const { data: cats } = await supabase
                    .from("categories")
                    .select("id, name, slug")
                    .eq("is_active", true)

                if (!cats) {
                    if (!cancelled) setLoading(false)
                    return
                }

                const typedCats = cats as CategoryRow[]
                const entries = await Promise.all(
                    Object.entries(CATEGORY_MAP).map(async ([key, names]) => {
                        const matched = typedCats.filter((c) =>
                            names.some((n) => c.name.toLowerCase() === n.toLowerCase())
                        )
                        if (matched.length === 0) return [key, [] as ProductRow[]] as const

                        const pc = await readCatalogPages<JoinRow>((from, to) =>
                            supabase
                                .from("product_categories")
                                .select("products(id, name, slug, base_price, thumbnail_url, brand, tag, discount_type, discount_value, has_variants, status, category_id, product_categories(category_id), product_variants(id, price, stock, hex_code, discount_type, discount_value, title, image_url))")
                                .in("category_id", matched.map((c) => c.id))
                                .order("product_id")
                                .order("category_id")
                                .range(from, to)
                        )

                        const seen = new Set<string>()
                        const prods: ProductRow[] = []
                        for (const row of pc || []) {
                            const p = row.products
                            if (p && p.id && !seen.has(p.id)) {
                                seen.add(p.id)
                                prods.push(p)
                            }
                        }
                        return [key, outOfStockLast(prods).slice(0, 4)] as const
                    })
                )

                if (!cancelled) {
                    const nextSections: Record<string, ProductRow[]> = {}
                    for (const [key, prods] of entries) {
                        if (prods.length > 0) nextSections[key] = prods
                    }
                    setSections(nextSections)
                }
            } catch (err) {
                console.error(err)
            } finally {
                if (!cancelled) setLoading(false)
            }
        }

        void load()
        return () => {
            cancelled = true
        }
    }, [supabase])

    const handleCopyCode = async (code: string) => {
        try {
            await navigator.clipboard.writeText(code)
            setCopiedCode(code)
            toast.success(`Coupon ${code} copied`)
            setTimeout(() => setCopiedCode((curr) => (curr === code ? null : curr)), 2000)
        } catch {
            toast.info(`Use code ${code} in your bag`)
        }
    }

    const hasLiveDeals =
        liveOffers.flashSales.length > 0 ||
        liveOffers.promos.length > 0 ||
        liveOffers.bxgy.length > 0 ||
        liveOffers.freeGifts.length > 0

    if (loading) {
        return (
            <div className="min-h-screen bg-[#FDFBF7] flex items-center justify-center">
                <div className="w-8 h-8 rounded-full border-2 border-[#fc2779] border-t-transparent animate-spin" />
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-[#FDFBF7] antialiased">
            {/* COVER — Live Offers Hero */}
            <section className="relative min-h-[58vh] md:min-h-[72vh] flex items-center justify-center bg-[#1A1A1A] overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-br from-[#fc2779]/15 via-black to-black" />
                <div className="absolute top-1/3 left-1/4 w-[500px] h-[500px] bg-[#fc2779]/10 rounded-full blur-[120px]" />
                <div className="relative z-10 text-center px-6 max-w-3xl mx-auto space-y-6 py-16">
                    <div className="space-y-2">
                        <p className="text-[11px] font-bold text-[#fc2779] uppercase tracking-[0.35em]">
                            Live Deals &amp; Rewards
                        </p>
                        <div className="w-12 h-px bg-[#fc2779] mx-auto" />
                    </div>
                    <h1 className="text-4xl sm:text-6xl md:text-8xl font-black text-white tracking-tight leading-[0.95] uppercase">
                        Offers{" "}
                        <span className="text-[#fc2779]">Hub</span>
                    </h1>
                    <p className="text-white/75 text-sm md:text-base max-w-lg mx-auto font-light tracking-wide leading-relaxed">
                        Active flash sales, exclusive coupon codes, automatic gift perks, and curated beauty edits across every category.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                        <Link
                            href="/shop"
                            className="inline-flex items-center gap-2 bg-[#fc2779] text-white px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider hover:bg-[#e0226b] transition-colors"
                        >
                            Shop All Deals <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                        <Link
                            href="/cart"
                            className="inline-flex items-center gap-2 border border-white/25 text-white px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider hover:bg-white/10 transition-colors"
                        >
                            View Bag Offers
                        </Link>
                    </div>
                </div>
            </section>

            {/* LIVE FLASH SALES, COUPONS, BXGY & FREE GIFTS */}
            {hasLiveDeals && (
                <section className="max-w-7xl mx-auto px-4 md:px-10 py-12 space-y-10">
                    {liveOffers.flashSales.length > 0 && (
                        <div className="space-y-4">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="text-lg md:text-2xl font-black text-slate-900 flex items-center gap-2">
                                    <Zap className="w-5 h-5 text-[#fc2779] fill-[#fc2779]" />
                                    Active Flash Sales
                                </h2>
                                <Link href="/shop" className="text-xs font-bold text-[#fc2779] hover:underline flex items-center gap-1">
                                    Shop Now <ArrowRight className="w-3.5 h-3.5" />
                                </Link>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {liveOffers.flashSales.map((sale) => (
                                    <Link
                                        key={sale.id}
                                        href="/shop"
                                        className="rounded-2xl border border-pink-200 bg-gradient-to-br from-pink-50 via-white to-rose-50 p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-3"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="inline-flex items-center gap-1 rounded-full bg-[#fc2779] text-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                                                <Zap className="w-3 h-3" />
                                                {sale.discount_type === "percentage"
                                                    ? `${sale.discount_value}% OFF`
                                                    : `₹${sale.discount_value} OFF`}
                                            </span>
                                            <span className="text-xs font-semibold text-pink-700 tabular-nums">
                                                {formatTimeLeft(sale.ends_at)}
                                            </span>
                                        </div>
                                        <div>
                                            <h3 className="text-base font-bold text-slate-900">{sale.name}</h3>
                                            <p className="text-xs text-slate-500 mt-1">Applied automatically on eligible products</p>
                                        </div>
                                    </Link>
                                ))}
                            </div>
                        </div>
                    )}

                    {liveOffers.promos.length > 0 && (
                        <div className="space-y-4">
                            <h2 className="text-lg md:text-2xl font-black text-slate-900 flex items-center gap-2">
                                <Tag className="w-5 h-5 text-[#fc2779]" />
                                Coupon Vault
                            </h2>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {liveOffers.promos.map((promo) => {
                                    const isPersonal = Boolean(promo.assigned_user_id)
                                    const copied = copiedCode === promo.code
                                    return (
                                        <div
                                            key={promo.id}
                                            className={`rounded-2xl border bg-white p-5 shadow-sm flex flex-col justify-between gap-4 ${
                                                isPersonal ? "border-pink-300 ring-1 ring-pink-100" : "border-slate-200"
                                            }`}
                                        >
                                            <div className="space-y-2">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="font-mono text-sm font-black tracking-wider text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg border border-dashed border-slate-300">
                                                        {promo.code}
                                                    </span>
                                                    {isPersonal && (
                                                        <span className="inline-flex items-center gap-1 rounded-full bg-pink-50 text-[#fc2779] px-2 py-0.5 text-[10px] font-bold">
                                                            <Sparkles className="w-3 h-3" /> For You
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-sm font-bold text-slate-900">
                                                    {promo.discount_type === "percentage"
                                                        ? `Save ${promo.discount_value}%${promo.max_discount_amount ? ` up to ₹${promo.max_discount_amount}` : ""}`
                                                        : `Flat ₹${promo.discount_value} off`}
                                                </p>
                                                <p className="text-xs text-slate-500 leading-relaxed">
                                                    {promo.description ||
                                                        (promo.min_order_amount && promo.min_order_amount > 0
                                                            ? `Valid on orders of ₹${promo.min_order_amount.toLocaleString("en-IN")} or more.`
                                                            : "No minimum order value required.")}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => { void handleCopyCode(promo.code) }}
                                                className="w-full h-9 rounded-xl border border-slate-200 hover:border-[#fc2779] hover:text-[#fc2779] text-xs font-bold text-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors"
                                            >
                                                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                                                {copied ? "Copied!" : "Copy Code"}
                                            </button>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}

                    {(liveOffers.bxgy.length > 0 || liveOffers.freeGifts.length > 0) && (
                        <div className="space-y-4">
                            <h2 className="text-lg md:text-2xl font-black text-slate-900 flex items-center gap-2">
                                <Gift className="w-5 h-5 text-[#fc2779]" />
                                Automatic Bag Perks
                            </h2>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {liveOffers.bxgy.map((rule) => (
                                    <div key={rule.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex items-start gap-3.5">
                                        <div className="w-10 h-10 rounded-xl bg-pink-50 text-[#fc2779] flex items-center justify-center shrink-0">
                                            <Tag className="w-4 h-4" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-pink-600">Buy X Get Y</span>
                                            <h3 className="text-sm font-bold text-slate-900 mt-0.5">{rule.name}</h3>
                                            <p className="text-xs text-slate-500 mt-1">
                                                {rule.description || `Buy ${rule.buy_quantity} & get ${rule.get_discount_type === "free" ? "a bonus item FREE" : `${rule.get_discount_value ?? 0}% off`}. Applied automatically in your bag.`}
                                            </p>
                                        </div>
                                    </div>
                                ))}
                                {liveOffers.freeGifts.map((gift) => (
                                    <div key={gift.id} className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm flex items-start gap-3.5">
                                        <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                                            <Gift className="w-4 h-4" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Complimentary Gift</span>
                                            <h3 className="text-sm font-bold text-slate-900 mt-0.5">{gift.name}</h3>
                                            <p className="text-xs text-slate-600 mt-1">
                                                {gift.description ||
                                                    (gift.min_cart_amount
                                                        ? `Unlocked automatically on qualifying orders of ₹${gift.min_cart_amount.toLocaleString("en-IN")}+.`
                                                        : "Added automatically in your bag when eligible.")}
                                            </p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </section>
            )}

            {/* LOOKBOOK SECTIONS */}
            {EDITS.filter((e) => sections[e.id]?.length).map((edit, idx) => (
                <section key={edit.id} className="relative">
                    {/* Editorial Image Block */}
                    <div className={`relative h-[38vh] md:h-[62vh] bg-gradient-to-br ${edit.gradient} flex items-end`}>
                        <div className="absolute inset-0 bg-black/20" />
                        <div className="relative z-10 px-6 md:px-16 pb-12 md:pb-20 max-w-4xl">
                            <p className="text-white/50 text-[10px] font-bold uppercase tracking-[0.5em] mb-4">
                                0{idx + 1}
                            </p>
                            <div className="w-16 h-px bg-white/30 mb-6" />
                            <h2 className="text-4xl md:text-7xl font-black text-white tracking-tight leading-[0.95]">
                                {edit.title}
                            </h2>
                            <p className="text-white/80 text-sm md:text-base mt-3 max-w-lg font-light tracking-wide">
                                {edit.subtitle}
                            </p>
                        </div>
                        <div
                            className="absolute bottom-0 right-0 w-1/3 h-1/2 opacity-15"
                            style={{
                                background: `radial-gradient(ellipse at center, ${edit.accent} 0%, transparent 70%)`,
                            }}
                        />
                    </div>

                    {/* Product Row */}
                    <div className="max-w-7xl mx-auto px-4 md:px-10 -mt-16 md:-mt-24 relative z-20">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
                            {sections[edit.id]?.map((product) => (
                                <ProductCard key={product.id} product={product} />
                            ))}
                        </div>
                        <div className="flex justify-center mt-5">
                            <Link
                                href={edit.explore}
                                className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#fc2779] bg-white hover:bg-[#fc2779] hover:text-white px-5 py-2.5 rounded-full transition-all border border-slate-200 shadow-sm"
                            >
                                Explore More <ArrowRight className="w-3 h-3" />
                            </Link>
                        </div>
                    </div>

                    <div className="h-16 md:h-28" />
                </section>
            ))}

            {/* FINAL CTA */}
            <section className="max-w-7xl mx-auto px-6 pb-20 md:pb-28">
                <div className="relative rounded-3xl bg-[#1A1A1A] overflow-hidden">
                    <div className="absolute top-0 right-0 w-96 h-96 bg-[#fc2779]/10 rounded-full -mr-48 -mt-48 blur-[100px]" />
                    <div className="relative z-10 px-8 py-14 md:py-20 text-center">
                        <h3 className="text-2xl md:text-4xl font-black text-white tracking-tight">
                            Explore the complete collection
                        </h3>
                        <p className="text-sm text-white/70 mt-3 max-w-md mx-auto font-light">
                            Every deal, limited-time flash price, and everyday favorite in one place.
                        </p>
                        <Link
                            href="/shop"
                            className="inline-flex items-center gap-2 bg-[#fc2779] text-white px-8 py-3.5 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-[#e0226b] transition-all mt-6 shadow-lg shadow-[#fc2779]/20"
                        >
                            Browse Everything <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                    </div>
                </div>
            </section>
        </div>
    )
}
