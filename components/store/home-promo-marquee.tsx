"use client"

import Link from "next/link"
import { ArrowRight } from "lucide-react"

const MARQUEE_ITEMS = [
    {
        badge: "12/12",
        headline: "One-Day Edit · Spend ₹12,000+ & Enjoy Extra 12% OFF",
        sub: "Ends Tonight at Midnight",
    },
    {
        badge: "TODAY ONLY",
        headline: "12.12 Luxury Beauty Treat · Extra 12% OFF Bags ₹12,000+",
        sub: "Shop Bestsellers",
    },
]

function MarqueeTrack({ hidden = false }: { hidden?: boolean }) {
    return (
        <div className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
            {MARQUEE_ITEMS.map((item, idx) => (
                <div key={`${item.badge}-${idx}`} className="flex items-center gap-3 px-5 sm:px-7 whitespace-nowrap">
                    <span className="rounded-full bg-[#fc2779] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-[0.16em] text-white">
                        {item.badge}
                    </span>
                    <span className="text-xs sm:text-[13px] font-bold tracking-wide text-white">
                        {item.headline}
                    </span>
                    <span className="hidden sm:inline text-[11px] font-medium text-pink-200/85">
                        {item.sub}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                        Shop <ArrowRight className="w-3 h-3" />
                    </span>
                    <span className="text-white/25 pl-2" aria-hidden>
                        •
                    </span>
                </div>
            ))}
        </div>
    )
}

export function HomePromoMarquee() {
    return (
        <Link
            href="/shop"
            aria-label="12/12 One-Day Edit: Spend ₹12,000 or more today and get an extra 12% off"
            className="group block overflow-hidden border-y border-pink-400/25 bg-gradient-to-r from-[#1b1016] via-[#2f1523] to-[#1b1016] py-2.5 sm:py-3 text-white"
        >
            <div className="flex w-max items-center brand-ticker-track motion-reduce:animate-none group-hover:[animation-play-state:paused]">
                <MarqueeTrack />
                <MarqueeTrack hidden />
            </div>
        </Link>
    )
}
