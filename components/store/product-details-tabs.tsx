"use client"

import { useState } from "react"
import { ChevronDown, ChevronUp, ShieldCheck } from "lucide-react"
import { sanitizeRichHtml } from "@/lib/sanitize-html"

interface ProductDetailsTabsProps {
    description?: string | null
    howToUse?: string | null
    ingredients?: string | null
    brand?: string | null
}

function extractSection(html: string, headings: string[]): string | null {
    const pattern = new RegExp(
        `(?:<h[1-6][^>]*>|<strong>|<b>)\\s*(?:${headings.join("|")})[^<]*<\\/(?:h[1-6]|strong|b)>([\\s\\S]*?)(?=(?:<h[1-6][^>]*>|<strong>\\s*(?:How to Use|Ingredients|Benefits|Product Details|About))|$)`,
        "i"
    )
    const match = html.match(pattern)
    const chunk = match?.[1]?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
    return chunk && chunk.length > 10 ? chunk : null
}

export function ProductDetailsTabs({ description, howToUse, ingredients, brand }: ProductDetailsTabsProps) {
    const [tab, setTab] = useState<"overview" | "how_to" | "ingredients">("overview")
    const [expanded, setExpanded] = useState(false)

    const safeDesc = description || ""
    const parsedHowTo = howToUse?.trim() || extractSection(safeDesc, ["How to Use", "Application", "Usage", "Directions"])
    const parsedIngredients = ingredients?.trim() || extractSection(safeDesc, ["Ingredients", "Key Ingredients", "Formulation"])

    return (
        <div className="space-y-3.5">
            <div className="flex items-center gap-6 border-b border-stone-200">
                {([
                    { key: "overview", label: "Details" },
                    { key: "how_to", label: "How to Use" },
                    { key: "ingredients", label: "Ingredients & Care" },
                ] as const).map((item) => {
                    const active = tab === item.key
                    return (
                        <button
                            key={item.key}
                            type="button"
                            onClick={() => setTab(item.key)}
                            className={`pb-2.5 text-xs md:text-sm font-medium border-b-2 -mb-px transition-colors ${
                                active
                                    ? "border-slate-900 text-slate-900 font-semibold"
                                    : "border-transparent text-slate-500 hover:text-slate-800"
                            }`}
                        >
                            {item.label}
                        </button>
                    )
                })}
            </div>

            {tab === "overview" && (
                <div>
                    {safeDesc ? (
                        <>
                            <div
                                className={`text-sm text-gray-600 leading-relaxed [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-gray-900 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-gray-900 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-gray-900 [&_strong]:font-bold [&_a]:text-rose-500 [&_a]:underline [&_img]:rounded-xl [&_img]:my-4 [&_img]:max-w-full [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mb-1 [&_p]:mb-3 [&_br]:mb-2 ${expanded ? "" : "line-clamp-4"}`}
                                dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(safeDesc) }}
                            />
                            <button
                                type="button"
                                onClick={() => setExpanded(!expanded)}
                                className="flex items-center gap-1 mt-2 text-slate-900 hover:text-[#fc2779] text-xs font-semibold transition-colors"
                            >
                                {expanded ? "Show Less" : "Read More"}
                                {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                        </>
                    ) : (
                        <p className="text-sm text-slate-500">Authentic beauty formulation from {brand || "our curated collection"}.</p>
                    )}
                </div>
            )}

            {tab === "how_to" && (
                <div className="rounded-xl bg-[#FDFBF7] border border-stone-200 p-4 space-y-1.5 text-xs md:text-sm text-slate-600 leading-relaxed">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                        Application &amp; Usage
                    </p>
                    <p>
                        {parsedHowTo ||
                            "Prep clean, moisturized skin before applying evenly. Start with a light layer and build coverage gradually as desired. Cap tightly after use and store away from direct heat."}
                    </p>
                </div>
            )}

            {tab === "ingredients" && (
                <div className="rounded-xl bg-[#FDFBF7] border border-stone-200 p-4 space-y-2.5 text-xs md:text-sm text-slate-600 leading-relaxed">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                        Formulation &amp; Authenticity
                    </p>
                    {parsedIngredients ? (
                        <p>{parsedIngredients}</p>
                    ) : (
                        <p>
                            Check the outer packaging or batch label on delivery for the complete manufacturer INCI ingredient list, batch code, and expiry details. Perform a small patch test 24 hours prior when introducing new skincare or active formulas.
                        </p>
                    )}
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 pt-1">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>100% Authentic {brand ? `${brand} ` : ""}sourced for The Makeup Store Wangkhei</span>
                    </div>
                </div>
            )}
        </div>
    )
}
