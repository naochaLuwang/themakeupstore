import type { LucideIcon } from "lucide-react"

export type SidebarBadgeKey = "orders" | "returns" | "reviews" | "messages" | "qa"

export interface SidebarItem {
    title: string
    href: string
    icon: LucideIcon
    keywords?: string[]
    badgeKey?: SidebarBadgeKey
    quickCreateHref?: string
    quickCreateLabel?: string
}

export interface SidebarGroup {
    id: string
    label: string
    defaultOpen?: boolean
    items: SidebarItem[]
}

export type SidebarCounts = Partial<Record<SidebarBadgeKey, number>>

/**
 * Picks the most specific matching nav href so sibling routes like
 * /admin/purchase and /admin/purchase/list never highlight together.
 */
export function resolveActiveHref(
    pathname: string,
    items: ReadonlyArray<{ href: string }>,
): string | null {
    if (!pathname) return null
    let bestHref: string | null = null

    for (const item of items) {
        const href = item.href
        const matches =
            href === "/admin"
                ? pathname === "/admin"
                : pathname === href || pathname.startsWith(href + "/")

        if (matches && (!bestHref || href.length > bestHref.length)) {
            bestHref = href
        }
    }

    return bestHref
}

export function filterSidebarGroups(
    groups: ReadonlyArray<SidebarGroup>,
    query: string,
): SidebarGroup[] {
    const q = query.trim().toLowerCase()
    if (!q) return [...groups]

    const result: SidebarGroup[] = []
    for (const group of groups) {
        const matchingItems = group.items.filter((item) => {
            if (item.title.toLowerCase().includes(q)) return true
            if (item.href.toLowerCase().includes(q)) return true
            return Boolean(item.keywords?.some((kw) => kw.toLowerCase().includes(q)))
        })
        if (matchingItems.length > 0) {
            result.push({ ...group, items: matchingItems })
        }
    }
    return result
}
