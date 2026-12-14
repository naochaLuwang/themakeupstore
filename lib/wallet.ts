export const WALLET_SOURCES = [
  'topup',
  'gift_card_claim',
  'order_payment',
  'order_cancel_restore',
  'order_refund',
  'order_edit_refund',
  'admin_adjustment',
] as const

export type WalletSource = (typeof WALLET_SOURCES)[number]

export const WALLET_SOURCE_META: Record<
  WalletSource,
  { label: string; badgeClass: string }
> = {
  topup: {
    label: 'Added Money',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  gift_card_claim: {
    label: 'Gift Card Claim',
    badgeClass: 'border-pink-200 bg-pink-50 text-pink-700',
  },
  order_payment: {
    label: 'Order Spend',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
  },
  order_cancel_restore: {
    label: 'Cancel Restore',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-700',
  },
  order_refund: {
    label: 'Order Refund',
    badgeClass: 'border-teal-200 bg-teal-50 text-teal-700',
  },
  order_edit_refund: {
    label: 'Order Edit Refund',
    badgeClass: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  },
  admin_adjustment: {
    label: 'Admin Adjustment',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
}

export function walletSourceLabel(source: string): string {
  return (WALLET_SOURCE_META as Record<string, { label: string }>)[source]?.label || source.replaceAll('_', ' ')
}

export function walletSourceBadgeClass(source: string): string {
  return (
    (WALLET_SOURCE_META as Record<string, { badgeClass: string }>)[source]?.badgeClass ||
    'border-slate-200 bg-slate-50 text-slate-600'
  )
}

export function formatWalletMoney(amount: number): string {
  const n = Number(amount || 0)
  const safe = n === 0 ? 0 : Math.round(n * 100) / 100
  return `₹${safe.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}

export function adminWalletHref(
  params: { q?: string; source?: string; kind?: string },
  page = 1
): string {
  const sp = new URLSearchParams()
  if (params.q?.trim()) sp.set('q', params.q.trim())
  if (params.source && params.source !== 'all') sp.set('source', params.source)
  if (params.kind && params.kind !== 'all') sp.set('kind', params.kind)
  if (page > 1) sp.set('page', String(page))
  const qs = sp.toString()
  return qs ? `/admin/wallet?${qs}` : '/admin/wallet'
}
