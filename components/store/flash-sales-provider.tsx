'use client'
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useCart } from '@/components/store/use-cart'
import { useFlashSaleClock } from '@/hooks/use-flash-sale-clock'
import type { FlashSaleRow } from '@/lib/flash-sale-helper'
import type { LoyaltyTier } from '@/lib/loyalty-tiers'
const emptySales: FlashSaleRow[] = []
const categoryMap = new Map<string, string[]>()
const FlashSalesContext = createContext<{ sales: FlashSaleRow[]; categoryMap: Map<string, string[]>; now: number; loaded: boolean; userTier: LoyaltyTier | null }>({
  sales: emptySales,
  categoryMap,
  now: 0,
  loaded: false,
  userTier: null,
})
export function FlashSalesProvider({ children }: { children: ReactNode }) {
  const catalog = useCart(s => s.offerCatalog)
  const sales = catalog?.flashSales || emptySales
  const userTier = catalog?.userTier ?? null
  const now = useFlashSaleClock(sales, userTier)
  const value = useMemo(() => ({ sales, categoryMap, now, loaded: !!catalog?.flashSales, userTier }), [sales, now, catalog?.flashSales, userTier])
  return <FlashSalesContext.Provider value={value}>{children}</FlashSalesContext.Provider>
}
export function useFlashSales() { return useContext(FlashSalesContext) }
