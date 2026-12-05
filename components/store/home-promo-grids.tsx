"use client"

import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { sanitizeHomeDealLink, type HomePromoSectionWithTiles, type HomePromoTile } from "@/lib/home-promo-grids"

function PromoTileCard({ tile, variant }: { tile: HomePromoTile; variant: "mobile" | "tablet" | "desktop" }) {
  const href = sanitizeHomeDealLink(tile.link_url) || "/offers"
  const isExternal = href.startsWith("http://") || href.startsWith("https://")
  const hasFooterContent = Boolean(tile.offer_badge || tile.title || tile.subtitle)

  const content = (
    <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl bg-slate-100 shadow-xs">
      <img
        src={tile.image_url}
        alt={tile.title || tile.offer_badge || "Featured offer"}
        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
        loading="lazy"
      />
      {hasFooterContent && (
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
      )}
      {hasFooterContent && (
        <div
          className={`absolute inset-x-0 bottom-0 flex flex-col items-start ${
            variant === "mobile" ? "p-3" : "p-4"
          }`}
        >
          {tile.offer_badge && (
            <span
              className={`inline-block rounded-full bg-[#fc2779] text-white font-black uppercase tracking-wider shadow-sm ${
                variant === "mobile"
                  ? "px-2.5 py-0.5 text-[9px] mb-1.5"
                  : "px-3 py-1 text-[10px] mb-2"
              }`}
            >
              {tile.offer_badge}
            </span>
          )}
          {tile.title && (
            <p
              className={`font-bold text-white leading-tight line-clamp-1 ${
                variant === "mobile" ? "text-xs" : variant === "tablet" ? "text-sm" : "text-base"
              }`}
            >
              {tile.title}
            </p>
          )}
          {tile.subtitle && (
            <p
              className={`text-white/80 leading-snug line-clamp-2 mt-0.5 ${
                variant === "mobile" ? "text-[10px]" : "text-xs"
              }`}
            >
              {tile.subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  )

  if (isExternal) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-promo-tile={tile.id}
        className="group block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779] rounded-2xl"
      >
        {content}
      </a>
    )
  }

  return (
    <Link
      href={href}
      data-promo-tile={tile.id}
      className="group block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779] rounded-2xl"
    >
      {content}
    </Link>
  )
}

export function HomePromoGrids({
  sections,
  variant,
}: {
  sections: HomePromoSectionWithTiles[]
  variant: "mobile" | "tablet" | "desktop"
}) {
  if (!sections || sections.length === 0) return null

  return (
    <>
      {sections.map((section) => (
        <section
          key={section.id}
          data-home-promo-section={section.id}
          className={
            variant === "mobile"
              ? "mb-10"
              : variant === "tablet"
              ? "mb-16"
              : "mb-20"
          }
        >
          <div
            className={
              variant === "mobile"
                ? "flex items-end justify-between px-4 mb-4 gap-3"
                : variant === "tablet"
                ? "flex items-end justify-between mb-6 gap-4"
                : "flex items-end justify-between mb-8 gap-4"
            }
          >
            <div className="min-w-0">
              {section.eyebrow && (
                <p
                  className={
                    variant === "mobile"
                      ? "text-[10px] font-bold text-[#fc2779] uppercase tracking-[0.28em]"
                      : "text-xs font-bold text-[#fc2779] uppercase tracking-wider mb-1"
                  }
                >
                  {section.eyebrow}
                </p>
              )}
              <h2
                className={
                  variant === "mobile"
                    ? "text-[26px] font-light text-slate-900 tracking-tight leading-tight mt-0.5"
                    : variant === "tablet"
                    ? "text-3xl font-light tracking-tight text-slate-900"
                    : "text-4xl font-light tracking-tight text-slate-900"
                }
              >
                {section.title}
              </h2>
              {section.subtitle && (
                <p
                  className={
                    variant === "mobile"
                      ? "text-xs text-slate-500 mt-1 leading-snug"
                      : "text-sm text-slate-500 mt-1.5"
                  }
                >
                  {section.subtitle}
                </p>
              )}
            </div>

            <Link
              href="/offers"
              className={
                variant === "mobile"
                  ? "text-xs font-bold text-[#fc2779] shrink-0 inline-flex items-center gap-1"
                  : "text-sm font-semibold text-[#fc2779] hover:text-[#e01567] transition-colors shrink-0 inline-flex items-center gap-1"
              }
            >
              View Offers <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div
            data-home-promo-grid={section.id}
            className={
              variant === "mobile"
                ? "grid grid-cols-2 gap-3 px-4"
                : variant === "tablet"
                ? "grid grid-cols-4 gap-4"
                : "grid grid-cols-4 gap-6"
            }
          >
            {section.tiles.map((tile) => (
              <PromoTileCard key={tile.id} tile={tile} variant={variant} />
            ))}
          </div>
        </section>
      ))}
    </>
  )
}
