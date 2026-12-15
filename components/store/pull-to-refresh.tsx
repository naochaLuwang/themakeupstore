"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { RefreshCw } from "lucide-react"
import { hapticLight } from "@/lib/haptics"
import { refreshPromotions } from "@/lib/promotion-client"

const DEADZONE = 24
const THRESHOLD = 58
const MAX_PULL = 96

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

export function PullToRefresh({
  onReload,
}: {
  onReload?: () => void
} = {}) {
  const router = useRouter()
  const pathname = usePathname()
  const [pullDistance, setPullDistance] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const refreshingRef = useRef(false)
  const pathnameRef = useRef(pathname)
  const onReloadRef = useRef(onReload)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const crossedThresholdRef = useRef(false)
  const pullingRef = useRef(false)

  useEffect(() => {
    pathnameRef.current = pathname
  }, [pathname])

  useEffect(() => {
    onReloadRef.current = onReload
  }, [onReload])

  useEffect(() => {
    const canStartPull = (target: EventTarget | null) => {
      if (refreshingRef.current) return false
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
      if (!startRef.current || e.touches.length !== 1 || refreshingRef.current) return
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

      const damped = Math.min(MAX_PULL, Math.round((dy - DEADZONE) * 0.48))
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
        refreshingRef.current = true
        setRefreshing(true)
        setPullDistance(48)
        refreshPromotions()
        window.dispatchEvent(new CustomEvent("store:pull-refresh"))
        router.refresh()

        const isCheckout = pathnameRef.current?.startsWith("/checkout")
        if (!isCheckout) {
          window.setTimeout(() => {
            try {
              if (onReloadRef.current) {
                onReloadRef.current()
              } else {
                window.location.reload()
              }
            } catch {
              /* Ignore non-mocked reload errors in tests */
            }
          }, 150)
        }

        window.setTimeout(() => {
          refreshingRef.current = false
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
  }, [router])

  if (pullDistance <= 0 && !refreshing) return null

  const ready = pullDistance >= THRESHOLD || refreshing

  return (
    <div
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[450] flex justify-center md:hidden pointer-events-none"
      style={{ paddingTop: "calc(var(--safe-area-inset-top, env(safe-area-inset-top, 0px)) + 12px)" }}
    >
      <div
        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 backdrop-blur-md px-3.5 py-1.5 shadow-md text-[11px] font-semibold text-slate-700 transition-transform duration-150"
        style={{ transform: `translateY(${refreshing ? 8 : Math.min(24, Math.max(0, pullDistance - 24))}px)` }}
      >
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
