import { createClient } from "@/utils/supabase/server"
import { redirect } from "next/navigation"
import { ProfileContent } from "./profile-content"
import { getMyGiftCards } from "@/app/actions/gift-cards"
import { getLoyaltyData } from "@/app/actions/loyalty"
import { getMyStockAlerts } from "@/app/actions/stock-alerts"
import type { BeautyProfileData } from "@/lib/beauty-profile"

export default async function ProfileData() {
  let supabase: any
  try {
    supabase = await createClient()
  } catch {
    redirect("/login")
  }

  let user = null
  try {
    const { data } = await supabase.auth.getUser()
    user = data.user
  } catch {
    redirect("/login")
  }
  if (!user) redirect("/login")

  let profileRes: any, ordersCountRes: any, wishlistRes: any, addressesRes: any, unreadNotificationsRes: any, recentNotificationsRes: any, totalSpentRes: any, recentOrdersRes: any, giftCards: any, loyaltyData: any, stockAlerts: any[] = []
  try {
    [profileRes, ordersCountRes, wishlistRes, addressesRes, unreadNotificationsRes, recentNotificationsRes, totalSpentRes, recentOrdersRes, giftCards, loyaltyData, stockAlerts] = await Promise.all([
      supabase.from("profiles").select("full_name, created_at, is_admin").eq("id", user.id).single(),
      supabase.from("orders").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      supabase.from("wishlist").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      supabase.from("user_addresses").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      supabase.from("user_notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("is_read", false),
      supabase
        .from("user_notifications")
        .select("id, title, body, type, link_url, image_url, is_read, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase.from("orders").select("total").eq("user_id", user.id).neq("status", "cancelled"),
      supabase.from("orders").select(`
        id, created_at, status, total, payment_status, delivered_at,
        order_items (id, product_id, product_name, quantity, unit_price)
      `).eq("user_id", user.id).order("created_at", { ascending: false }).limit(3),
      getMyGiftCards(),
      getLoyaltyData(),
      getMyStockAlerts().catch(() => []),
    ])
  } catch {
    profileRes = { data: null }
    ordersCountRes = { count: 0 }
    wishlistRes = { count: 0 }
    addressesRes = { count: 0 }
    unreadNotificationsRes = { count: 0 }
    recentNotificationsRes = { data: [] }
    totalSpentRes = { data: [] }
    recentOrdersRes = { data: [] }
    giftCards = []
    loyaltyData = null
    stockAlerts = []
  }

  const orders = recentOrdersRes.data || []
  const productIds = [...new Set(
    orders.flatMap((o: any) => o.order_items || []).map((i: any) => i.product_id).filter(Boolean)
  )]

  let thumbMap: Record<string, string> = {}
  if (productIds.length > 0) {
    const { data: products } = await supabase
      .from("products")
      .select("id, thumbnail_url")
      .in("id", productIds)
    if (products) {
      for (const p of products) thumbMap[p.id] = p.thumbnail_url
    }
  }

  const profile = profileRes.data
  let beautyProfile: BeautyProfileData | null = null
  try {
    const { data: bp } = await supabase
      .from("profiles")
      .select("skin_type, skin_tone, skin_concerns")
      .eq("id", user.id)
      .maybeSingle()
    if (bp) {
      beautyProfile = {
        skinType: bp.skin_type ?? null,
        skinTone: bp.skin_tone ?? null,
        skinConcerns: Array.isArray(bp.skin_concerns) ? bp.skin_concerns : [],
      }
    }
  } catch {
    beautyProfile = null
  }
  const ordersCount = ordersCountRes.count ?? 0
  const wishlistCount = wishlistRes.count ?? 0
  const addressesCount = addressesRes.count ?? 0
  const unreadNotificationsCount = unreadNotificationsRes?.count ?? 0
  const totalSpent = totalSpentRes.data?.reduce((sum: number, o: any) => sum + Number(o.total), 0) ?? 0

  return (
    <ProfileContent
      profile={profile}
      user={{ email: user.email || "", id: user.id }}
      ordersCount={ordersCount}
      wishlistCount={wishlistCount}
      addressesCount={addressesCount}
      unreadNotificationsCount={unreadNotificationsCount}
      recentNotifications={recentNotificationsRes?.data || []}
      stockAlerts={stockAlerts}
      totalSpent={totalSpent}
      recentOrders={orders}
      thumbMap={thumbMap}
      giftCards={giftCards}
      loyaltyData={loyaltyData}
      beautyProfile={beautyProfile}
    />
  )
}
