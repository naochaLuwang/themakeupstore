'use client'
import { useEffect, useReducer } from 'react'
import { flashSaleBoundaries, type FlashSaleRow } from '@/lib/flash-sale-helper'
import type { LoyaltyTier } from '@/lib/loyalty-tiers'
// Re-render at sale boundaries; identical schedules share a stable effect dependency.
export function useFlashSaleClock(sales: Pick<FlashSaleRow, 'starts_at' | 'ends_at' | 'early_access_config'>[], userTier?: LoyaltyTier | null) {
  const [now, tick] = useReducer((_previous: number, next: number) => next, 0, Date.now)
  const boundaryKey = sales.map((s) => `${s.starts_at}|${s.ends_at}|${s.early_access_config?.gold_hours ?? 0}|${s.early_access_config?.silver_hours ?? 0}`).join(';') + `:${userTier || ''}`
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      clearTimeout(timer)
      const time = Date.now()
      const boundaries = flashSaleBoundaries(sales, userTier).filter(t => t > time)
      timer = setTimeout(update, Math.max(1, Math.min(30_000, ...boundaries.map(t => t - time))))
    }
    const update = () => { tick(Date.now()); schedule() }
    timer = setTimeout(update, 0)
    window.addEventListener('focus', update)
    return () => { clearTimeout(timer); window.removeEventListener('focus', update) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundaryKey])
  return now
}
