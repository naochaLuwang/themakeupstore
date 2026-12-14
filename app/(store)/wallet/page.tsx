import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { createClient } from "@/utils/supabase/server"
import { getMyWalletData } from "@/app/actions/wallet"
import { WalletClient } from "@/components/store/wallet-client"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "M Wallet",
  description: "Add money, claim gift cards, and manage your M Cash balance at The Makeup Store Wangkhei.",
}

export default async function WalletPage({
  searchParams,
}: {
  searchParams?: Promise<{ claim?: string }>
}) {
  const resolved = searchParams ? await searchParams : {}
  const claim = typeof resolved?.claim === "string" ? resolved.claim.trim().slice(0, 80) : ""

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    const nextPath = claim ? `/wallet?claim=${encodeURIComponent(claim)}` : "/wallet"
    redirect(`/login?next=${encodeURIComponent(nextPath)}`)
  }

  const [walletData, profileRes] = await Promise.all([
    getMyWalletData(),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
  ])

  return (
    <WalletClient
      userId={user.id}
      userEmail={user.email}
      userName={profileRes.data?.full_name || null}
      initialBalance={walletData?.balance ?? 0}
      initialTransactions={walletData?.transactions ?? []}
      initialClaimCode={claim}
    />
  )
}
