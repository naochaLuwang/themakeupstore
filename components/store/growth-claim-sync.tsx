"use client"

import { useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { Capacitor } from "@capacitor/core"
import { toast } from "sonner"
import { claimGrowthWelcomeAndReferral } from "@/app/actions/growth-rewards"
import { PENDING_REFERRAL_STORAGE_KEY } from "@/lib/growth-rewards"
import { syncGuestWishlistToAccount } from "@/lib/guest-wishlist"
import { createClient } from "@/utils/supabase/client"

export function GrowthClaimSync({ userId }: { userId: string | null }) {
  const router = useRouter()
  const attemptedRef = useRef<string | null>(null)
  const wishlistSyncedRef = useRef<string | null>(null)

  useEffect(() => {
    if (!userId || wishlistSyncedRef.current === userId) return
    wishlistSyncedRef.current = userId
    syncGuestWishlistToAccount(createClient(), userId).catch(() => {})
  }, [userId])

  useEffect(() => {
    if (!userId || attemptedRef.current === userId) return

    const storageDoneKey = `tms_growth_claimed_${userId}`
    let pendingReferral: string | null = null
    try {
      pendingReferral = localStorage.getItem(PENDING_REFERRAL_STORAGE_KEY)
      if (localStorage.getItem(storageDoneKey) && !pendingReferral) {
        attemptedRef.current = userId
        return
      }
    } catch { /* continue if localStorage is unavailable */ }

    attemptedRef.current = userId
    let cancelled = false

    async function syncGrowth() {
      const isNativeApp = Capacitor.isNativePlatform()
      let deviceId: string | null = null
      let devicePlatform: string | null = isNativeApp ? Capacitor.getPlatform() : "web"
      let deviceModel: string | null = null
      let deviceOs: string | null = null

      if (isNativeApp) {
        try {
          const { Device } = await import("@capacitor/device")
          const [idRes, infoRes] = await Promise.all([
            Device.getId().catch(() => null),
            Device.getInfo().catch(() => null),
          ])
          deviceId = idRes?.identifier || null
          if (infoRes?.platform === "ios" || infoRes?.platform === "android") {
            devicePlatform = infoRes.platform
          }
          const mfg = (infoRes?.manufacturer || "").trim()
          const model = (infoRes?.model || "").trim()
          deviceModel = mfg && model && !model.toLowerCase().startsWith(mfg.toLowerCase())
            ? `${mfg} ${model}`
            : model || mfg || null
          deviceOs = [infoRes?.operatingSystem, infoRes?.osVersion].filter(Boolean).join(" ") || null
        } catch {
          deviceId = null
        }
      } else if (typeof navigator !== "undefined") {
        const ua = navigator.userAgent || ""
        if (/iPhone|iPad|iPod/i.test(ua)) deviceOs = "iOS Web"
        else if (/Android/i.test(ua)) deviceOs = "Android Web"
        else if (/Mac OS X|Macintosh/i.test(ua)) deviceOs = "macOS Web"
        else if (/Windows/i.test(ua)) deviceOs = "Windows Web"
      }

      const res = await claimGrowthWelcomeAndReferral({
        referralCode: pendingReferral,
        isNativeApp,
        deviceId,
        devicePlatform,
        deviceModel,
        deviceOs,
      })

      if (cancelled || !res.ok) return

      try {
        localStorage.setItem(storageDoneKey, "1")
        if (pendingReferral) localStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY)
      } catch { /* ignore storage failures */ }

      if (res.newlyIssuedCode) {
        try {
          window.dispatchEvent(new CustomEvent("tms:growth-voucher-issued", { detail: { code: res.newlyIssuedCode } }))
          router.refresh()
        } catch { /* ignore */ }
        toast.success(`Welcome! Code ${res.newlyIssuedCode} (₹200 off on ₹999+) is ready in Invite & Earn and Checkout.`)
      }
    }

    syncGrowth().catch(() => {})
    return () => { cancelled = true }
  }, [userId, router])

  return null
}
