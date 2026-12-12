import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { requireAdmin } from "@/lib/admin"
import type { HomePromoTile } from "@/lib/home-promo-grids"
import { HomeDealTileForm } from "../../../tile-form"
import { loadQuickDestinations } from "../../../_quick-destinations"

export default async function EditHomeDealTilePage({
  params,
}: {
  params: Promise<{ tileId: string }>
}) {
  const { tileId } = await params
  const { supabase } = await requireAdmin()
  const [{ data: tile }, quickDestinations] = await Promise.all([
    supabase
      .from("home_promo_tiles")
      .select("id, section_id, image_url, offer_badge, title, subtitle, link_url, position, is_active, design, created_at")
      .eq("id", tileId)
      .maybeSingle(),
    loadQuickDestinations(supabase),
  ])

  if (!tile) notFound()

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link
          href="/admin/home-deals"
          aria-label="Back to Home Deals"
          className="rounded-xl h-10 w-10 border border-slate-200 bg-white inline-flex items-center justify-center text-slate-600 hover:bg-slate-50"
        >
          <ArrowLeft className="w-4 h-4 stroke-[1.5]" />
        </Link>
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight text-slate-900">Edit Deal Tile</h1>
          <p className="text-sm text-slate-500">{tile.title || tile.offer_badge || "Update image and offer copy"}</p>
        </div>
      </div>

      <div className="rounded-2xl border bg-white p-6 md:p-8 shadow-sm">
        <HomeDealTileForm
          sectionId={tile.section_id}
          tile={tile as HomePromoTile}
          quickDestinations={quickDestinations}
        />
      </div>
    </div>
  )
}
