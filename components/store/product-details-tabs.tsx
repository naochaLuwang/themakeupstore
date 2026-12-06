"use client"

import { useState } from "react"
import { ChevronDown, ChevronUp, ShieldCheck, Sparkles, FlaskConical } from "lucide-react"

interface ProductDetailsTabsProps {
    description: string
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

export function ProductDetailsTabs({ description, brand }: ProductDetailsTabsProps) {
    const [tab, setTab] = useState<"overview" | "how_to" | "ingredients">("overview")
    const [expanded, setExpanded] = useState(false)

    const parsedHowTo = extractSection(description, ["How to Use", "Application", "Usage", "Directions"])
    const parsedIngredients = extractSection(description, ["Ingredients", "Key Ingredients", "Formulation"])

    return (
        <div className="space-y-3">
            <div className="flex items-center gap-1.5 border-b border-gray-100 pb-2">
                {([
                    { key: "overview", label: "Product Details" },
                    { key: "how_to", label: "How to Use" },
                    { key: "ingredients", label: "Ingredients & Care" },
                ] as const).map((item) => (
                    <button
                        key={item.key}
                        type="button"
                        onClick={() => setTab(item.key)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                            tab === item.key
                                ? "bg-gray-900 text-white"
                                : "bg-gray-100 text-gray-600 hover:bg-gray-200/70"
                        }`}
                    >
                        {item.label}
                    </button>
                ))}
            </div>

            {tab === "overview" && (
                <div>
                    <div
                        className={`text-sm text-gray-600 leading-relaxed [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-gray-900 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-gray-900 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-gray-900 [&_strong]:font-bold [&_a]:text-rose-500 [&_a]:underline [&_img]:rounded-xl [&_img]:my-4 [&_img]:max-w-full [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mb-1 [&_p]:mb-3 [&_br]:mb-2 ${expanded ? "" : "line-clamp-4"}`}
                        dangerouslySetInnerHTML={{ __html: description }}
                    />
                    <button
                        type="button"
                        onClick={() => setExpanded(!expanded)}
                        className="flex items-center gap-1 mt-2 text-[#fc2779] text-xs font-semibold"
                    >
                        {expanded ? "Show Less" : "Read More"}
                        {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                </div>
            )}

            {tab === "how_to" && (
                <div className="rounded-xl bg-slate-50/70 border border-slate-100 p-3.5 space-y-2 text-xs md:text-sm text-gray-600 leading-relaxed">
                    <div className="flex items-center gap-1.5 font-semibold text-gray-900">
                        <Sparkles className="w-4 h-4 text-[#fc2779]" />
                        <span>Application &amp; Usage Tips</span>
                    </div>
                    <p>
                        {parsedHowTo ||
                            "Prep clean, moisturized skin before applying evenly. Start with a light layer and build coverage gradually as desired. Always cap tightly after use and store away from direct heat."}
                    </p>
                </div>
            )}

            {tab === "ingredients" && (
                <div className="rounded-xl bg-slate-50/70 border border-slate-100 p-3.5 space-y-2.5 text-xs md:text-sm text-gray-600 leading-relaxed">
                    <div className="flex items-center gap-1.5 font-semibold text-gray-900">
                        <FlaskConical className="w-4 h-4 text-[#fc2779]" />
                        <span>Formulation &amp; Authenticity</span>
                    </div>
                    {parsedIngredients ? (
                        <p>{parsedIngredients}</p>
                    ) : (
                        <p>
                            Check the outer packaging or batch label on delivery for the complete manufacturer INCI ingredient list, batch code, and expiry details. Perform a small patch test 24 hours prior when trying new skincare or active formulas.
                        </p>
                    )}
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 pt-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>100% Authentic {brand ? `${brand} ` : ""}sourced for The Makeup Store Wangkhei</span>
                    </div>
                </div>
            )}
        </div>
    )
}
