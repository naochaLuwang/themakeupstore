const LOCKED_VIEWPORT_TOKENS = ['maximum-scale=1', 'minimum-scale=1', 'user-scalable=no'] as const

/**
 * Locks viewport scale and browser multi-touch/gesture zoom while running
 * inside a native Capacitor WebView, restoring the original viewport on cleanup.
 */
export function lockCapacitorViewportZoom(): () => void {
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
  const originalContent = viewport?.content

  if (viewport) {
    const baseParts = viewport.content
      .split(',')
      .map((part) => part.trim())
      .filter(
        (part) =>
          Boolean(part) &&
          !/^(maximum-scale|minimum-scale|user-scalable)\s*=/i.test(part)
      )
    viewport.content = [...baseParts, ...LOCKED_VIEWPORT_TOKENS].join(',')
  }

  const blockMultiTouch = (event: TouchEvent) => {
    if (event.touches.length > 1) {
      event.preventDefault()
    }
  }

  const blockGesture = (event: Event) => {
    event.preventDefault()
  }

  document.addEventListener('touchstart', blockMultiTouch, { passive: false })
  document.addEventListener('touchmove', blockMultiTouch, { passive: false })
  document.addEventListener('gesturestart', blockGesture, { passive: false })
  document.addEventListener('gesturechange', blockGesture, { passive: false })
  document.addEventListener('gestureend', blockGesture, { passive: false })

  return () => {
    document.removeEventListener('touchstart', blockMultiTouch)
    document.removeEventListener('touchmove', blockMultiTouch)
    document.removeEventListener('gesturestart', blockGesture)
    document.removeEventListener('gesturechange', blockGesture)
    document.removeEventListener('gestureend', blockGesture)
    if (viewport && originalContent !== undefined) {
      viewport.content = originalContent
    }
  }
}
