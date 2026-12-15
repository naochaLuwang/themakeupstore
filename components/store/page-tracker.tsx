"use client"

import { useEffect, useRef } from "react"
import { usePathname } from "next/navigation"
import { logPageView } from "@/app/actions/traffic"

function getOrCreateSessionId(): string {
  const key = "tmk_session_id"
  try {
    let id = window.localStorage.getItem(key)
    if (!id) {
      id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      window.localStorage.setItem(key, id)
    }
    return id
  } catch {
    return `ephemeral-${Date.now()}`
  }
}

export function PageTracker() {
  const pathname = usePathname()
  const lastPath = useRef("")

  useEffect(() => {
    if (pathname === lastPath.current) return
    lastPath.current = pathname

    const sessionId = getOrCreateSessionId()
    const device = navigator.userAgent || "unknown"

    Promise.resolve(logPageView(sessionId, pathname, device)).catch(() => {})
  }, [pathname])

  return null
}
