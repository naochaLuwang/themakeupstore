'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireAdmin } from '@/lib/admin'
import { createAdminClient } from '@/utils/supabase/admin'
import { WALLET_SOURCES } from '@/lib/wallet'

const PAGE_SIZE = 25

export interface AdminWalletLedgerEntry {
  id: string
  user_id: string
  customer_name: string | null
  customer_email: string | null
  customer_phone: string | null
  kind: 'credit' | 'debit'
  source: string
  amount: number
  balance_before: number
  balance_after: number
  reference_type: string | null
  reference_id: string | null
  note: string | null
  actor_id: string | null
  actor_name: string | null
  created_at: string
}

export interface AdminWalletHolder {
  user_id: string
  balance: number
  updated_at: string
  full_name: string | null
  email: string | null
  phone: string | null
}

export interface AdminWalletLedgerReport {
  summary: {
    totalLiability: number
    fundedAccounts: number
    loadedTotal: number
    refundedTotal: number
    spentTotal: number
  }
  topHolders: AdminWalletHolder[]
  entries: AdminWalletLedgerEntry[]
  total: number
  page: number
  totalPages: number
  filters: {
    q: string
    source: string
    kind: string
  }
}

export interface WalletAdjustmentReceipt {
  id: string
  user_id: string
  kind: 'credit' | 'debit'
  source: string
  amount: number
  balance_before: number
  balance_after: number
  note: string
  created_at: string
  already_processed: boolean
}

const adjustSchema = z.object({
  requestId: z.string().uuid(),
  userId: z.string().uuid(),
  kind: z.enum(['credit', 'debit']),
  amount: z
    .number()
    .finite()
    .positive()
    .max(25000)
    .refine((n) => Math.round(n * 100) === n * 100, {
      message: 'Amount can have at most 2 decimal places',
    }),
  note: z.string().trim().min(3).max(300),
})

function safeFilterTerm(raw: string): string {
  return raw
    .trim()
    .slice(0, 80)
    .replace(/[%_,().\\]/g, ' ')
    .trim()
}

export async function getAdminWalletLedger(rawParams: {
  q?: string
  source?: string
  kind?: string
  page?: string | number
} = {}): Promise<AdminWalletLedgerReport> {
  await requireAdmin()
  const db = await createAdminClient()

  const q = (rawParams.q || '').trim()
  const source =
    rawParams.source && (WALLET_SOURCES as readonly string[]).includes(rawParams.source)
      ? rawParams.source
      : 'all'
  const kind = rawParams.kind === 'credit' || rawParams.kind === 'debit' ? rawParams.kind : 'all'
  const parsedPage = Number.parseInt(String(rawParams.page || '1'), 10)
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1

  const [accountsRes, totalsRes, topHoldersRes] = await Promise.all([
    db.from('wallet_accounts').select('balance').gt('balance', 0),
    db.from('wallet_transactions').select('kind, source, amount').limit(10000),
    db
      .from('wallet_accounts')
      .select('user_id, balance, updated_at')
      .gt('balance', 0)
      .order('balance', { ascending: false })
      .limit(8),
  ])

  const activeBalances = accountsRes.data || []
  const totalLiability = activeBalances.reduce((sum, row) => sum + Number(row.balance || 0), 0)
  const fundedAccounts = activeBalances.length

  let loadedTotal = 0
  let refundedTotal = 0
  let spentTotal = 0
  for (const row of totalsRes.data || []) {
    const amt = Number(row.amount || 0)
    if (row.source === 'topup' || row.source === 'gift_card_claim') loadedTotal += amt
    else if (
      row.source === 'order_refund' ||
      row.source === 'order_edit_refund' ||
      row.source === 'order_cancel_restore'
    ) {
      refundedTotal += amt
    } else if (row.source === 'order_payment') {
      spentTotal += amt
    }
  }

  let matchedUserIds: string[] = []
  const cleanSearch = safeFilterTerm(q)
  if (cleanSearch) {
    const { data: matchingProfiles } = await db
      .from('profiles')
      .select('id')
      .or(
        `full_name.ilike.%${cleanSearch}%,email.ilike.%${cleanSearch}%,phone.ilike.%${cleanSearch}%`
      )
      .limit(100)
    matchedUserIds = (matchingProfiles || []).map((p) => p.id)
  }

  let txQuery = db
    .from('wallet_transactions')
    .select(
      'id, user_id, kind, source, amount, balance_before, balance_after, reference_type, reference_id, note, actor_id, created_at',
      { count: 'exact' }
    )

  if (source !== 'all') txQuery = txQuery.eq('source', source)
  if (kind !== 'all') txQuery = txQuery.eq('kind', kind)
  if (cleanSearch) {
    const searchClauses = [`note.ilike.%${cleanSearch}%`, `reference_id.ilike.%${cleanSearch}%`]
    if (matchedUserIds.length > 0) {
      searchClauses.push(`user_id.in.(${matchedUserIds.join(',')})`)
    }
    txQuery = txQuery.or(searchClauses.join(','))
  }

  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1
  const { data: txRows, count } = await txQuery
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to)

  const rawEntries = txRows || []
  const holderRows = topHoldersRes.data || []

  const profileIds = Array.from(
    new Set(
      [
        ...rawEntries.map((r) => r.user_id),
        ...rawEntries.map((r) => r.actor_id),
        ...holderRows.map((h) => h.user_id),
      ].filter((id): id is string => Boolean(id))
    )
  )

  const profileMap = new Map<
    string,
    { full_name: string | null; email: string | null; phone: string | null }
  >()
  if (profileIds.length > 0) {
    const { data: profiles } = await db
      .from('profiles')
      .select('id, full_name, email, phone')
      .in('id', profileIds)
    for (const p of profiles || []) {
      profileMap.set(p.id, {
        full_name: p.full_name,
        email: p.email,
        phone: p.phone,
      })
    }
  }

  const total = count ?? rawEntries.length
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return {
    summary: {
      totalLiability: Math.round(totalLiability * 100) / 100,
      fundedAccounts,
      loadedTotal: Math.round(loadedTotal * 100) / 100,
      refundedTotal: Math.round(refundedTotal * 100) / 100,
      spentTotal: Math.round(spentTotal * 100) / 100,
    },
    topHolders: holderRows.map((h) => {
      const p = profileMap.get(h.user_id)
      return {
        user_id: h.user_id,
        balance: Number(h.balance || 0),
        updated_at: h.updated_at,
        full_name: p?.full_name || null,
        email: p?.email || null,
        phone: p?.phone || null,
      }
    }),
    entries: rawEntries.map((r) => {
      const customer = profileMap.get(r.user_id)
      const actor = r.actor_id ? profileMap.get(r.actor_id) : undefined
      return {
        id: r.id,
        user_id: r.user_id,
        customer_name: customer?.full_name || null,
        customer_email: customer?.email || null,
        customer_phone: customer?.phone || null,
        kind: r.kind as 'credit' | 'debit',
        source: r.source,
        amount: Number(r.amount || 0),
        balance_before: Number(r.balance_before || 0),
        balance_after: Number(r.balance_after || 0),
        reference_type: r.reference_type,
        reference_id: r.reference_id,
        note: r.note,
        actor_id: r.actor_id,
        actor_name: actor?.full_name || null,
        created_at: r.created_at,
      }
    }),
    total,
    page: Math.min(page, totalPages),
    totalPages,
    filters: { q, source, kind },
  }
}

export async function adjustCustomerWalletBalance(input: {
  requestId: string
  userId: string
  kind: 'credit' | 'debit'
  amount: number
  note: string
}): Promise<
  | { success: true; receipt: WalletAdjustmentReceipt }
  | { success: false; message: string; uncertain?: boolean }
> {
  const { user } = await requireAdmin()
  const parsed = adjustSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message || 'Check the adjustment amount and note.',
    }
  }

  const db = await createAdminClient()
  const { data, error } = await db.rpc('admin_adjust_wallet_balance', {
    p_request_id: parsed.data.requestId,
    p_user_id: parsed.data.userId,
    p_actor: user.id,
    p_kind: parsed.data.kind,
    p_amount: parsed.data.amount,
    p_note: parsed.data.note,
  })

  if (error || !data) {
    return {
      success: false,
      message: error?.message || 'Could not apply M Wallet adjustment.',
      uncertain: !error?.message,
    }
  }

  const raw = data as Record<string, unknown>
  revalidatePath('/admin/wallet')
  revalidatePath(`/admin/customers/${parsed.data.userId}`)
  revalidatePath('/wallet')
  revalidatePath('/profile')
  revalidatePath('/checkout')

  return {
    success: true,
    receipt: {
      id: String(raw.id),
      user_id: String(raw.user_id),
      kind: raw.kind === 'debit' ? 'debit' : 'credit',
      source: String(raw.source || 'admin_adjustment'),
      amount: Number(raw.amount || 0),
      balance_before: Number(raw.balance_before || 0),
      balance_after: Number(raw.balance_after || 0),
      note: String(raw.note || ''),
      created_at: String(raw.created_at || new Date().toISOString()),
      already_processed: Boolean(raw.already_processed),
    },
  }
}
