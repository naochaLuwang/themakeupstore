import { createClient } from "@/utils/supabase/server"
import { redirect } from "next/navigation"
import { ProfileContent } from "./profile-content"
import { getMyGiftCards } from "@/app/actions/gift-cards"
import { getLoyaltyData } from "@/app/actions/loyalty"
import { getMyStockAlerts } from "@/app/actions/stock-alerts"
import { readUserWalletBalance } from "@/lib/gift-cards-server"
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

  let profileRes: any, ordersCountRes: any, storePurchasesRes: any, wishlistRes: any, addressesRes: any, unreadNotificationsRes: any, totalSpentRes: any, recentOrdersRes: any, giftCards: any, loyaltyData: any, stockAlerts: any[] = [], vouchersRes: any, walletBalance = 0
  const nowIso = new Date().toISOString()
  try {
    [profileRes, ordersCountRes, storePurchasesRes, wishlistRes, addressesRes, unreadNotificationsRes, totalSpentRes, recentOrdersRes, giftCards, loyaltyData, stockAlerts, vouchersRes, walletBalance] = await Promise.all([
      supabase.from("profiles").select("full_name, created_at, is_admin, member_code").eq("id", user.id).single(),
      supabase.from("orders").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      supabase
        .from("pos_store_purchases")
        .select("id, grand_total, returned_total, status")
        .eq("user_id", user.id)
        .neq("status", "voided"),
      supabase.from("wishlist").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      supabase.from("user_addresses").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      supabase.from("user_notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("is_read", false),
      supabase.from("orders").select("total").eq("user_id", user.id).neq("status", "cancelled"),
      supabase.from("orders").select(`
        id, created_at, status, total, payment_status, delivered_at,
        order_items (id, product_id, product_name, quantity, unit_price)
      `).eq("user_id", user.id).order("created_at", { ascending: false }).limit(3),
      getMyGiftCards(),
      getLoyaltyData(),
      getMyStockAlerts().catch(() => []),
      supabase
        .from("promo_codes")
        .select("id, code, discount_type, discount_value, min_order_amount, expires_at, welcome_source, usage_limit, used_count")
        .eq("assigned_user_id", user.id)
        .eq("is_active", true)
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        .order("expires_at", { ascending: true, nullsFirst: false })
        .limit(8),
      readUserWalletBalance(user.id),
    ])
  } catch {
    profileRes = { data: null }
    ordersCountRes = { count: 0 }
    storePurchasesRes = { data: [] }
    wishlistRes = { count: 0 }
    addressesRes = { count: 0 }
    unreadNotificationsRes = { count: 0 }
    totalSpentRes = { data: [] }
    recentOrdersRes = { data: [] }
    giftCards = []
    loyaltyData = null
    stockAlerts = []
    vouchersRes = { data: [] }
  }

  const orders = recentOrdersRes.data || []
  const productIds = [...new Set(
    orders.flatMap((o: any) => o.order_items || []).map((i: any) => i.product_id).filter(Boolean)
  )]

  const thumbMap: Record<string, string> = {}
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
  const storePurchasesList = (storePurchasesRes?.data || []) as Array<{
    id: string
    grand_total: number | string
    returned_total: number | string
    status: string
  }>
  const ordersCount = (ordersCountRes.count ?? 0) + storePurchasesList.length
  const wishlistCount = wishlistRes.count ?? 0
  const addressesCount = addressesRes.count ?? 0
  const unreadNotificationsCount = unreadNotificationsRes?.count ?? 0
  const onlineSpent =
    totalSpentRes.data?.reduce((sum: number, o: any) => sum + Number(o.total), 0) ?? 0
  const storeSpent = storePurchasesList.reduce(
    (sum, s) => sum + Math.max(0, Number(s.grand_total || 0) - Number(s.returned_total || 0)),
    0,
  )
  const totalSpent = onlineSpent + storeSpent
  const personalVouchers = (vouchersRes?.data || []).filter((v: any) =>
    v.usage_limit == null || Number(v.used_count || 0) < Number(v.usage_limit)
  )

  return (
    <ProfileContent
      profile={profile}
      user={{ email: user.email || "", id: user.id }}
      ordersCount={ordersCount}
      wishlistCount={wishlistCount}
      addressesCount={addressesCount}
      unreadNotificationsCount={unreadNotificationsCount}
      stockAlerts={stockAlerts}
      personalVouchers={personalVouchers}
      totalSpent={totalSpent}
      recentOrders={orders}
      thumbMap={thumbMap}
      giftCards={giftCards}
      loyaltyData={loyaltyData}
      walletBalance={walletBalance}
      beautyProfile={beautyProfile}
    />
  )
}
