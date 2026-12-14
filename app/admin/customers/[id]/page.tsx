import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowUpRight, Award, Coins, MapPin, ShoppingCart, Ticket, Users } from 'lucide-react'
import { getCustomer360Insights, getCustomerHistory } from '@/app/actions/admin-directory'
import { customerStatus, directoryDateLabel, directoryHref } from '@/lib/admin-directory'
import { STATUS_LABELS } from '@/lib/order-status'
import { CustomerNotifyDialog } from '@/components/admin/customers/customer-notify-dialog'
import { CustomerWalletCard } from '@/components/admin/customers/customer-wallet-card'

export default async function CustomerHistoryPage({ params, searchParams }: {
    params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }>
}) {
    const { id } = await params
    const { page } = await searchParams
    const [result, insights] = await Promise.all([
        getCustomerHistory(id, page),
        getCustomer360Insights(id),
    ])
    if (!result) notFound()
    const { customer, orders, total, totalPages } = result
    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                    <Link href="/admin/customers" aria-label="Back to customers" className="rounded-xl h-10 w-10 border border-slate-200 bg-white inline-flex items-center justify-center shrink-0"><ArrowLeft className="h-4 w-4" /></Link>
                    <div className="min-w-0 space-y-1"><h1 className="text-2xl font-black tracking-tight break-words">{customer.full_name || 'Unnamed customer'}</h1><p className="text-sm text-slate-500">Customer 360 profile &amp; order history</p></div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Link
                        href={`/admin/rewards/users/${id}`}
                        className="rounded-xl h-10 px-4 border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2"
                    >
                        <Award className="w-4 h-4 text-amber-500" />
                        Manage M Coins
                    </Link>
                    <CustomerNotifyDialog
                        userId={id}
                        customerName={customer.full_name || 'Customer'}
                        deviceCount={insights?.pushDevicesCount ?? 0}
                    />
                </div>
            </div>

            <div className="rounded-2xl border bg-white p-6 md:p-8 shadow-sm grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="min-w-0"><p className="text-xs text-slate-500 mb-2">Contact</p><p className="text-sm break-words">{customer.email ? <a href={`mailto:${customer.email}`} className="hover:underline">{customer.email}</a> : 'No email'}</p>{customer.phone && <a className="text-sm text-slate-600 hover:underline" href={`tel:${customer.phone.replace(/[^+\d]/g, '')}`}>{customer.phone}</a>}</div>
                <div><p className="text-xs text-slate-500 mb-2">Customer status</p><p className="text-sm font-semibold">{customerStatus(customer.order_count)}</p><p className="text-xs text-slate-500 mt-1">Joined {directoryDateLabel(customer.created_at)}</p></div>
                <div><p className="text-xs text-slate-500 mb-2">Non-cancelled orders</p><p className="text-2xl font-semibold">{customer.order_count}</p></div>
                <div><p className="text-xs text-slate-500 mb-2">Order value</p><p className="text-2xl font-semibold">₹{Number(customer.order_value).toLocaleString('en-IN')}</p></div>
            </div>

            {insights && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div className="rounded-2xl border bg-white p-5 shadow-sm space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">Loyalty &amp; Growth</span>
                            <Coins className="w-4 h-4 text-amber-500" />
                        </div>
                        <div className="flex items-baseline justify-between">
                            <p className="text-2xl font-black text-slate-900">{insights.loyalty.balance.toLocaleString('en-IN')} Coins</p>
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-amber-50 text-amber-700">{insights.loyalty.tier}</span>
                        </div>
                        <p className="text-xs text-slate-500">Lifetime earned: {insights.loyalty.lifetimeEarned.toLocaleString('en-IN')} M Coins</p>
                        <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between text-slate-600">
                                <span className="inline-flex items-center gap-1.5"><Users className="w-3.5 h-3.5 text-pink-500" /> Referrals</span>
                                <span className="font-semibold text-slate-900">
                                    {insights.referrals.rewarded} rewarded · {insights.referrals.pending} pending
                                </span>
                            </div>
                            {insights.welcomeVoucher ? (
                                <div className="flex items-center justify-between text-slate-600">
                                    <span className="inline-flex items-center gap-1.5"><Ticket className="w-3.5 h-3.5 text-emerald-500" /> {insights.welcomeVoucher.code}</span>
                                    <span className="font-semibold capitalize text-slate-900">{insights.welcomeVoucher.status}</span>
                                </div>
                            ) : (
                                <p className="text-slate-400">No ₹200 welcome voucher issued</p>
                            )}
                        </div>
                    </div>

                    <div className="rounded-2xl border bg-white p-5 shadow-sm space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">Saved Addresses ({insights.addresses.length})</span>
                            <MapPin className="w-4 h-4 text-slate-400" />
                        </div>
                        {insights.addresses.length === 0 ? (
                            <p className="text-xs text-slate-400 pt-2">No saved addresses on file.</p>
                        ) : (
                            <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                                {insights.addresses.map((addr) => (
                                    <div key={addr.id} className="rounded-xl bg-slate-50 p-2.5 text-xs">
                                        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                                            <span>{addr.label || 'Address'}</span>
                                            {addr.is_default && <span className="text-[10px] px-1.5 py-0.2 rounded bg-pink-100 text-pink-700">Default</span>}
                                        </div>
                                        <p className="text-slate-600 mt-0.5 line-clamp-2">
                                            {addr.street}, {addr.city}, {addr.state} - {addr.pincode}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="rounded-2xl border bg-white p-5 shadow-sm space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">Live Bag ({insights.activeCart.itemCount} items)</span>
                            <ShoppingCart className="w-4 h-4 text-pink-500" />
                        </div>
                        {insights.activeCart.items.length === 0 ? (
                            <p className="text-xs text-slate-400 pt-2">Customer bag is currently empty.</p>
                        ) : (
                            <>
                                <p className="text-lg font-bold text-slate-900">₹{Math.round(insights.activeCart.subtotal).toLocaleString('en-IN')}</p>
                                <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                                    {insights.activeCart.items.map((item, idx) => (
                                        <div key={idx} className="flex items-center justify-between gap-2 text-xs text-slate-600">
                                            <span className="truncate">{item.quantity}x {item.name}{item.variantTitle ? ` (${item.variantTitle})` : ''}</span>
                                            <span className="font-semibold shrink-0">₹{Math.round(item.price * item.quantity).toLocaleString('en-IN')}</span>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            {insights && (
                <CustomerWalletCard
                    userId={id}
                    customerName={customer.full_name || 'Customer'}
                    balance={insights.wallet.balance}
                    transactions={insights.wallet.transactions}
                />
            )}

            <p className="text-xs text-slate-500">History includes cancelled orders. Summary values exclude them. View individual orders for payment and refund balances. Dates use IST.</p>
            <div className="rounded-2xl border bg-white overflow-x-auto shadow-sm min-w-0 max-w-full">
                <table className="w-full text-sm"><thead className="bg-slate-50"><tr>
                    {['Order', 'Placed', 'Status', 'Payment', 'Total', ''].map((label, index) => <th key={index} className="py-4 px-6 text-left text-xs font-semibold text-slate-500">{label}</th>)}
                </tr></thead><tbody className="divide-y divide-slate-100">
                    {orders.length === 0 && <tr><td colSpan={6} className="py-12 px-6 text-center text-slate-500">This customer has no orders yet.</td></tr>}
                    {orders.map(order => <tr key={order.id}>
                        <td className="py-4 px-6 font-mono"><Link href={`/admin/orders/${order.id}`} className="hover:underline">#{order.id.slice(0, 8)}</Link></td>
                        <td className="py-4 px-6 whitespace-nowrap text-slate-600">{directoryDateLabel(order.created_at, true)}</td>
                        <td className="py-4 px-6 whitespace-nowrap">{STATUS_LABELS[order.status] || order.status.replaceAll('_', ' ')}</td>
                        <td className="py-4 px-6 capitalize whitespace-nowrap">{(order.payment_status || 'Unknown').replaceAll('_', ' ')}</td>
                        <td className="py-4 px-6 tabular-nums font-semibold">₹{Number(order.total).toLocaleString('en-IN')}</td>
                        <td className="py-4 px-6"><Link href={`/admin/orders/${order.id}`} aria-label={`View order ${order.id.slice(0, 8)}`} className="rounded-lg h-9 w-9 border border-slate-200 inline-flex items-center justify-center"><ArrowUpRight className="h-4 w-4" /></Link></td>
                    </tr>)}
                </tbody></table>
            </div>
            <nav aria-label="Customer order pages" className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <p className="text-slate-500">{total} order{total !== 1 ? 's' : ''} · Page {result.page} of {totalPages}</p>
                <div className="flex gap-3">
                    {result.page > 1 && <Link href={directoryHref(`/admin/customers/${id}`, {}, result.page - 1)} className="rounded-lg border border-slate-200 bg-white px-3 py-2">Previous</Link>}
                    {result.page < totalPages && <Link href={directoryHref(`/admin/customers/${id}`, {}, result.page + 1)} className="rounded-lg border border-slate-200 bg-white px-3 py-2">Next</Link>}
                </div>
            </nav>
        </div>
    )
}
