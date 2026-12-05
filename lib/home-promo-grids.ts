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
}

export interface HomePromoSectionWithTiles extends HomePromoSection {
  tiles: HomePromoTile[]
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
      tiles: (tilesBySection.get(section.id) || []).slice().sort(compareOrder),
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
      tiles: (tilesBySection.get(section.id) || []).slice().sort(compareOrder),
    }))
}
