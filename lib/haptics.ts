import { Capacitor } from "@capacitor/core"

export function hapticLight() {
  if (typeof window === "undefined") return
  try {
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Haptics")) {
      void import("@capacitor/haptics")
        .then(({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Light }))
        .catch(() => {})
      return
    }
    if (typeof window.navigator?.vibrate === "function") {
      window.navigator.vibrate(10)
    }
  } catch { /* ignore unsupported environments */ }
}

export function hapticSuccess() {
  if (typeof window === "undefined") return
  try {
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Haptics")) {
      void import("@capacitor/haptics")
        .then(({ Haptics, NotificationType }) => Haptics.notification({ type: NotificationType.Success }))
        .catch(() => {})
      return
    }
    if (typeof window.navigator?.vibrate === "function") {
      window.navigator.vibrate([12, 24, 12])
    }
  } catch { /* ignore unsupported environments */ }
}
