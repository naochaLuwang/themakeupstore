import type { MetadataRoute } from "next"
import { createClient } from "@supabase/supabase-js"
import { SITE_URL } from "@/lib/site-agent-metadata"

export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/shop`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/new-arrivals`, lastModified: now, changeFrequency: "daily", priority: 0.85 },
    { url: `${SITE_URL}/brands`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/categories`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/offers`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/fun-size`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${SITE_URL}/skincare-accessories`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${SITE_URL}/routine-builder`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/about-us`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/contact`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/legal/return_policy`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_URL}/legal/privacy_policy`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_URL}/legal/terms_and_conditions`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
  ]

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!supabaseUrl || !supabaseAnonKey) {
    return staticRoutes
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const [{ data: products }, { data: categories }] = await Promise.all([
      supabase.from("products").select("id, updated_at").eq("status", "active").limit(5000),
      supabase
        .from("categories")
        .select("slug, parent_id, parent:parent_id(slug)")
        .eq("is_active", true)
        .limit(1000),
    ])

    const productRoutes: MetadataRoute.Sitemap = (products || []).map((p) => ({
      url: `${SITE_URL}/products/${p.id}`,
      lastModified: p.updated_at ? new Date(p.updated_at) : now,
      changeFrequency: "weekly",
      priority: 0.7,
    }))

    const categoryRoutes: MetadataRoute.Sitemap = (categories || []).map((c) => {
      const parentObj = Array.isArray(c.parent) ? c.parent[0] : c.parent
      const parentSlug = parentObj?.slug
      const path =
        !c.parent_id && c.slug !== "exclusive" && c.slug !== "essentials"
          ? `/category/${c.slug}`
          : parentSlug === "exclusive"
            ? `/exclusive/${c.slug}`
            : parentSlug === "essentials"
              ? `/essentials/${c.slug}`
              : `/categories/${c.slug}`
      return {
        url: `${SITE_URL}${path}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.6,
      }
    })

    return [...staticRoutes, ...productRoutes, ...categoryRoutes]
  } catch {
    return staticRoutes
  }
}
