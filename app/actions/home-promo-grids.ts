"use server"

import { revalidatePath, revalidateTag } from "next/cache"
import { requireAdmin } from "@/lib/admin"
import {
  parseHomePromoSectionDesign,
  parseHomePromoTileDesign,
  sanitizeHomeDealLink,
} from "@/lib/home-promo-grids"
import { deleteStoreImage, uploadStoreImage } from "@/lib/storage"

function parseOptionalDate(value: FormDataEntryValue | null): string | null {
  const raw = typeof value === "string" ? value.trim() : ""
  if (!raw) return null
  const ms = Date.parse(raw)
  if (!Number.isFinite(ms)) throw new Error("Invalid schedule date")
  return new Date(ms).toISOString()
}

function parsePosition(value: FormDataEntryValue | null): number {
  const parsed = Number.parseInt(typeof value === "string" ? value : "0", 10)
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0
}

function parseTrimmedText(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function parseDesignObject(formData: FormData): { ok: true; value: unknown } | { ok: false } {
  const raw = formData.get("design")
  if (typeof raw !== "string" || !raw.trim()) return { ok: true, value: {} }
  try {
    return { ok: true, value: JSON.parse(raw) }
  } catch {
    return { ok: false }
  }
}

function revalidateHomeDeals() {
  revalidatePath("/admin/home-deals")
  revalidatePath("/")
  revalidateTag("storefront-discovery-catalog", { expire: 0 })
}

export async function createHomePromoSection(formData: FormData) {
  const { supabase } = await requireAdmin()

  const title = parseTrimmedText(formData.get("title"))
  if (!title) return { success: false, message: "Section title is required" }

  let starts_at: string | null
  let ends_at: string | null
  try {
    starts_at = parseOptionalDate(formData.get("starts_at"))
    ends_at = parseOptionalDate(formData.get("ends_at"))
  } catch (err) {
    return { success: false, message: err instanceof Error ? err.message : "Invalid schedule date" }
  }

  if (starts_at && ends_at && Date.parse(ends_at) <= Date.parse(starts_at)) {
    return { success: false, message: "End time must be after start time" }
  }

  const designInput = parseDesignObject(formData)
  if (!designInput.ok) return { success: false, message: "Invalid design settings" }

  const { data, error } = await supabase
    .from("home_promo_sections")
    .insert({
      eyebrow: parseTrimmedText(formData.get("eyebrow")),
      title,
      subtitle: parseTrimmedText(formData.get("subtitle")),
      position: parsePosition(formData.get("position")),
      is_active: formData.get("is_active") === "on",
      starts_at,
      ends_at,
      design: parseHomePromoSectionDesign(designInput.value),
    })
    .select("id")
    .single()

  if (error) return { success: false, message: error.message }
  revalidateHomeDeals()
  return { success: true, id: data?.id }
}

export async function updateHomePromoSection(id: string, formData: FormData) {
  const { supabase } = await requireAdmin()

  const title = parseTrimmedText(formData.get("title"))
  if (!title) return { success: false, message: "Section title is required" }

  let starts_at: string | null
  let ends_at: string | null
  try {
    starts_at = parseOptionalDate(formData.get("starts_at"))
    ends_at = parseOptionalDate(formData.get("ends_at"))
  } catch (err) {
    return { success: false, message: err instanceof Error ? err.message : "Invalid schedule date" }
  }

  if (starts_at && ends_at && Date.parse(ends_at) <= Date.parse(starts_at)) {
    return { success: false, message: "End time must be after start time" }
  }

  const designInput = parseDesignObject(formData)
  if (!designInput.ok) return { success: false, message: "Invalid design settings" }

  const { error } = await supabase
    .from("home_promo_sections")
    .update({
      eyebrow: parseTrimmedText(formData.get("eyebrow")),
      title,
      subtitle: parseTrimmedText(formData.get("subtitle")),
      position: parsePosition(formData.get("position")),
      is_active: formData.get("is_active") === "on",
      starts_at,
      ends_at,
      design: parseHomePromoSectionDesign(designInput.value),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)

  if (error) return { success: false, message: error.message }
  revalidateHomeDeals()
  revalidatePath(`/admin/home-deals/${id}/edit`)
  return { success: true }
}

export async function toggleHomePromoSection(id: string, current: boolean) {
  const { supabase } = await requireAdmin()
  const { error } = await supabase
    .from("home_promo_sections")
    .update({ is_active: !current, updated_at: new Date().toISOString() })
    .eq("id", id)

  if (error) return { success: false, message: error.message }
  revalidateHomeDeals()
  return { success: true }
}

export async function deleteHomePromoSection(id: string) {
  const { supabase } = await requireAdmin()
  const { data: tiles } = await supabase
    .from("home_promo_tiles")
    .select("image_url")
    .eq("section_id", id)

  const { error } = await supabase.from("home_promo_sections").delete().eq("id", id)
  if (error) return { success: false, message: error.message }

  for (const tile of tiles || []) {
    if (tile.image_url) {
      await deleteStoreImage(tile.image_url).catch(() => {})
    }
  }

  revalidateHomeDeals()
  return { success: true }
}

export async function createHomePromoTile(sectionId: string, formData: FormData) {
  const { supabase } = await requireAdmin()

  const file = formData.get("image") as File | null
  let image_url = parseTrimmedText(formData.get("image_url"))
  if (file && file.size > 0) {
    try {
      image_url = await uploadStoreImage("home-deals", file)
    } catch (err) {
      return { success: false, message: err instanceof Error ? err.message : "Image upload failed" }
    }
  }
  if (!image_url) return { success: false, message: "Tile image is required" }

  const rawLink = parseTrimmedText(formData.get("link_url"))
  const safeLink = sanitizeHomeDealLink(rawLink)
  if (rawLink && !safeLink) {
    return { success: false, message: "Link must start with / or https://" }
  }

  const designInput = parseDesignObject(formData)
  if (!designInput.ok) return { success: false, message: "Invalid design settings" }

  const { error } = await supabase.from("home_promo_tiles").insert({
    section_id: sectionId,
    image_url,
    offer_badge: parseTrimmedText(formData.get("offer_badge")),
    title: parseTrimmedText(formData.get("title")),
    subtitle: parseTrimmedText(formData.get("subtitle")),
    link_url: safeLink || null,
    position: parsePosition(formData.get("position")),
    is_active: formData.get("is_active") === "on",
    design: parseHomePromoTileDesign(designInput.value),
  })

  if (error) return { success: false, message: error.message }
  revalidateHomeDeals()
  return { success: true }
}

export async function updateHomePromoTile(id: string, formData: FormData) {
  const { supabase } = await requireAdmin()

  const { data: existing } = await supabase
    .from("home_promo_tiles")
    .select("image_url")
    .eq("id", id)
    .maybeSingle()

  const file = formData.get("image") as File | null
  let newUploadedUrl: string | null = null
  if (file && file.size > 0) {
    try {
      newUploadedUrl = await uploadStoreImage("home-deals", file)
    } catch (err) {
      return { success: false, message: err instanceof Error ? err.message : "Image upload failed" }
    }
  }

  const rawLink = parseTrimmedText(formData.get("link_url"))
  const safeLink = sanitizeHomeDealLink(rawLink)
  if (rawLink && !safeLink) {
    return { success: false, message: "Link must start with / or https://" }
  }

  const image_url = newUploadedUrl || parseTrimmedText(formData.get("image_url")) || existing?.image_url
  if (!image_url) return { success: false, message: "Tile image is required" }

  const designInput = parseDesignObject(formData)
  if (!designInput.ok) return { success: false, message: "Invalid design settings" }

  const { error } = await supabase
    .from("home_promo_tiles")
    .update({
      image_url,
      offer_badge: parseTrimmedText(formData.get("offer_badge")),
      title: parseTrimmedText(formData.get("title")),
      subtitle: parseTrimmedText(formData.get("subtitle")),
      link_url: safeLink || null,
      position: parsePosition(formData.get("position")),
      is_active: formData.get("is_active") === "on",
      design: parseHomePromoTileDesign(designInput.value),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)

  if (error) return { success: false, message: error.message }

  if (newUploadedUrl && existing?.image_url && existing.image_url !== newUploadedUrl) {
    await deleteStoreImage(existing.image_url).catch(() => {})
  }

  revalidateHomeDeals()
  revalidatePath(`/admin/home-deals/tiles/${id}/edit`)
  return { success: true }
}

export async function toggleHomePromoTile(id: string, current: boolean) {
  const { supabase } = await requireAdmin()
  const { error } = await supabase
    .from("home_promo_tiles")
    .update({ is_active: !current, updated_at: new Date().toISOString() })
    .eq("id", id)

  if (error) return { success: false, message: error.message }
  revalidateHomeDeals()
  return { success: true }
}

export async function deleteHomePromoTile(id: string) {
  const { supabase } = await requireAdmin()
  const { data: existing } = await supabase
    .from("home_promo_tiles")
    .select("image_url")
    .eq("id", id)
    .maybeSingle()

  const { error } = await supabase.from("home_promo_tiles").delete().eq("id", id)
  if (error) return { success: false, message: error.message }

  if (existing?.image_url) {
    await deleteStoreImage(existing.image_url).catch(() => {})
  }

  revalidateHomeDeals()
  return { success: true }
}
