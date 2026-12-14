'use server'

import { randomBytes, randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin'
import { createAdminClient } from '@/utils/supabase/admin'
import type { WalletTransactionRow } from '@/app/actions/wallet'

export interface MockGiftCardSummary {
  id: string
  code: string
  original_balance: number
  remaining_balance: number
  status: string
  created_at: string
}

export interface AdminWalletSandboxState {
  adminUserId: string
  adminName: string
  balance: number
  transactions: WalletTransactionRow[]
  mockGiftCards: MockGiftCardSummary[]
}

function revalidateWalletPaths(userId: string) {
  revalidatePath('/admin/wallet')
  revalidatePath('/admin/wallet/test')
  revalidatePath(`/admin/customers/${userId}`)
  revalidatePath('/wallet')
  revalidatePath('/profile')
  revalidatePath('/checkout')
}

export async function getAdminWalletSandboxState(): Promise<AdminWalletSandboxState> {
  const { user } = await requireAdmin()
  const db = await createAdminClient()

  const [profileRes, acctRes, txRes, gcRes] = await Promise.all([
    db.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
    db.from('wallet_accounts').select('balance').eq('user_id', user.id).maybeSingle(),
    db
      .from('wallet_transactions')
      .select('id, kind, source, amount, balance_before, balance_after, reference_type, reference_id, note, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(15),
    db
      .from('gift_cards')
      .select('id, code, original_balance, remaining_balance, status, created_at')
      .eq('purchased_by', user.id)
      .ilike('code', 'GC-MOCK-%')
      .order('created_at', { ascending: false })
      .limit(8),
  ])

  return {
    adminUserId: user.id,
    adminName: profileRes.data?.full_name || user.email || 'Admin',
    balance: Number(acctRes.data?.balance || 0),
    transactions: (txRes.data || []).map((t) => ({
      id: String(t.id),
      kind: t.kind === 'debit' ? 'debit' : 'credit',
      source: String(t.source),
      amount: Number(t.amount || 0),
      balance_before: Number(t.balance_before || 0),
      balance_after: Number(t.balance_after || 0),
      reference_type: (t.reference_type as string | null) ?? null,
      reference_id: (t.reference_id as string | null) ?? null,
      note: (t.note as string | null) ?? null,
      created_at: String(t.created_at),
    })),
    mockGiftCards: (gcRes.data || []).map((g) => ({
      id: String(g.id),
      code: String(g.code),
      original_balance: Number(g.original_balance || 0),
      remaining_balance: Number(g.remaining_balance || 0),
      status: String(g.status || 'active'),
      created_at: String(g.created_at),
    })),
  }
}

export async function mockWalletTopup(rawAmount: number) {
  const { user } = await requireAdmin()
  const amount = Number(rawAmount)
  if (!Number.isSafeInteger(amount) || amount < 100 || amount > 25000) {
    return { success: false as const, message: 'Enter a whole rupee amount between ₹100 and ₹25,000.' }
  }

  const db = await createAdminClient()
  const topupId = randomUUID()
  const mockOrderId = `mock_order_${topupId.replace(/-/g, '').slice(0, 18)}`
  const mockPaymentId = `mock_pay_${topupId.replace(/-/g, '').slice(0, 18)}`

  const { error: insertErr } = await db.from('wallet_topups').insert({
    id: topupId,
    user_id: user.id,
    amount,
    currency: 'INR',
    provider_order_id: mockOrderId,
  })
  if (insertErr) {
    return { success: false as const, message: insertErr.message }
  }

  const { data, error: rpcErr } = await db.rpc('activate_paid_wallet_topup', {
    p_topup_id: topupId,
    p_user_id: user.id,
    p_payment_id: mockPaymentId,
  })

  if (rpcErr || !data) {
    return { success: false as const, message: rpcErr?.message || 'Mock top-up failed.' }
  }

  revalidateWalletPaths(user.id)
  return {
    success: true as const,
    amount: Number(data.amount || amount),
    balance: Number(data.balance || 0),
    paymentId: mockPaymentId,
  }
}

export async function createMockGiftCard(rawAmount: number) {
  const { user } = await requireAdmin()
  const amount = Math.round(Number(rawAmount) * 100) / 100
  if (!Number.isFinite(amount) || amount < 50 || amount > 25000) {
    return { success: false as const, message: 'Enter a mock gift card amount between ₹50 and ₹25,000.' }
  }

  const suffix = randomBytes(3).toString('hex').toUpperCase()
  const code = `GC-MOCK-${suffix}`
  const db = await createAdminClient()

  const { error } = await db.from('gift_cards').insert({
    code,
    original_balance: amount,
    remaining_balance: amount,
    currency: 'INR',
    purchased_by: user.id,
    recipient_name: 'Admin Sandbox',
    message: 'Admin M Wallet mock gift card',
    status: 'active',
  })

  if (error) {
    return { success: false as const, message: error.message }
  }

  revalidatePath('/admin/wallet/test')
  return {
    success: true as const,
    code,
    amount,
    claimUrl: `/wallet?claim=${encodeURIComponent(code)}`,
  }
}

export async function claimMockGiftCardNow(code: string) {
  const { user } = await requireAdmin()
  const cleanCode = String(code || '').trim().toUpperCase()
  if (!cleanCode.startsWith('GC-MOCK-')) {
    return { success: false as const, message: 'Only GC-MOCK-* cards can be claimed from the sandbox.' }
  }

  const db = await createAdminClient()
  const { data, error } = await db.rpc('claim_gift_card_to_wallet', {
    p_user_id: user.id,
    p_code: cleanCode,
  })

  if (error || !data) {
    return { success: false as const, message: error?.message || 'Could not claim mock gift card.' }
  }

  revalidateWalletPaths(user.id)
  return {
    success: true as const,
    code: String(data.code || cleanCode),
    amount: Number(data.amount || 0),
    balance: Number(data.balance || 0),
  }
}

export async function mockWalletFlowEvent(input: {
  kind: 'credit' | 'debit'
  amount: number
  scenario: 'checkout_spend' | 'instant_refund'
}) {
  const { user } = await requireAdmin()
  const amount = Math.round(Number(input.amount) * 100) / 100
  if (!Number.isFinite(amount) || amount <= 0 || amount > 25000) {
    return { success: false as const, message: 'Mock event amount must be between ₹0.01 and ₹25,000.' }
  }

  const note =
    input.scenario === 'checkout_spend'
      ? '[MOCK TEST] Simulated M Cash checkout spend'
      : '[MOCK TEST] Simulated instant refund to M Wallet'

  const db = await createAdminClient()
  const { data, error } = await db.rpc('admin_adjust_wallet_balance', {
    p_request_id: randomUUID(),
    p_user_id: user.id,
    p_actor: user.id,
    p_kind: input.kind,
    p_amount: amount,
    p_note: note,
  })

  if (error || !data) {
    return { success: false as const, message: error?.message || 'Mock simulation failed.' }
  }

  revalidateWalletPaths(user.id)
  return {
    success: true as const,
    amount: Number(data.amount || amount),
    balanceAfter: Number(data.balance_after || 0),
    note,
  }
}

export async function resetMySandboxWallet() {
  const { user } = await requireAdmin()
  const db = await createAdminClient()

  const { data: acct } = await db
    .from('wallet_accounts')
    .select('balance')
    .eq('user_id', user.id)
    .maybeSingle()

  let balance = Number(acct?.balance || 0)
  while (balance > 0) {
    const step = Math.min(balance, 25000)
    const { data, error } = await db.rpc('admin_adjust_wallet_balance', {
      p_request_id: randomUUID(),
      p_user_id: user.id,
      p_actor: user.id,
      p_kind: 'debit',
      p_amount: step,
      p_note: '[MOCK TEST] Sandbox balance reset to ₹0',
    })
    if (error || !data) {
      return { success: false as const, message: error?.message || 'Failed to reset sandbox balance.' }
    }
    balance = Number(data.balance_after || 0)
  }

  await db
    .from('gift_cards')
    .update({ status: 'disabled' })
    .eq('purchased_by', user.id)
    .eq('status', 'active')
    .ilike('code', 'GC-MOCK-%')

  revalidateWalletPaths(user.id)
  return { success: true as const, balance: 0 }
}
