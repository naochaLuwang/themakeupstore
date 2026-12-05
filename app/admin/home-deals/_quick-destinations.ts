import type { SupabaseClient } from "@supabase/supabase-js"
import type { QuickDestination } from "./tile-form"

export async function loadQuickDestinations(supabase: SupabaseClient): Promise<QuickDestination[]> {
  const staticLinks: QuickDestination[] = [
    { label: "Offers", href: "/offers" },
    { label: "New Arrivals", href: "/new-arrivals" },
    { label: "Shop All", href: "/shop" },
    { label: "Fun Size Minis", href: "/fun-size" },
    { label: "Exclusive", href: "/exclusive" },
    { label: "Essentials", href: "/essentials" },
  ]

  const { data: cats } = await supabase
    .from("categories")
    .select("name, slug, parent:parent_id(slug)")
    .eq("is_active", true)
    .order("name")
    .limit(12)

  const dynamicLinks: QuickDestination[] = (cats || []).map((c: { name: string; slug: string; parent?: { slug?: string } | { slug?: string }[] | null }) => {
    const parentSlug = Array.isArray(c.parent) ? c.parent[0]?.slug : c.parent?.slug
    const prefix = parentSlug === "exclusive" || parentSlug === "essentials" ? parentSlug : "category"
    return { label: c.name, href: `/${prefix}/${c.slug}` }
  })

  return [...staticLinks, ...dynamicLinks]
}
