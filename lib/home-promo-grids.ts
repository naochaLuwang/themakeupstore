export type HomePromoFontFamily = "sans" | "serif" | "display"
export type HomePromoTextAlign = "left" | "center" | "right"
export type HomePromoBadgePosition = "above-title" | "top-left" | "top-right" | "bottom-left" | "bottom-right"
export type HomePromoAspectRatio = "4/5" | "1/1" | "3/4" | "16/9"
export type HomePromoImageFit = "cover" | "contain"
export type HomePromoContentPosition = "top" | "center" | "bottom"

export interface HomePromoTextStyle {
  visible: boolean
  font: HomePromoFontFamily
  color: string
  sizeMobile: number
  sizeTablet: number
  sizeDesktop: number
  weight: number
  tracking: number
  lineHeight: number
  uppercase: boolean
  opacity: number
}

export interface HomePromoSectionDesign {
  headerAlign: HomePromoTextAlign
  background: string
  paddingTop: number
  paddingBottom: number
  maxWidth: number
  gapMobile: number
  gapTablet: number
  gapDesktop: number
  columnsMobile: number
  columnsTablet: number
  columnsDesktop: number
  eyebrow: HomePromoTextStyle
  title: HomePromoTextStyle
  subtitle: HomePromoTextStyle
  cta: HomePromoTextStyle & { label: string; href: string }
}

export interface HomePromoTileDesign {
  aspect: HomePromoAspectRatio
  radius: number
  imageFit: HomePromoImageFit
  hoverZoom: boolean
  overlay: boolean
  overlayColor: string
  overlayStrength: number
  contentPosition: HomePromoContentPosition
  contentAlign: HomePromoTextAlign
  paddingMobile: number
  paddingDesktop: number
  badge: HomePromoTextStyle & { position: HomePromoBadgePosition; background: string; radius: number }
  title: HomePromoTextStyle & { maxLines: number }
  subtitle: HomePromoTextStyle & { maxLines: number }
}

export interface HomePromoSection {
  id: string
  eyebrow: string | null
  title: string
  subtitle: string | null
  position: number
  is_active: boolean
  starts_at: string | null
  ends_at: string | null
  created_at?: string | null
  design?: unknown
}

export interface HomePromoTile {
  id: string
  section_id: string
  image_url: string
  offer_badge: string | null
  title: string | null
  subtitle: string | null
  link_url: string | null
  position: number
  is_active: boolean
  created_at?: string | null
  design?: unknown
}

export interface HomePromoSectionWithTiles extends HomePromoSection {
  design?: HomePromoSectionDesign
  tiles: Array<HomePromoTile & { design?: HomePromoTileDesign }>
}

const FONT_FAMILIES = ["sans", "serif", "display"] as const
const TEXT_ALIGNS = ["left", "center", "right"] as const
const BADGE_POSITIONS = ["above-title", "top-left", "top-right", "bottom-left", "bottom-right"] as const
const ASPECT_RATIOS = ["4/5", "1/1", "3/4", "16/9"] as const
const IMAGE_FITS = ["cover", "contain"] as const
const CONTENT_POSITIONS = ["top", "center", "bottom"] as const

function createTextStyle(overrides: Partial<HomePromoTextStyle> = {}): HomePromoTextStyle {
  return {
    visible: true,
    font: "sans",
    color: "#0f172a",
    sizeMobile: 12,
    sizeTablet: 13,
    sizeDesktop: 14,
    weight: 400,
    tracking: 0,
    lineHeight: 1.3,
    uppercase: false,
    opacity: 100,
    ...overrides,
  }
}

export function createDefaultHomePromoSectionDesign(): HomePromoSectionDesign {
  return {
    headerAlign: "left",
    background: "transparent",
    paddingTop: 0,
    paddingBottom: 0,
    maxWidth: 0,
    gapMobile: 12,
    gapTablet: 16,
    gapDesktop: 24,
    columnsMobile: 2,
    columnsTablet: 4,
    columnsDesktop: 4,
    eyebrow: createTextStyle({
      color: "#fc2779",
      sizeMobile: 10,
      sizeTablet: 12,
      sizeDesktop: 12,
      weight: 700,
      tracking: 0.2,
      uppercase: true,
    }),
    title: createTextStyle({
      color: "#0f172a",
      sizeMobile: 26,
      sizeTablet: 30,
      sizeDesktop: 36,
      weight: 300,
      tracking: -0.02,
      lineHeight: 1.15,
    }),
    subtitle: createTextStyle({
      color: "#64748b",
      sizeMobile: 12,
      sizeTablet: 13,
      sizeDesktop: 14,
    }),
    cta: {
      ...createTextStyle({
        color: "#fc2779",
        sizeMobile: 12,
        sizeTablet: 14,
        sizeDesktop: 14,
        weight: 700,
        lineHeight: 1.2,
      }),
      label: "View Offers",
      href: "/offers",
    },
  }
}

export function createDefaultHomePromoTileDesign(): HomePromoTileDesign {
  return {
    aspect: "4/5",
    radius: 16,
    imageFit: "cover",
    hoverZoom: true,
    overlay: true,
    overlayColor: "#000000",
    overlayStrength: 80,
    contentPosition: "bottom",
    contentAlign: "left",
    paddingMobile: 12,
    paddingDesktop: 16,
    badge: {
      ...createTextStyle({
        color: "#ffffff",
        sizeMobile: 9,
        sizeTablet: 10,
        sizeDesktop: 10,
        weight: 900,
        tracking: 0.05,
        lineHeight: 1,
        uppercase: true,
      }),
      position: "above-title",
      background: "#fc2779",
      radius: 999,
    },
    title: {
      ...createTextStyle({
        color: "#ffffff",
        sizeMobile: 12,
        sizeTablet: 14,
        sizeDesktop: 16,
        weight: 700,
        lineHeight: 1.2,
      }),
      maxLines: 1,
    },
    subtitle: {
      ...createTextStyle({
        color: "#ffffff",
        sizeMobile: 10,
        sizeTablet: 12,
        sizeDesktop: 12,
        lineHeight: 1.3,
        opacity: 80,
      }),
      maxLines: 2,
    },
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback
}

function asChoice<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && allowed.includes(value as T) ? (value as T) : fallback
}

function asNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

function asInteger(value: unknown, min: number, max: number, fallback: number): number {
  return Math.round(asNumber(value, min, max, fallback))
}

function asColor(value: unknown, fallback: string, allowTransparent = false): string {
  if (typeof value !== "string") return fallback
  const normalized = value.trim().toLowerCase()
  if (allowTransparent && normalized === "transparent") return normalized
  return /^#[0-9a-f]{6}$/.test(normalized) ? normalized : fallback
}

function asText(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== "string") return fallback
  const trimmed = value.trim()
  return trimmed.slice(0, maxLength) || fallback
}

function normalizeTextStyle(raw: unknown, defaults: HomePromoTextStyle): HomePromoTextStyle {
  const value = asRecord(raw)
  return {
    visible: asBoolean(value.visible, defaults.visible),
    font: asChoice(value.font, FONT_FAMILIES, defaults.font),
    color: asColor(value.color, defaults.color),
    sizeMobile: asNumber(value.sizeMobile, 8, 120, defaults.sizeMobile),
    sizeTablet: asNumber(value.sizeTablet, 8, 120, defaults.sizeTablet),
    sizeDesktop: asNumber(value.sizeDesktop, 8, 120, defaults.sizeDesktop),
    weight: asNumber(value.weight, 100, 900, defaults.weight),
    tracking: asNumber(value.tracking, -0.2, 1, defaults.tracking),
    lineHeight: asNumber(value.lineHeight, 0.8, 2.5, defaults.lineHeight),
    uppercase: asBoolean(value.uppercase, defaults.uppercase),
    opacity: asNumber(value.opacity, 0, 100, defaults.opacity),
  }
}

export function parseHomePromoSectionDesign(raw: unknown): HomePromoSectionDesign {
  const defaults = createDefaultHomePromoSectionDesign()
  const value = asRecord(raw)
  const cta = asRecord(value.cta)
  return {
    headerAlign: asChoice(value.headerAlign, TEXT_ALIGNS, defaults.headerAlign),
    background: asColor(value.background, defaults.background, true),
    paddingTop: asNumber(value.paddingTop, 0, 200, defaults.paddingTop),
    paddingBottom: asNumber(value.paddingBottom, 0, 200, defaults.paddingBottom),
    maxWidth: asNumber(value.maxWidth, 0, 1920, defaults.maxWidth),
    gapMobile: asNumber(value.gapMobile, 0, 64, defaults.gapMobile),
    gapTablet: asNumber(value.gapTablet, 0, 64, defaults.gapTablet),
    gapDesktop: asNumber(value.gapDesktop, 0, 64, defaults.gapDesktop),
    columnsMobile: asInteger(value.columnsMobile, 1, 4, defaults.columnsMobile),
    columnsTablet: asInteger(value.columnsTablet, 1, 6, defaults.columnsTablet),
    columnsDesktop: asInteger(value.columnsDesktop, 1, 6, defaults.columnsDesktop),
    eyebrow: normalizeTextStyle(value.eyebrow, defaults.eyebrow),
    title: normalizeTextStyle(value.title, defaults.title),
    subtitle: normalizeTextStyle(value.subtitle, defaults.subtitle),
    cta: {
      ...normalizeTextStyle(cta, defaults.cta),
      label: asText(cta.label, defaults.cta.label, 40),
      href: sanitizeHomeDealLink(typeof cta.href === "string" ? cta.href : "") || defaults.cta.href,
    },
  }
}

export function parseHomePromoTileDesign(raw: unknown): HomePromoTileDesign {
  const defaults = createDefaultHomePromoTileDesign()
  const value = asRecord(raw)
  const badge = asRecord(value.badge)
  const title = asRecord(value.title)
  const subtitle = asRecord(value.subtitle)
  return {
    aspect: asChoice(value.aspect, ASPECT_RATIOS, defaults.aspect),
    radius: asNumber(value.radius, 0, 48, defaults.radius),
    imageFit: asChoice(value.imageFit, IMAGE_FITS, defaults.imageFit),
    hoverZoom: asBoolean(value.hoverZoom, defaults.hoverZoom),
    overlay: asBoolean(value.overlay, defaults.overlay),
    overlayColor: asColor(value.overlayColor, defaults.overlayColor),
    overlayStrength: asNumber(value.overlayStrength, 0, 100, defaults.overlayStrength),
    contentPosition: asChoice(value.contentPosition, CONTENT_POSITIONS, defaults.contentPosition),
    contentAlign: asChoice(value.contentAlign, TEXT_ALIGNS, defaults.contentAlign),
    paddingMobile: asNumber(value.paddingMobile, 0, 48, defaults.paddingMobile),
    paddingDesktop: asNumber(value.paddingDesktop, 0, 64, defaults.paddingDesktop),
    badge: {
      ...normalizeTextStyle(badge, defaults.badge),
      position: asChoice(badge.position, BADGE_POSITIONS, defaults.badge.position),
      background: asColor(badge.background, defaults.badge.background),
      radius: asNumber(badge.radius, 0, 999, defaults.badge.radius),
    },
    title: {
      ...normalizeTextStyle(title, defaults.title),
      maxLines: asInteger(title.maxLines, 1, 3, defaults.title.maxLines),
    },
    subtitle: {
      ...normalizeTextStyle(subtitle, defaults.subtitle),
      maxLines: asInteger(subtitle.maxLines, 1, 3, defaults.subtitle.maxLines),
    },
  }
}

export const OFFER_BADGE_PRESETS = [
  'UP TO 10% OFF',
  'UP TO 20% OFF',
  'UP TO 30% OFF',
  'UP TO 40% OFF',
  'UP TO 50% OFF',
  'FLAT 10% OFF',
  'FLAT 20% OFF',
  'BUY 2 GET 1',
  'FREE GIFT',
] as const

export function sanitizeHomeDealLink(raw?: string | null): string {
  const value = (raw || '').trim()
  if (!value) return ''
  if (value.startsWith('/') && !value.startsWith('//')) return value
  try {
    const parsed = new URL(value)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString()
  } catch {
    return ''
  }
  return ''
}

export function isHomePromoSectionLive(
  section: Pick<HomePromoSection, 'is_active' | 'starts_at' | 'ends_at'>,
  now = Date.now()
): boolean {
  if (!section.is_active) return false
  if (section.starts_at) {
    const start = Date.parse(section.starts_at)
    if (!Number.isFinite(start) || start > now) return false
  }
  if (section.ends_at) {
    const end = Date.parse(section.ends_at)
    if (!Number.isFinite(end) || end <= now) return false
  }
  return true
}

function compareOrder(
  a: { position?: number | null; created_at?: string | null; id: string },
  b: { position?: number | null; created_at?: string | null; id: string }
) {
  const posDiff = Number(a.position ?? 0) - Number(b.position ?? 0)
  if (posDiff !== 0) return posDiff
  const timeDiff = Date.parse(a.created_at || '') - Date.parse(b.created_at || '')
  if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff
  return a.id.localeCompare(b.id)
}

export function groupHomePromoSections(
  sections: HomePromoSection[],
  tiles: HomePromoTile[],
  now = Date.now()
): HomePromoSectionWithTiles[] {
  const tilesBySection = new Map<string, HomePromoTile[]>()
  for (const tile of tiles) {
    if (!tile.is_active || !tile.image_url?.trim()) continue
    const list = tilesBySection.get(tile.section_id) || []
    list.push(tile)
    tilesBySection.set(tile.section_id, list)
  }

  return sections
    .filter((section) => isHomePromoSectionLive(section, now))
    .sort(compareOrder)
    .map((section) => ({
      ...section,
      design: parseHomePromoSectionDesign(section.design),
      tiles: (tilesBySection.get(section.id) || [])
        .slice()
        .sort(compareOrder)
        .map((tile) => ({ ...tile, design: parseHomePromoTileDesign(tile.design) })),
    }))
    .filter((section) => section.tiles.length > 0)
}

export function groupAdminHomePromoSections(
  sections: HomePromoSection[],
  tiles: HomePromoTile[]
): HomePromoSectionWithTiles[] {
  const tilesBySection = new Map<string, HomePromoTile[]>()
  for (const tile of tiles) {
    const list = tilesBySection.get(tile.section_id) || []
    list.push(tile)
    tilesBySection.set(tile.section_id, list)
  }

  return sections
    .slice()
    .sort(compareOrder)
    .map((section) => ({
      ...section,
      design: parseHomePromoSectionDesign(section.design),
      tiles: (tilesBySection.get(section.id) || [])
        .slice()
        .sort(compareOrder)
        .map((tile) => ({ ...tile, design: parseHomePromoTileDesign(tile.design) })),
    }))
}
