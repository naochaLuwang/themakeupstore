"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/utils/supabase/server"

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function deleteSavedAddress(addressId: string): Promise<
  | { ok: true; nextDefaultId: string | null }
  | { ok: false; error: string }
> {
  const cleanId = String(addressId || "").trim()
  if (!UUID_PATTERN.test(cleanId)) {
    return { ok: false, error: "Invalid address ID" }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { ok: false, error: "Please sign in to manage your addresses" }
  }

  const { data: target, error: readErr } = await supabase
    .from("user_addresses")
    .select("id, is_default")
    .eq("id", cleanId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (readErr) {
    return { ok: false, error: "Could not verify saved address" }
  }
  if (!target) {
    return { ok: false, error: "Address not found" }
  }

  const { error: deleteErr } = await supabase
    .from("user_addresses")
    .delete()
    .eq("id", cleanId)
    .eq("user_id", user.id)

  if (deleteErr) {
    return { ok: false, error: "Could not delete saved address" }
  }

  let nextDefaultId: string | null = null
  if (target.is_default) {
    const { data: remaining } = await supabase
      .from("user_addresses")
      .select("id")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)

    const fallbackId = remaining?.[0]?.id
    if (fallbackId) {
      const { error: promoteErr } = await supabase
        .from("user_addresses")
        .update({ is_default: true })
        .eq("id", fallbackId)
        .eq("user_id", user.id)

      if (!promoteErr) {
        nextDefaultId = fallbackId
      }
    }
  }

  try {
    revalidatePath("/profile/addresses")
    revalidatePath("/profile")
    revalidatePath("/checkout")
  } catch {
    /* ignore outside Next.js request context */
  }

  return { ok: true, nextDefaultId }
}
