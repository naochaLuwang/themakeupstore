'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  CheckCircle2,
  ExternalLink,
  Gift,
  Loader2,
  PlusCircle,
  RotateCcw,
  ShoppingBag,
  Trash2,
  Wallet,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  claimMockGiftCardNow,
  createMockGiftCard,
  mockWalletFlowEvent,
  mockWalletTopup,
  resetMySandboxWallet,
  type AdminWalletSandboxState,
} from '@/app/actions/admin-wallet-sandbox'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatWalletMoney, walletSourceBadgeClass, walletSourceLabel } from '@/lib/wallet'

export function WalletSandboxClient({
  initialState,
}: {
  initialState: AdminWalletSandboxState
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [customTopup, setCustomTopup] = useState('1000')
  const [giftAmount, setGiftAmount] = useState('500')
  const [spendAmount, setSpendAmount] = useState('350')
  const [refundAmount, setRefundAmount] = useState('450')
  const [lastResult, setLastResult] = useState<{ ok: boolean; title: string; detail: string } | null>(null)

  const runAction = (label: string, task: () => Promise<{ ok: boolean; detail: string }>) => {
    startTransition(async () => {
      const res = await task()
      setLastResult({ ok: res.ok, title: label, detail: res.detail })
      if (res.ok) toast.success(res.detail)
      else toast.error(res.detail)
      router.refresh()
    })
  }

  return (
    <div className="space-y-6">
      {/* Live Admin Test Account Banner */}
      <section className="rounded-2xl border border-[#E7C6D5] bg-gradient-to-br from-[#fffdfb] via-[#fdf2f6] to-[#fae1eb] p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#fc2779] text-xs font-black text-white">
                M
              </span>
              <span className="rounded-full border border-[#E7C6D5] bg-white/85 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#b4687d]">
                Admin Sandbox · {initialState.adminName}
              </span>
            </div>
            <p className="pt-2 text-xs font-bold uppercase tracking-wider text-[#b4687d]">
              Your Test M Cash Balance
            </p>
            <p
              data-sandbox-balance
              className="text-3xl sm:text-4xl font-black tracking-tight tabular-nums text-slate-950"
            >
              {formatWalletMoney(initialState.balance)}
            </p>
            <p className="text-xs text-slate-600">
              Runs real wallet RPCs on your admin account only — zero real Razorpay charges and zero impact on customers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" className="rounded-xl h-10 bg-white border-slate-200 text-xs font-semibold">
              <Link href="/wallet" target="_blank">
                Open Live /wallet UI
                <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="rounded-xl h-10 bg-white border-slate-200 text-xs font-semibold">
              <Link href="/checkout" target="_blank">
                Test at /checkout
                <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() =>
                runAction('Reset Sandbox', async () => {
                  const res = await resetMySandboxWallet()
                  return res.success
                    ? { ok: true, detail: 'Sandbox M Wallet balance reset to ₹0 and mock cards disabled.' }
                    : { ok: false, detail: res.message }
                })
              }
              className="rounded-xl h-10 bg-white border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold"
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              Reset Balance to ₹0
            </Button>
          </div>
        </div>
      </section>

      {lastResult && (
        <div
          role="status"
          className={`rounded-2xl border p-4 flex items-start gap-3 text-sm ${
            lastResult.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {lastResult.ok ? (
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
          ) : (
            <XCircle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
          )}
          <div className="min-w-0">
            <p className="font-bold">{lastResult.title}</p>
            <p className="text-xs mt-0.5 break-words">{lastResult.detail}</p>
          </div>
        </div>
      )}

      {/* 2x2 Mock Controls */}
      <div className="grid gap-5 md:grid-cols-2">
        {/* 1. Mock Razorpay Top-up */}
        <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 inline-flex items-center justify-center">
              <PlusCircle className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">1. Mock Razorpay Add Money</h2>
              <p className="text-xs text-slate-500">Runs `activate_paid_wallet_topup` RPC without real payment</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {[500, 1000, 5000].map((amt) => (
              <Button
                key={amt}
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() =>
                  runAction(`Mock Top-Up +₹${amt}`, async () => {
                    const res = await mockWalletTopup(amt)
                    return res.success
                      ? { ok: true, detail: `Credited +${formatWalletMoney(res.amount)} (${res.paymentId}). Balance: ${formatWalletMoney(res.balance)}` }
                      : { ok: false, detail: res.message }
                  })
                }
                className="rounded-xl h-9 text-xs font-bold"
              >
                +{formatWalletMoney(amt)}
              </Button>
            ))}
          </div>

          <div className="flex gap-2">
            <Input
              type="number"
              min="100"
              max="25000"
              value={customTopup}
              onChange={(e) => setCustomTopup(e.target.value)}
              placeholder="Amount ₹"
              className="h-10 rounded-xl"
            />
            <Button
              type="button"
              disabled={isPending}
              onClick={() =>
                runAction('Mock Top-Up', async () => {
                  const res = await mockWalletTopup(Number(customTopup))
                  return res.success
                    ? { ok: true, detail: `Credited +${formatWalletMoney(res.amount)} (${res.paymentId}). Balance: ${formatWalletMoney(res.balance)}` }
                    : { ok: false, detail: res.message }
                })
              }
              className="rounded-xl h-10 bg-slate-900 text-white text-xs font-semibold shrink-0"
            >
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Simulate Top-Up'}
            </Button>
          </div>
        </section>

        {/* 2. Mock Gift Card -> M Wallet */}
        <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-lg bg-pink-50 text-[#fc2779] inline-flex items-center justify-center">
              <Gift className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">2. Mock Gift Card Claim</h2>
              <p className="text-xs text-slate-500">Creates a test `GC-MOCK-*` card to test `/wallet?claim=` or RPC</p>
            </div>
          </div>

          <div className="flex gap-2">
            <Input
              type="number"
              min="50"
              max="25000"
              value={giftAmount}
              onChange={(e) => setGiftAmount(e.target.value)}
              placeholder="Gift card ₹"
              className="h-10 rounded-xl"
            />
            <Button
              type="button"
              disabled={isPending}
              onClick={() =>
                runAction('Create Mock Gift Card', async () => {
                  const res = await createMockGiftCard(Number(giftAmount))
                  return res.success
                    ? { ok: true, detail: `Created ${res.code} worth ${formatWalletMoney(res.amount)}. Claim it below or via /wallet UI.` }
                    : { ok: false, detail: res.message }
                })
              }
              className="rounded-xl h-10 bg-[#fc2779] hover:bg-[#e01567] text-white text-xs font-semibold shrink-0"
            >
              Generate Test Card
            </Button>
          </div>

          {initialState.mockGiftCards.length > 0 && (
            <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
              {initialState.mockGiftCards.map((gc) => (
                <div
                  key={gc.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-slate-900">{gc.code}</p>
                    <p className="text-[11px] text-slate-500">
                      {formatWalletMoney(gc.remaining_balance)} · <span className="uppercase">{gc.status}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Link
                      href={`/wallet?claim=${encodeURIComponent(gc.code)}`}
                      target="_blank"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Open /wallet
                    </Link>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isPending}
                      onClick={() =>
                        runAction(`Claim ${gc.code}`, async () => {
                          const res = await claimMockGiftCardNow(gc.code)
                          return res.success
                            ? { ok: true, detail: `Claimed ${res.code} (+${formatWalletMoney(res.amount)}). Balance: ${formatWalletMoney(res.balance)}` }
                            : { ok: false, detail: res.message }
                        })
                      }
                      className="h-7 rounded-lg bg-slate-900 text-white text-[11px]"
                    >
                      Claim RPC
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3. Mock Checkout Spend */}
        <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-lg bg-slate-100 text-slate-700 inline-flex items-center justify-center">
              <ShoppingBag className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">3. Mock Checkout Spend</h2>
              <p className="text-xs text-slate-500">Simulates redeeming M Cash &amp; verifies insufficient-balance protection</p>
            </div>
          </div>

          <div className="flex gap-2">
            <Input
              type="number"
              min="1"
              max="25000"
              value={spendAmount}
              onChange={(e) => setSpendAmount(e.target.value)}
              placeholder="Spend ₹"
              className="h-10 rounded-xl"
            />
            <Button
              type="button"
              disabled={isPending}
              onClick={() =>
                runAction('Mock Checkout Spend', async () => {
                  const res = await mockWalletFlowEvent({
                    kind: 'debit',
                    amount: Number(spendAmount),
                    scenario: 'checkout_spend',
                  })
                  return res.success
                    ? { ok: true, detail: `Debited −${formatWalletMoney(res.amount)}. Balance: ${formatWalletMoney(res.balanceAfter)}` }
                    : { ok: false, detail: res.message }
                })
              }
              className="rounded-xl h-10 bg-slate-900 text-white text-xs font-semibold shrink-0"
            >
              Simulate Spend
            </Button>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() =>
              runAction('Test Insufficient-Balance Guard', async () => {
                const tooMuch = Math.max(100, Math.round(initialState.balance + 500))
                const res = await mockWalletFlowEvent({
                  kind: 'debit',
                  amount: tooMuch,
                  scenario: 'checkout_spend',
                })
                return res.success
                  ? { ok: false, detail: 'Unexpectedly succeeded!' }
                  : { ok: true, detail: `Guard passed cleanly: "${res.message}"` }
              })
            }
            className="w-full rounded-xl h-9 text-xs font-semibold text-slate-600"
          >
            Test Guard: Attempt Over-Balance Debit
          </Button>
        </section>

        {/* 4. Mock Instant Refund */}
        <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-lg bg-sky-50 text-sky-600 inline-flex items-center justify-center">
              <RotateCcw className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">4. Mock Instant Refund Credit</h2>
              <p className="text-xs text-slate-500">Simulates instant return/item refund crediting M Wallet</p>
            </div>
          </div>

          <div className="flex gap-2">
            <Input
              type="number"
              min="1"
              max="25000"
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              placeholder="Refund ₹"
              className="h-10 rounded-xl"
            />
            <Button
              type="button"
              disabled={isPending}
              onClick={() =>
                runAction('Mock Instant Refund', async () => {
                  const res = await mockWalletFlowEvent({
                    kind: 'credit',
                    amount: Number(refundAmount),
                    scenario: 'instant_refund',
                  })
                  return res.success
                    ? { ok: true, detail: `Credited instant refund +${formatWalletMoney(res.amount)}. Balance: ${formatWalletMoney(res.balanceAfter)}` }
                    : { ok: false, detail: res.message }
                })
              }
              className="rounded-xl h-10 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
            >
              Simulate Refund Credit
            </Button>
          </div>
          <p className="text-[11px] text-slate-500">
            Tip: After topping up or refunding here, open <span className="font-semibold text-slate-700">/checkout</span> to test M Cash stacking with M Coins &amp; promo codes on a real cart!
          </p>
        </section>
      </div>

      {/* Live Sandbox Passbook */}
      <section className="rounded-2xl border bg-white overflow-hidden shadow-sm">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#fc2779]" />
            <h2 className="text-sm font-bold text-slate-900">Your Sandbox Passbook (Latest 15)</h2>
          </div>
          <Link href="/admin/wallet" className="text-xs font-semibold text-[#fc2779] hover:underline">
            View Global Ledger
          </Link>
        </div>
        {initialState.transactions.length === 0 ? (
          <p className="py-10 px-6 text-center text-xs text-slate-500">
            Run any mock simulation above to see live ledger movements here.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {initialState.transactions.map((tx) => (
              <div key={tx.id} className="px-6 py-3.5 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${walletSourceBadgeClass(tx.source)}`}
                    >
                      {walletSourceLabel(tx.source)}
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      {new Date(tx.created_at).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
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
      </section>
    </div>
  )
}
