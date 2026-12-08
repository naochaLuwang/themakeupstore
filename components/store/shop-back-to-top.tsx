"use client"

import { useEffect, useState, type RefObject } from "react"
import { ArrowUp } from "lucide-react"

interface ShopBackToTopProps {
    sentinelRef: RefObject<HTMLDivElement | null>
}

export function ShopBackToTop({ sentinelRef }: ShopBackToTopProps) {
    const [visible, setVisible] = useState(false)

    useEffect(() => {
        const sentinel = sentinelRef.current
        if (!sentinel || typeof IntersectionObserver === "undefined") return

        const scroller = document.getElementById("app-scroller")
        const observer = new IntersectionObserver(
            ([entry]) => {
                setVisible(!entry.isIntersecting)
            },
            { root: scroller || null, threshold: 0 }
        )

        observer.observe(sentinel)
        return () => observer.disconnect()
    }, [sentinelRef])

    if (!visible) return null

    const scrollToTop = () => {
        const scroller = document.getElementById("app-scroller")
        if (scroller) {
            scroller.scrollTo({ top: 0, behavior: "smooth" })
        } else {
            window.scrollTo({ top: 0, behavior: "smooth" })
        }
    }

    return (
        <button
            type="button"
            onClick={scrollToTop}
            aria-label="Back to top"
            className="fixed bottom-20 right-4 lg:bottom-8 lg:right-8 z-[420] inline-flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-slate-950 shadow-sm hover:border-[#fc2779] hover:text-[#fc2779] active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
        >
            <ArrowUp className="w-4 h-4" />
        </button>
    )
}
