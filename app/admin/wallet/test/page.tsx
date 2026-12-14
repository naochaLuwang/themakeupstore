import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { getAdminWalletSandboxState } from '@/app/actions/admin-wallet-sandbox'
import { WalletSandboxClient } from '@/components/admin/wallet/wallet-sandbox-client'

export const dynamic = 'force-dynamic'

export default async function AdminWalletTestPage() {
  const initialState = await getAdminWalletSandboxState()

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link
          href="/admin/wallet"
          aria-label="Back to M Wallet Ledger"
          className="rounded-xl h-10 w-10 border border-slate-200 bg-white inline-flex items-center justify-center shrink-0 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight">M Wallet Mock &amp; Test Lab</h1>
          <p className="text-sm text-slate-500">
            Safely simulate top-ups, gift card claims, checkout redemptions, and instant refunds on your own account.
          </p>
        </div>
      </div>

      <WalletSandboxClient initialState={initialState} />
    </div>
  )
}
