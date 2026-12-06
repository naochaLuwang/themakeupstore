"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/utils/supabase/server"
import { sanitizeBeautyProfile, type BeautyProfileData } from "@/lib/beauty-profile"

export async function updateBeautyProfile(input: BeautyProfileData) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { ok: false as const, error: "Please sign in to save your beauty profile" }
    }

    const clean = sanitizeBeautyProfile(input)
    const { error } = await supabase
        .from("profiles")
        .update({
            skin_type: clean.skinType,
            skin_tone: clean.skinTone,
            skin_concerns: clean.skinConcerns,
        })
        .eq("id", user.id)

    if (error) {
        return { ok: false as const, error: error.message || "Could not update beauty profile" }
    }

    revalidatePath("/profile")
    return { ok: true as const, profile: clean }
}
