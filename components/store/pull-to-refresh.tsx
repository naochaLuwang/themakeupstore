"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { RefreshCw } from "lucide-react"
import { hapticLight } from "@/lib/haptics"

const DEADZONE = 28
const THRESHOLD = 76
const MAX_PULL = 104

function getRootScrollTop(): number {
  if (typeof document === "undefined") return 0
  const scroller = document.getElementById("app-scroller")
  return scroller ? scroller.scrollTop : window.scrollY
}

function hasScrolledAncestor(target: HTMLElement): boolean {
  let node: HTMLElement | null = target
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.id === "app-scroller") return node.scrollTop > 0
    if (node.scrollTop > 0) return true
    node = node.parentElement
  }
  return getRootScrollTop() > 0
}

export function PullToRefresh() {
  const router = useRouter()
  const [pullDistance, setPullDistance] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const crossedThresholdRef = useRef(false)
  const pullingRef = useRef(false)

  useEffect(() => {
    const canStartPull = (target: EventTarget | null) => {
      if (refreshing) return false
      if (typeof window.matchMedia === "function" && window.matchMedia("(min-width: 768px)").matches) {
        return false
      }
      if (getRootScrollTop() > 0) return false
      const el = target instanceof HTMLElement ? target : null
      if (!el) return false
      if (el.closest('[role="dialog"], input, textarea, select, [data-no-ptr]')) return false
      if (hasScrolledAncestor(el)) return false
      return true
    }

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !canStartPull(e.target)) {
        startRef.current = null
        pullingRef.current = false
        return
      }
      startRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      crossedThresholdRef.current = false
      pullingRef.current = false
    }

    const onTouchMove = (e: TouchEvent) => {
      if (!startRef.current || e.touches.length !== 1 || refreshing) return
      if (getRootScrollTop() > 0) {
        startRef.current = null
        pullingRef.current = false
        setPullDistance(0)
        return
      }

      const dx = e.touches[0].clientX - startRef.current.x
      const dy = e.touches[0].clientY - startRef.current.y

      if (!pullingRef.current) {
        if (dy < 0 || Math.abs(dx) > Math.max(12, dy * 0.7)) {
          startRef.current = null
          return
        }
        if (dy <= DEADZONE) return
        pullingRef.current = true
      }

      const damped = Math.min(MAX_PULL, Math.round((dy - DEADZONE) * 0.42))
      if (damped > 0) {
        setPullDistance(damped)
        if (damped >= THRESHOLD && !crossedThresholdRef.current) {
          crossedThresholdRef.current = true
          hapticLight()
        } else if (damped < THRESHOLD && crossedThresholdRef.current) {
          crossedThresholdRef.current = false
        }
      } else {
        setPullDistance(0)
      }
    }

    const onTouchEnd = () => {
      const shouldRefresh = pullingRef.current && crossedThresholdRef.current
      startRef.current = null
      pullingRef.current = false
      crossedThresholdRef.current = false

      if (shouldRefresh) {
        setRefreshing(true)
        setPullDistance(48)
        router.refresh()
        window.setTimeout(() => {
          setRefreshing(false)
          setPullDistance(0)
        }, 700)
      } else {
        setPullDistance(0)
      }
    }

    window.addEventListener("touchstart", onTouchStart, { passive: true })
    window.addEventListener("touchmove", onTouchMove, { passive: true })
    window.addEventListener("touchend", onTouchEnd, { passive: true })
    window.addEventListener("touchcancel", onTouchEnd, { passive: true })
    return () => {
      window.removeEventListener("touchstart", onTouchStart)
      window.removeEventListener("touchmove", onTouchMove)
      window.removeEventListener("touchend", onTouchEnd)
      window.removeEventListener("touchcancel", onTouchEnd)
    }
  }, [refreshing, router])

  if (pullDistance <= 0 && !refreshing) return null

  const ready = pullDistance >= THRESHOLD || refreshing

  return (
    <div
      aria-live="polite"
      className="fixed left-1/2 top-3 z-[450] -translate-x-1/2 md:hidden pointer-events-none transition-transform duration-150"
      style={{ transform: `translate(-50%, ${Math.max(0, pullDistance - 18)}px)` }}
    >
      <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 backdrop-blur-md px-3 py-1.5 shadow-md text-[11px] font-semibold text-slate-700">
        <RefreshCw
          className={`w-3.5 h-3.5 text-[#fc2779] ${
            refreshing ? "animate-spin" : ready ? "rotate-180 transition-transform" : "transition-transform"
          }`}
        />
        <span>{refreshing ? "Refreshing…" : ready ? "Release to refresh" : "Pull to refresh"}</span>
      </div>
    </div>
  )
}
