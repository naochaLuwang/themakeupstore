import Link from 'next/link'
import { ArrowUpRight, FlaskConical, RotateCcw, ShoppingBag, Sparkles, Wallet } from 'lucide-react'
import { getAdminWalletLedger } from '@/app/actions/admin-wallet'
import { directoryDateLabel } from '@/lib/admin-directory'
import {
  WALLET_SOURCES,
  adminWalletHref,
  formatWalletMoney,
  walletSourceBadgeClass,
  walletSourceLabel,
} from '@/lib/wallet'

export default async function AdminWalletLedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; source?: string; kind?: string; page?: string }>
}) {
  const params = await searchParams
  const report = await getAdminWalletLedger(params)
  const { summary, topHolders, entries, total, page, totalPages, filters } = report

  const stats = [
    {
      label: 'Active Wallet Liability',
      value: formatWalletMoney(summary.totalLiability),
      sub: `${summary.fundedAccounts} funded account${summary.fundedAccounts === 1 ? '' : 's'}`,
      icon: Wallet,
      tone: 'text-pink-600 bg-pink-50',
    },
    {
      label: 'Top-Ups & Gift Claims',
      value: formatWalletMoney(summary.loadedTotal),
      sub: 'Razorpay loads & claimed cards',
      icon: Sparkles,
      tone: 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Refunds & Restorations',
      value: formatWalletMoney(summary.refundedTotal),
      sub: 'Returns, cancellations & edits',
      icon: RotateCcw,
      tone: 'text-sky-600 bg-sky-50',
    },
    {
      label: 'Spent at Checkout',
      value: formatWalletMoney(summary.spentTotal),
      sub: 'Redeemed against orders',
      icon: ShoppingBag,
      tone: 'text-slate-700 bg-slate-100',
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight">M Wallet Ledger</h1>
          <p className="text-sm text-slate-500">
            Track M Cash liability, top-ups, instant refunds, checkout redemptions, and manual adjustments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/wallet/test"
            className="rounded-xl h-10 px-4 bg-[#fc2779] text-xs font-semibold text-white hover:bg-[#e01567] inline-flex items-center gap-2"
          >
            <FlaskConical className="h-4 w-4" />
            Mock &amp; Test Lab
          </Link>
          <Link
            href="/admin/customers"
            className="rounded-xl h-10 px-4 border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2"
          >
            Find Customer to Adjust
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon
          return (
            <div key={stat.label} className="rounded-2xl border bg-white p-5 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">{stat.label}</span>
                <span className={`h-8 w-8 rounded-lg inline-flex items-center justify-center ${stat.tone}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="text-2xl font-black tracking-tight text-slate-900 tabular-nums">{stat.value}</p>
              <p className="text-xs text-slate-500">{stat.sub}</p>
            </div>
          )
        })}
      </div>

      {/* Top Wallet Balances */}
      {topHolders.length > 0 && (
        <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Top Funded Customer Wallets</h2>
            <span className="text-xs text-slate-500">Click any customer to credit or debit</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {topHolders.map((holder) => (
              <Link
                key={holder.user_id}
                href={`/admin/customers/${holder.user_id}`}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 hover:border-pink-300 hover:bg-pink-50/30 transition-colors min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {holder.full_name || 'Unnamed customer'}
                  </p>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </div>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {holder.email || holder.phone || holder.user_id.slice(0, 8)}
                </p>
                <p className="text-base font-black text-slate-900 tabular-nums mt-2">
                  {formatWalletMoney(holder.balance)}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <form
        action="/admin/wallet"
        className="rounded-2xl border bg-white p-4 shadow-sm flex flex-wrap items-end gap-3"
      >
        <div className="flex-1 min-w-[200px] space-y-1">
          <label htmlFor="wallet-q" className="text-xs font-semibold text-slate-600">
            Search Customer, Note, or Reference
          </label>
          <input
            id="wallet-q"
            name="q"
            defaultValue={filters.q}
            placeholder="Name, email, phone, order ID..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:bg-white focus:outline-none focus:border-pink-400"
          />
        </div>
        <div className="w-full sm:w-48 space-y-1">
          <label htmlFor="wallet-source" className="text-xs font-semibold text-slate-600">
            Source
          </label>
          <select
            id="wallet-source"
            name="source"
            defaultValue={filters.source}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="all">All sources</option>
            {WALLET_SOURCES.map((src) => (
              <option key={src} value={src}>
                {walletSourceLabel(src)}
              </option>
            ))}
          </select>
        </div>
        <div className="w-full sm:w-40 space-y-1">
          <label htmlFor="wallet-kind" className="text-xs font-semibold text-slate-600">
            Direction
          </label>
          <select
            id="wallet-kind"
            name="kind"
            defaultValue={filters.kind}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="all">All movements</option>
            <option value="credit">Credits (+)</option>
            <option value="debit">Debits (−)</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="h-10 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Apply
          </button>
          {(filters.q || filters.source !== 'all' || filters.kind !== 'all') && (
            <Link
              href="/admin/wallet"
              className="h-10 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center"
            >
              Reset
            </Link>
          )}
        </div>
      </form>

      {/* Ledger Table */}
      <div className="rounded-2xl border bg-white overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
              <tr>
                <th className="py-4 px-6">Date (IST)</th>
                <th className="py-4 px-6">Customer</th>
                <th className="py-4 px-6">Source &amp; Audit Note</th>
                <th className="py-4 px-6 text-right">Amount</th>
                <th className="py-4 px-6 text-right">Balance After</th>
                <th className="py-4 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 px-6 text-center text-slate-500">
                    No M Wallet transactions match your filters.
                  </td>
                </tr>
              )}
              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/50">
                  <td className="py-4 px-6 whitespace-nowrap text-slate-600 tabular-nums">
                    {directoryDateLabel(entry.created_at, true)}
                  </td>
                  <td className="py-4 px-6 min-w-[180px]">
                    <Link
                      href={`/admin/customers/${entry.user_id}`}
                      className="font-semibold text-slate-900 hover:text-pink-700 hover:underline block"
                    >
                      {entry.customer_name || 'Unnamed customer'}
                    </Link>
                    <p className="text-xs text-slate-500 truncate max-w-[220px]">
                      {entry.customer_email || entry.customer_phone || entry.user_id.slice(0, 8)}
                    </p>
                  </td>
                  <td className="py-4 px-6 max-w-md">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${walletSourceBadgeClass(entry.source)}`}
                      >
                        {walletSourceLabel(entry.source)}
                      </span>
                      {entry.actor_name && (
                        <span className="text-[11px] text-slate-400">by {entry.actor_name}</span>
                      )}
                    </div>
                    {entry.note && (
                      <p className="mt-1 text-xs text-slate-600 break-words">{entry.note}</p>
                    )}
                    {entry.reference_id && (
                      <p className="mt-0.5 text-[11px] font-mono text-slate-400 break-all">
                        Ref: {entry.reference_type ? `${entry.reference_type}: ` : ''}
                        {entry.reference_id}
                      </p>
                    )}
                  </td>
                  <td
                    className={`py-4 px-6 text-right font-bold tabular-nums whitespace-nowrap ${
                      entry.kind === 'credit' ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {entry.kind === 'credit' ? '+' : '−'}
                    {formatWalletMoney(entry.amount)}
                  </td>
                  <td className="py-4 px-6 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {formatWalletMoney(entry.balance_after)}
                  </td>
                  <td className="py-4 px-6 text-right">
                    <Link
                      href={`/admin/customers/${entry.user_id}`}
                      aria-label={`Manage wallet for ${entry.customer_name || entry.user_id}`}
                      className="rounded-lg h-9 w-9 border border-slate-200 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50"
                    >
                      <ArrowUpRight className="h-4 w-4" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      <nav aria-label="Wallet ledger pages" className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-slate-500">
          {total} transaction{total === 1 ? '' : 's'} · Page {page} of {totalPages}
        </p>
        <div className="flex gap-3">
          {page > 1 && (
            <Link
              href={adminWalletHref(filters, page - 1)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50"
            >
              Previous
            </Link>
          )}
          {page < totalPages && (
            <Link
              href={adminWalletHref(filters, page + 1)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50"
            >
              Next
            </Link>
          )}
        </div>
      </nav>
    </div>
  )
}
