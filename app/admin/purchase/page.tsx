import { getPurchaseProductsByVariantIds, searchPurchaseSuppliers } from '@/app/actions/purchases'
import Link from 'next/link'
import PurchaseClient from './purchase-client'

export default async function PurchasePage({
    searchParams,
}: {
    searchParams?: Promise<{ variants?: string; variant?: string }>
}) {
    const resolved = searchParams ? await searchParams : {}
    const rawVariants = [resolved?.variants, resolved?.variant].filter(Boolean).join(',')
    const requestedIds = rawVariants
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)

    let suppliers
    let initialItems: Awaited<ReturnType<typeof getPurchaseProductsByVariantIds>> = []
    try {
        ;[suppliers, initialItems] = await Promise.all([
            searchPurchaseSuppliers(),
            requestedIds.length > 0 ? getPurchaseProductsByVariantIds(requestedIds) : Promise.resolve([]),
        ])
    } catch {
        return (
            <div className="space-y-6">
                <h1 className="text-2xl font-black tracking-tight">New purchase</h1>
                <div role="alert" className="rounded-2xl border bg-white p-6 text-sm text-red-700 shadow-sm">
                    Unable to load suppliers.{' '}
                    <Link href="/admin/purchase" className="underline">
                        Try again
                    </Link>
                </div>
            </div>
        )
    }
    return <PurchaseClient initialSuppliers={suppliers} initialItems={initialItems} />
}
