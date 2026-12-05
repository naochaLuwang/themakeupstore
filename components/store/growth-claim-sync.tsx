"use client"

import { useEffect, useRef } from "react"
import { Capacitor } from "@capacitor/core"
import { toast } from "sonner"
import { claimGrowthWelcomeAndReferral } from "@/app/actions/growth-rewards"
import { PENDING_REFERRAL_STORAGE_KEY } from "@/lib/growth-rewards"
import { syncGuestWishlistToAccount } from "@/lib/guest-wishlist"
import { createClient } from "@/utils/supabase/client"

export function GrowthClaimSync({ userId }: { userId: string | null }) {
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
      if (isNativeApp) {
        try {
          const { Device } = await import("@capacitor/device")
          const info = await Device.getId()
          deviceId = info?.identifier || null
        } catch {
          deviceId = null
        }
      }

      const res = await claimGrowthWelcomeAndReferral({
        referralCode: pendingReferral,
        isNativeApp,
        deviceId,
      })

      if (cancelled || !res.ok) return

      try {
        localStorage.setItem(storageDoneKey, "1")
        if (pendingReferral) localStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY)
      } catch { /* ignore storage failures */ }

      if (res.newlyIssuedCode) {
        toast.success(`Welcome! Code ${res.newlyIssuedCode} (₹200 off on ₹999+) is ready in Invite & Earn and Checkout.`)
      }
    }

    syncGrowth().catch(() => {})
    return () => { cancelled = true }
  }, [userId])

  return null
}
