"use server"

import { revalidatePath } from "next/cache"
import { requireAdmin } from "@/lib/admin"
import { SKIN_TYPES } from "@/lib/beauty-profile"

export interface BeautyTagUpdate {
    id: string
    skin_types: string[]
    fragrance_free: "unknown" | "yes" | "no"
}

const MAX_ROWS_PER_SAVE = 500
const CHUNK_SIZE = 25

export async function saveBeautyTags(updates: BeautyTagUpdate[]) {
    const { supabase } = await requireAdmin()
    if (!Array.isArray(updates) || updates.length === 0) return { success: false as const, message: "Nothing to save" }
    if (updates.length > MAX_ROWS_PER_SAVE) {
        return { success: false as const, message: `Save at most ${MAX_ROWS_PER_SAVE} products at once` }
    }

    let saved = 0
    const failed: string[] = []
    for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
        const chunk = updates.slice(i, i + CHUNK_SIZE)
        const results = await Promise.all(
            chunk.map(async (u) => {
                const tagged = Array.isArray(u.skin_types) ? u.skin_types : []
                const { error } = await supabase
                    .from("products")
                    .update({
                        skin_types: SKIN_TYPES.filter((t) => tagged.includes(t)),
                        fragrance_free: u.fragrance_free === "yes" ? true : u.fragrance_free === "no" ? false : null,
                    })
                    .eq("id", String(u.id))
                return { id: u.id, ok: !error }
            })
        )
        for (const r of results) {
            if (r.ok) saved++
            else failed.push(r.id)
        }
    }

    revalidatePath("/admin/beauty-tags")
    revalidatePath("/products", "layout")
    return failed.length === 0
        ? { success: true as const, saved }
        : { success: false as const, saved, failed, message: `${failed.length} product(s) could not be saved` }
}
