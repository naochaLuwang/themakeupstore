import Link from "next/link"
import { Edit3, Plus } from "lucide-react"
import { requireAdmin } from "@/lib/admin"
import { groupAdminHomePromoSections, type HomePromoSection, type HomePromoTile } from "@/lib/home-promo-grids"
import {
  DeleteSectionButton,
  DeleteTileButton,
  ToggleSectionButton,
  ToggleTileButton,
} from "./controls"

export default async function AdminHomeDealsPage() {
  const { supabase } = await requireAdmin()

  const [sectionsRes, tilesRes] = await Promise.all([
    supabase
      .from("home_promo_sections")
      .select("id, eyebrow, title, subtitle, position, is_active, starts_at, ends_at, created_at")
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("home_promo_tiles")
      .select("id, section_id, image_url, offer_badge, title, subtitle, link_url, position, is_active, created_at")
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
  ])

  const sections = groupAdminHomePromoSections(
    (sectionsRes.data || []) as HomePromoSection[],
    (tilesRes.data || []) as HomePromoTile[]
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight text-slate-900">Home Deals</h1>
          <p className="text-sm text-slate-500">
            Create dynamic homepage promo grids under Just Landed (2 columns on mobile, 4 on desktop)
          </p>
        </div>
        <Link
          href="/admin/home-deals/new"
          className="rounded-xl h-11 px-5 bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 inline-flex items-center gap-2"
        >
          <Plus className="w-4 h-4 stroke-[1.5]" /> New Grid Section
        </Link>
      </div>

      {sections.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center shadow-sm">
          <p className="text-base font-bold text-slate-900">No homepage deal grids yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Create a grid section with a title &amp; subtitle, then add as many offer tiles as you need.
          </p>
          <Link
            href="/admin/home-deals/new"
            className="mt-5 inline-flex items-center gap-2 rounded-xl h-10 px-5 bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
          >
            <Plus className="w-4 h-4" /> Create First Grid
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {sections.map((section) => (
            <section
              key={section.id}
              className="rounded-2xl border bg-white overflow-hidden shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 p-6 border-b border-slate-100">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {section.eyebrow && (
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#fc2779]">
                        {section.eyebrow}
                      </span>
                    )}
                    <span className="text-xs text-slate-400">Order #{section.position}</span>
                    <span className="text-xs text-slate-400">· {section.tiles.length} tile(s)</span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">{section.title}</h2>
                  {section.subtitle && (
                    <p className="text-sm text-slate-500">{section.subtitle}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <ToggleSectionButton id={section.id} isActive={section.is_active} />
                  <Link
                    href={`/admin/home-deals/${section.id}/tiles/new`}
                    className="rounded-lg h-9 px-3 bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Tile
                  </Link>
                  <Link
                    href={`/admin/home-deals/${section.id}/edit`}
                    aria-label={`Edit ${section.title}`}
                    className="rounded-lg h-9 w-9 border border-slate-200 hover:bg-slate-100 transition-colors text-slate-500 inline-flex items-center justify-center"
                  >
                    <Edit3 className="w-4 h-4 stroke-[1.5]" />
                  </Link>
                  <DeleteSectionButton id={section.id} title={section.title} />
                </div>
              </div>

              <div className="p-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {section.tiles.map((tile) => (
                    <div
                      key={tile.id}
                      className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col"
                    >
                      <div className="relative aspect-[4/5] bg-slate-100 overflow-hidden">
                        <img
                          src={tile.image_url}
                          alt={tile.title || tile.offer_badge || "Tile"}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                        <div className="absolute inset-x-0 bottom-0 p-3 flex flex-col items-start">
                          {tile.offer_badge && (
                            <span className="inline-block rounded-full bg-[#fc2779] text-white text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 mb-1">
                              {tile.offer_badge}
                            </span>
                          )}
                          {tile.title && (
                            <p className="text-xs font-bold text-white line-clamp-1">{tile.title}</p>
                          )}
                          {tile.subtitle && (
                            <p className="text-[10px] text-white/80 line-clamp-1">{tile.subtitle}</p>
                          )}
                        </div>
                      </div>

                      <div className="p-2.5 flex items-center justify-between gap-2 bg-slate-50/70 border-t border-slate-100">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <ToggleTileButton id={tile.id} isActive={tile.is_active} />
                          <span className="text-[11px] text-slate-400">#{tile.position}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Link
                            href={`/admin/home-deals/tiles/${tile.id}/edit`}
                            aria-label={`Edit ${tile.title || tile.offer_badge || "tile"}`}
                            className="rounded-lg h-8 w-8 border border-slate-200 bg-white hover:bg-slate-100 transition-colors text-slate-500 inline-flex items-center justify-center"
                          >
                            <Edit3 className="w-3.5 h-3.5 stroke-[1.5]" />
                          </Link>
                          <DeleteTileButton id={tile.id} label={tile.title || tile.offer_badge || "tile"} />
                        </div>
                      </div>
                    </div>
                  ))}

                  <Link
                    href={`/admin/home-deals/${section.id}/tiles/new`}
                    className="aspect-[4/5] rounded-xl border-2 border-dashed border-slate-200 hover:border-slate-300 hover:bg-slate-50/70 transition-colors flex flex-col items-center justify-center gap-2 text-slate-500 p-4 text-center"
                  >
                    <Plus className="w-6 h-6 text-slate-400" />
                    <span className="text-xs font-semibold">Add Tile</span>
                  </Link>
                </div>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
