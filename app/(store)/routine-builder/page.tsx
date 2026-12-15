import type { Metadata } from "next"
import { createClient } from "@/utils/supabase/server"
import { searchStoreCatalog } from "@/lib/storefront-catalog-server"
import { RoutineBuilderClient } from "@/components/store/routine-builder-client"
import {
  sanitizeBeautyProfile,
  type BeautyConcernOption,
  type SkinTypeOption,
} from "@/lib/beauty-profile"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "3-Step Routine Builder | THE MAKEUP STORE WANGKHEI",
  description:
    "Build a personalized 3-step skincare routine matched to your skin type, concern, and budget with live Wangkhei Store inventory.",
}

export default async function RoutineBuilderPage() {
  const catalogPromise = searchStoreCatalog({
    q: "",
    categories: [],
    brands: [],
    ingredients: [],
    price: "",
    inStock: true,
    onSale: false,
    sort: "newest",
  })
  const profilePromise = (async () => {
    try {
      const supabase = await createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) return null
      const { data: profile } = await supabase
        .from("profiles")
        .select("skin_type, skin_tone, skin_concerns")
        .eq("id", user.id)
        .maybeSingle()
      if (!profile) return null
      return sanitizeBeautyProfile({
        skinType: profile.skin_type,
        skinTone: profile.skin_tone,
        skinConcerns: profile.skin_concerns,
      })
    } catch {
      return null
    }
  })()

  const [catalog, beautyProfile] = await Promise.all([catalogPromise, profilePromise])

  const initialSkinType = (beautyProfile?.skinType as SkinTypeOption | null) ?? null
  const initialConcern = (beautyProfile?.skinConcerns?.[0] as BeautyConcernOption | undefined) ?? null
  const savedProfileActive = Boolean(initialSkinType || initialConcern)

  return (
    <RoutineBuilderClient
      products={catalog.products}
      categories={catalog.facets.categories}
      flashSales={catalog.sales}
      userTier={catalog.userTier ?? null}
      initialSkinType={initialSkinType}
      initialConcern={initialConcern}
      savedProfileActive={savedProfileActive}
    />
  )
}
