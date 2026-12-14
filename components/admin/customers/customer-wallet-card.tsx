'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowUpRight, Loader2, MinusCircle, PlusCircle, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { adjustCustomerWalletBalance, type WalletAdjustmentReceipt } from '@/app/actions/admin-wallet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatWalletMoney, walletSourceBadgeClass, walletSourceLabel } from '@/lib/wallet'

export interface CustomerWalletTransaction {
  id: string
  kind: 'credit' | 'debit'
  source: string
  amount: number
  balance_before: number
  balance_after: number
  reference_type: string | null
  reference_id: string | null
  note: string | null
  created_at: string
}

export function CustomerWalletCard({
  userId,
  customerName,
  balance,
  transactions,
}: {
  userId: string
  customerName: string
  balance: number
  transactions: CustomerWalletTransaction[]
}) {
  const router = useRouter()
  const [kind, setKind] = useState<'credit' | 'debit'>('credit')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [review, setReview] = useState<{
    requestId: string
    kind: 'credit' | 'debit'
    amount: number
    note: string
  } | null>(null)
  const [pending, setPending] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<WalletAdjustmentReceipt | null>(null)
  const inFlight = useRef(false)

  const liveBalance = receipt ? receipt.balance_after : balance

  function handlePrepare(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const numeric = Math.round(Number(amount) * 100) / 100
    const trimmedNote = note.trim()

    if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 25000) {
      setError('Enter a valid amount between ₹0.01 and ₹25,000.')
      return
    }
    if (kind === 'debit' && numeric > liveBalance) {
      setError(`Cannot debit more than the available M Wallet balance (${formatWalletMoney(liveBalance)}).`)
      return
    }
    if (kind === 'credit' && liveBalance + numeric > 50000) {
      setError('Manual credits cannot raise M Wallet balance above ₹50,000.')
      return
    }
    if (trimmedNote.length < 3) {
      setError('Enter an audit note (at least 3 characters).')
      return
    }

    setReview({
      requestId: crypto.randomUUID(),
      kind,
      amount: numeric,
      note: trimmedNote,
    })
  }

  async function handleConfirm() {
    if (!review || inFlight.current) return
    inFlight.current = true
    setPending(true)
    setError('')
    try {
      const res = await adjustCustomerWalletBalance({
        requestId: review.requestId,
        userId,
        kind: review.kind,
        amount: review.amount,
        note: review.note,
      })
      if (!res.success) {
        setError(res.message)
        setUncertain(Boolean(res.uncertain))
        if (!res.uncertain) setReview(null)
        return
      }
      setReceipt(res.receipt)
      setReview(null)
      setUncertain(false)
      setAmount('')
      setNote('')
      toast.success(
        `${res.receipt.kind === 'credit' ? 'Credited' : 'Debited'} ${formatWalletMoney(res.receipt.amount)} ${res.receipt.kind === 'credit' ? 'to' : 'from'} M Wallet`
      )
      router.refresh()
    } catch {
      setUncertain(true)
      setError('Could not confirm wallet adjustment. Retry this same request safely.')
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return (
    <section
      aria-label="Customer M Wallet"
      className="rounded-2xl border bg-white p-6 shadow-sm space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="h-10 w-10 rounded-xl bg-pink-50 text-pink-600 inline-flex items-center justify-center">
            <Wallet className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">M Wallet</h2>
            <p className="text-xs text-slate-500">
              Current balance:{' '}
              <span className="font-bold text-slate-900 tabular-nums">{formatWalletMoney(liveBalance)}</span>
            </p>
          </div>
        </div>
        <Link
          href={`/admin/wallet?q=${encodeURIComponent(customerName || userId)}`}
          className="rounded-xl h-9 px-3 border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
        >
          Full Ledger
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Manual Credit / Debit Control */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
              Manual Credit / Debit
            </h3>
            {receipt && (
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="text-xs font-semibold text-pink-700 hover:underline"
              >
                New adjustment
              </button>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}

          {receipt ? (
            <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-xs">
              <p className="font-bold text-emerald-900">
                {receipt.kind === 'credit' ? 'Credited' : 'Debited'} {formatWalletMoney(receipt.amount)}
              </p>
              <p className="text-emerald-800">
                New balance: <strong className="tabular-nums">{formatWalletMoney(receipt.balance_after)}</strong>
              </p>
              <p className="text-emerald-700 break-words">Note: {receipt.note}</p>
              <p className="font-mono text-[11px] text-emerald-700/80 break-all">Tx ID: {receipt.id}</p>
            </div>
          ) : review ? (
            <div className="space-y-3 text-sm">
              <p className="font-semibold text-slate-900">
                Confirm {review.kind === 'credit' ? 'Credit' : 'Debit'} for {customerName}
              </p>
              <dl className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Current Balance</dt>
                  <dd className="tabular-nums font-medium">{formatWalletMoney(liveBalance)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">{review.kind === 'credit' ? 'Credit Amount' : 'Debit Amount'}</dt>
                  <dd className={`tabular-nums font-bold ${review.kind === 'credit' ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {review.kind === 'credit' ? '+' : '−'}
                    {formatWalletMoney(review.amount)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-2">
                  <dt className="font-semibold text-slate-900">Balance After</dt>
                  <dd className="tabular-nums font-bold text-slate-900">
                    {formatWalletMoney(
                      review.kind === 'credit'
                        ? Math.round((liveBalance + review.amount) * 100) / 100
                        : Math.round((liveBalance - review.amount) * 100) / 100
                    )}
                  </dd>
                </div>
              </dl>
              <p className="rounded-xl bg-white border border-slate-200 p-2.5 text-xs text-slate-600 break-words">
                Note: {review.note}
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  disabled={pending}
                  onClick={handleConfirm}
                  className="flex-1 rounded-xl bg-pink-700 hover:bg-pink-800 text-white text-xs font-semibold"
                >
                  {pending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : uncertain ? (
                    'Retry Same Request'
                  ) : (
                    `Confirm ${review.kind === 'credit' ? 'Credit' : 'Debit'}`
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending || uncertain}
                  onClick={() => {
                    setReview(null)
                    setError('')
                  }}
                  className="rounded-xl text-xs"
                >
                  Edit
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePrepare} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setKind('credit')}
                  className={`h-9 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    kind === 'credit'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  Credit ₹
                </button>
                <button
                  type="button"
                  onClick={() => setKind('debit')}
                  className={`h-9 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    kind === 'debit'
                      ? 'border-rose-300 bg-rose-50 text-rose-700'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <MinusCircle className="h-3.5 w-3.5" />
                  Debit ₹
                </button>
              </div>
              <div>
                <label htmlFor="wallet-adjust-amount" className="text-xs font-medium text-slate-600 block mb-1">
                  Amount (₹)
                </label>
                <Input
                  id="wallet-adjust-amount"
                  type="number"
                  min="0.01"
                  max="25000"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g. 250"
                  className="h-10 rounded-xl bg-white"
                />
              </div>
              <div>
                <label htmlFor="wallet-adjust-note" className="text-xs font-medium text-slate-600 block mb-1">
                  Audit Note (required)
                </label>
                <Input
                  id="wallet-adjust-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={300}
                  placeholder="e.g. Goodwill credit for delayed parcel"
                  className="h-10 rounded-xl bg-white"
                />
              </div>
              <Button
                type="submit"
                className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                Review {kind === 'credit' ? 'Credit' : 'Debit'}
              </Button>
            </form>
          )}
        </div>

        {/* Recent Wallet Activity */}
        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Recent Wallet Transactions
          </h3>
          {transactions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
              No M Wallet activity for this customer yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 max-h-72 overflow-y-auto">
              {transactions.map((tx) => (
                <div key={tx.id} className="p-3 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${walletSourceBadgeClass(tx.source)}`}
                      >
                        {walletSourceLabel(tx.source)}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {new Date(tx.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          timeZone: 'Asia/Kolkata',
                        })}
                      </span>
                    </div>
                    {tx.note && <p className="text-slate-700 break-words">{tx.note}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`font-bold tabular-nums ${tx.kind === 'credit' ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {tx.kind === 'credit' ? '+' : '−'}
                      {formatWalletMoney(tx.amount)}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      Bal {formatWalletMoney(tx.balance_after)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
