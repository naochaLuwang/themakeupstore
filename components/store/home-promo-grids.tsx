"use client"

import Link from "next/link"
import type { CSSProperties } from "react"
import { ArrowRight } from "lucide-react"
import {
  parseHomePromoSectionDesign,
  parseHomePromoTileDesign,
  sanitizeHomeDealLink,
  type HomePromoSectionDesign,
  type HomePromoSectionWithTiles,
  type HomePromoTextStyle,
  type HomePromoTile,
  type HomePromoTileDesign,
} from "@/lib/home-promo-grids"

const FONT_FAMILIES: Record<HomePromoTextStyle["font"], string> = {
  sans: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
  serif: "ui-serif, Georgia, 'Times New Roman', serif",
  display: "var(--font-daciana), ui-serif, Georgia, serif",
}

const GRID_COLUMNS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
  6: "grid-cols-6",
}

function textStyle(style: HomePromoTextStyle, variant: "mobile" | "tablet" | "desktop"): CSSProperties {
  const size =
    variant === "mobile" ? style.sizeMobile : variant === "tablet" ? style.sizeTablet : style.sizeDesktop
  return {
    fontFamily: FONT_FAMILIES[style.font],
    color: style.color,
    fontSize: `${size}px`,
    fontWeight: style.weight,
    letterSpacing: `${style.tracking}em`,
    lineHeight: style.lineHeight,
    textTransform: style.uppercase ? "uppercase" : "none",
    opacity: style.opacity / 100,
  }
}

function clampText(lines: number): CSSProperties {
  return {
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: lines,
    overflow: "hidden",
  }
}

function rgba(hex: string, alpha: number): string {
  const value = hex.replace("#", "")
  const r = Number.parseInt(value.slice(0, 2), 16)
  const g = Number.parseInt(value.slice(2, 4), 16)
  const b = Number.parseInt(value.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function overlayGradient(design: HomePromoTileDesign): string {
  const color = rgba(design.overlayColor, design.overlayStrength / 100)
  const soft = rgba(design.overlayColor, (design.overlayStrength / 100) * 0.25)
  if (design.contentPosition === "top") {
    return `linear-gradient(to bottom, ${color} 0%, ${soft} 45%, transparent 100%)`
  }
  return `linear-gradient(to top, ${color} 0%, ${soft} 45%, transparent 100%)`
}

export function PromoTileCard({
  tile,
  design: providedDesign,
  variant,
}: {
  tile: HomePromoTile
  design?: HomePromoTileDesign
  variant: "mobile" | "tablet" | "desktop"
}) {
  const design = providedDesign || parseHomePromoTileDesign(tile.design)
  const href = sanitizeHomeDealLink(tile.link_url) || "/offers"
  const isExternal = href.startsWith("http://") || href.startsWith("https://")
  const hasBadge = Boolean(tile.offer_badge && design.badge.visible)
  const hasTitle = Boolean(tile.title && design.title.visible)
  const hasSubtitle = Boolean(tile.subtitle && design.subtitle.visible)
  const hasContent = hasBadge || hasTitle || hasSubtitle
  const padding = variant === "mobile" ? design.paddingMobile : design.paddingDesktop
  const badgeSize =
    variant === "mobile"
      ? design.badge.sizeMobile
      : variant === "tablet"
      ? design.badge.sizeTablet
      : design.badge.sizeDesktop
  const badgeInCorner = hasBadge && design.badge.position !== "above-title"
  const cornerStyle: CSSProperties =
    design.badge.position === "top-left"
      ? { top: padding, left: padding }
      : design.badge.position === "top-right"
      ? { top: padding, right: padding }
      : design.badge.position === "bottom-left"
      ? { bottom: padding, left: padding }
      : { bottom: padding, right: padding }

  const badgeStyle: CSSProperties = {
    ...textStyle(design.badge, variant),
    display: "inline-block",
    background: design.badge.background,
    borderRadius: `${design.badge.radius}px`,
    padding: `${Math.max(2, badgeSize * 0.25)}px ${Math.max(6, badgeSize * 0.8)}px`,
    boxShadow: "0 1px 2px rgba(0, 0, 0, 0.12)",
  }

  const content = (
    <div
      className="relative w-full overflow-hidden bg-slate-100 shadow-xs"
      style={{ aspectRatio: design.aspect, borderRadius: `${design.radius}px` }}
    >
      <img
        src={tile.image_url}
        alt={tile.title || tile.offer_badge || "Featured offer"}
        className={`w-full h-full transition-transform duration-500 ${
          design.hoverZoom ? "group-hover:scale-105" : ""
        }`}
        style={{ objectFit: design.imageFit }}
        loading="lazy"
      />
      {design.overlay && hasContent && (
        <div className="absolute inset-0" style={{ background: overlayGradient(design) }} />
      )}
      {badgeInCorner && (
        <span className="absolute" style={{ ...badgeStyle, ...cornerStyle }}>
          {tile.offer_badge}
        </span>
      )}
      {hasContent && (
        <div
          className="absolute inset-0 flex flex-col"
          style={{
            justifyContent:
              design.contentPosition === "top"
                ? "flex-start"
                : design.contentPosition === "center"
                ? "center"
                : "flex-end",
            alignItems:
              design.contentAlign === "left"
                ? "flex-start"
                : design.contentAlign === "center"
                ? "center"
                : "flex-end",
            padding: `${padding}px`,
            textAlign: design.contentAlign,
          }}
        >
          {hasBadge && design.badge.position === "above-title" && (
            <span style={{ ...badgeStyle, marginBottom: `${Math.max(4, badgeSize * 0.2)}px` }}>
              {tile.offer_badge}
            </span>
          )}
          {hasTitle && (
            <p style={{ ...textStyle(design.title, variant), ...clampText(design.title.maxLines) }}>
              {tile.title}
            </p>
          )}
          {hasSubtitle && (
            <p
              className="mt-0.5"
              style={{ ...textStyle(design.subtitle, variant), ...clampText(design.subtitle.maxLines) }}
            >
              {tile.subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  )

  const linkStyle = { borderRadius: `${design.radius}px` }

  if (isExternal) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-promo-tile={tile.id}
        style={linkStyle}
        className="group block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
      >
        {content}
      </a>
    )
  }

  return (
    <Link
      href={href}
      data-promo-tile={tile.id}
      style={linkStyle}
      className="group block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
    >
      {content}
    </Link>
  )
}

export function HomePromoSectionHeader({
  eyebrow,
  title,
  subtitle,
  design,
  variant,
}: {
  eyebrow: string | null
  title: string
  subtitle: string | null
  design: HomePromoSectionDesign
  variant: "mobile" | "tablet" | "desktop"
}) {
  const stacked = design.headerAlign !== "left"
  const ctaHref = sanitizeHomeDealLink(design.cta.href) || "/offers"
  return (
    <div
      className={
        variant === "mobile"
          ? "px-4 mb-4 gap-3"
          : variant === "tablet"
          ? "mb-6 gap-4"
          : "mb-8 gap-4"
      }
      style={{
        display: "flex",
        flexDirection: stacked ? "column" : "row",
        alignItems: stacked
          ? design.headerAlign === "center"
            ? "center"
            : "flex-end"
          : "flex-end",
        justifyContent: "space-between",
        textAlign: design.headerAlign,
      }}
    >
      <div className="min-w-0">
        {eyebrow && design.eyebrow.visible && (
          <p style={textStyle(design.eyebrow, variant)}>{eyebrow}</p>
        )}
        {design.title.visible && (
          <h2 style={textStyle(design.title, variant)}>{title}</h2>
        )}
        {subtitle && design.subtitle.visible && (
          <p className="mt-1" style={textStyle(design.subtitle, variant)}>
            {subtitle}
          </p>
        )}
      </div>

      {design.cta.visible && design.cta.label && (
        <Link
          href={ctaHref}
          className="shrink-0 inline-flex items-center gap-1 hover:opacity-80 transition-opacity"
          style={{ ...textStyle(design.cta, variant), marginTop: stacked ? "8px" : undefined }}
        >
          {design.cta.label} <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      )}
    </div>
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
      {sections.map((section) => {
        const design = parseHomePromoSectionDesign(section.design)
        const columns =
          variant === "mobile"
            ? design.columnsMobile
            : variant === "tablet"
            ? design.columnsTablet
            : design.columnsDesktop
        const gap =
          variant === "mobile" ? design.gapMobile : variant === "tablet" ? design.gapTablet : design.gapDesktop
        return (
          <section
            key={section.id}
            data-home-promo-section={section.id}
            className={variant === "mobile" ? "mb-10" : variant === "tablet" ? "mb-16" : "mb-20"}
            style={{
              background: design.background === "transparent" ? undefined : design.background,
              paddingTop: `${design.paddingTop}px`,
              paddingBottom: `${design.paddingBottom}px`,
            }}
          >
            <div
              style={{
                maxWidth: design.maxWidth ? `${design.maxWidth}px` : undefined,
                marginLeft: design.maxWidth ? "auto" : undefined,
                marginRight: design.maxWidth ? "auto" : undefined,
              }}
            >
              <HomePromoSectionHeader
                eyebrow={section.eyebrow}
                title={section.title}
                subtitle={section.subtitle}
                design={design}
                variant={variant}
              />

              <div
                data-home-promo-grid={section.id}
                className={`grid ${GRID_COLUMNS[columns] || GRID_COLUMNS[2]} ${
                  variant === "mobile" ? "px-4" : ""
                }`}
                style={{ gap: `${gap}px` }}
              >
                {section.tiles.map((tile) => (
                  <PromoTileCard
                    key={tile.id}
                    tile={tile}
                    design={parseHomePromoTileDesign(tile.design)}
                    variant={variant}
                  />
                ))}
              </div>
            </div>
          </section>
        )
      })}
    </>
  )
}
