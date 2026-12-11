import Link from "next/link"
import { ChevronLeft } from "lucide-react"
import { getRewardWheelAdminData } from "@/app/actions/reward-wheel"
import { RewardWheelAdminClient } from "./wheel-client"

export default async function AdminRewardWheelPage() {
  const data = await getRewardWheelAdminData()
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/admin/rewards" aria-label="Back to rewards" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100">
          <ChevronLeft className="h-5 w-5 stroke-[1.5]" />
        </Link>
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight text-slate-900">Glow Wheel</h1>
          <p className="text-sm text-slate-500">Campaign settings, weighted slices and recent customer rewards</p>
        </div>
      </div>
      <RewardWheelAdminClient initialConfig={data.config} initialSlices={data.slices} audit={data.audit} />
    </div>
  )
}
