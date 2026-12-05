import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { requireAdmin } from "@/lib/admin"
import { HomeDealTileForm } from "../../../tile-form"
import { loadQuickDestinations } from "../../../_quick-destinations"

export default async function NewHomeDealTilePage({
  params,
}: {
  params: Promise<{ sectionId: string }>
}) {
  const { sectionId } = await params
  const { supabase } = await requireAdmin()
  const [{ data: section }, quickDestinations] = await Promise.all([
    supabase.from("home_promo_sections").select("id, title").eq("id", sectionId).maybeSingle(),
    loadQuickDestinations(supabase),
  ])

  if (!section) notFound()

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
          <h1 className="text-2xl font-black tracking-tight text-slate-900">Add Deal Tile</h1>
          <p className="text-sm text-slate-500">Adding card to &ldquo;{section.title}&rdquo;</p>
        </div>
      </div>

      <div className="rounded-2xl border bg-white p-6 md:p-8 shadow-sm">
        <HomeDealTileForm sectionId={section.id} quickDestinations={quickDestinations} />
      </div>
    </div>
  )
}
