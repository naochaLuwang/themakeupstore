"use server"

import { revalidatePath, revalidateTag } from "next/cache"
import { requireAdmin } from "@/lib/admin"
import { getZeroStockVariantIds, notifyNewlyRestockedVariants } from "@/lib/restock-alerts"

const ALLOWED_LEGAL_KEYS = new Set([
  "terms_and_conditions",
  "privacy_policy",
  "return_policy",
])

export async function getAdminPushDevices() {
  const { supabase } = await requireAdmin()
  const { data: rows, error } = await supabase
    .from("push_subscriptions")
    .select("id, user_id, fcm_token, platform, created_at")
    .order("created_at", { ascending: false })

  if (error) throw new Error(error.message)

  const list = (rows || []) as Array<{
    id: string
    user_id: string
    fcm_token: string | null
    platform: string | null
    created_at: string
  }>
  const ids = [...new Set(list.map((d) => d.user_id).filter(Boolean))]
  const { data: profiles, error: profileError } = ids.length
    ? await supabase.from("profiles").select("id, full_name").in("id", ids)
    : { data: [], error: null }

  if (profileError) throw new Error(profileError.message)

  const names = new Map(
    ((profiles || []) as Array<{ id: string; full_name: string | null }>).map((p) => [p.id, p])
  )

  return list.map((d) => ({
    ...d,
    profiles: names.get(d.user_id),
  }))
}

export async function deleteAdminPushDevice(deviceId: string) {
  if (!deviceId || typeof deviceId !== "string") {
    return { ok: false as const, error: "Invalid device ID" }
  }
  const { supabase } = await requireAdmin()
  const { error } = await supabase.from("push_subscriptions").delete().eq("id", deviceId)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath("/admin/broadcast")
  return { ok: true as const }
}

export async function getDeliveryRadiusConfig(): Promise<string | null> {
  const { supabase } = await requireAdmin()
  const { data } = await supabase
    .from("site_settings")
    .select("content")
    .eq("key", "delivery_radius_config")
    .maybeSingle()
  return data?.content || null
}

export async function saveDeliveryRadiusConfig(contentJson: string) {
  const { supabase } = await requireAdmin()
  let parsed: unknown
  try {
    parsed = JSON.parse(contentJson)
  } catch {
    return { ok: false as const, error: "Invalid radius configuration payload" }
  }
  if (!parsed || typeof parsed !== "object") {
    return { ok: false as const, error: "Invalid radius configuration object" }
  }

  const { error } = await supabase.from("site_settings").upsert(
    {
      key: "delivery_radius_config",
      content: JSON.stringify(parsed),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  )

  if (error) return { ok: false as const, error: error.message }
  revalidatePath("/admin/shipping")
  revalidatePath("/checkout")
  return { ok: true as const }
}

export async function saveAdminLegalSetting(settingKey: string, content: string) {
  if (!ALLOWED_LEGAL_KEYS.has(settingKey)) {
    return { ok: false as const, error: "Unsupported policy key" }
  }
  const { supabase } = await requireAdmin()
  const { error } = await supabase.from("site_settings").upsert(
    {
      key: settingKey,
      content: String(content || ""),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  )
  if (error) return { ok: false as const, error: error.message }
  revalidatePath("/admin/settings/legal")
  revalidatePath(`/legal/${settingKey}`)
  return { ok: true as const }
}

export async function setAdminMessageStatus(
  messageId: string,
  nextStatus: "read" | "unread"
) {
  if (!messageId || (nextStatus !== "read" && nextStatus !== "unread")) {
    return { ok: false as const, error: "Invalid message status request" }
  }
  const { supabase } = await requireAdmin()
  const { error } = await supabase
    .from("contact_messages")
    .update({ status: nextStatus })
    .eq("id", messageId)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath("/admin/messages")
  revalidatePath("/admin")
  return { ok: true as const, status: nextStatus }
}

export async function bulkUpdateVariantStock(
  updates: Array<{ id: string; stock: number }>
) {
  if (!Array.isArray(updates) || updates.length === 0) {
    return { ok: false as const, error: "No stock changes provided" }
  }
  const cleaned = updates.map((u) => ({
    id: String(u.id || "").trim(),
    stock: Math.floor(Number(u.stock)),
  }))

  for (const row of cleaned) {
    if (!row.id || !Number.isFinite(row.stock) || row.stock < 0) {
      return { ok: false as const, error: "Stock quantities must be 0 or higher" }
    }
  }

  const { supabase } = await requireAdmin()
  const zeroStockIds = await getZeroStockVariantIds(
    supabase,
    cleaned.filter((row) => row.stock > 0).map((row) => row.id)
  )

  const batchSize = 25
  for (let i = 0; i < cleaned.length; i += batchSize) {
    const chunk = cleaned.slice(i, i + batchSize)
    const results = await Promise.all(
      chunk.map((row) =>
        supabase.from("product_variants").update({ stock: row.stock }).eq("id", row.id)
      )
    )
    const failed = results.find((r) => r.error)
    if (failed?.error) {
      return { ok: false as const, error: failed.error.message }
    }
  }

  if (zeroStockIds.length > 0) {
    await notifyNewlyRestockedVariants(supabase, zeroStockIds)
  }

  revalidatePath("/admin/inventory")
  revalidatePath("/admin/stock")
  revalidatePath("/admin/products")
  revalidateTag("storefront-discovery-catalog", { expire: 0 })
  return { ok: true as const, updatedCount: cleaned.length }
}
