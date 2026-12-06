"use server"

import { revalidatePath } from "next/cache"
import { requireAdmin } from "@/lib/admin"
import { createAdminClient } from "@/utils/supabase/admin"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function revalidateQaTargets(productId?: string | null) {
    revalidatePath("/admin/qa")
    revalidatePath("/admin")
    if (productId) {
        revalidatePath(`/products/${productId}`)
    }
}

export async function adminAnswerProductQuestion(input: { questionId: string; answer: string }) {
    const { user } = await requireAdmin()

    const questionId = String(input.questionId || "").trim()
    if (!UUID_REGEX.test(questionId)) {
        return { ok: false as const, error: "Invalid question ID" }
    }

    const answer = String(input.answer || "").replace(/\s+/g, " ").trim()
    if (answer.length < 4 || answer.length > 600) {
        return { ok: false as const, error: "Please write an answer between 4 and 600 characters" }
    }

    const db = await createAdminClient()
    const nowIso = new Date().toISOString()

    const { data, error } = await db
        .from("product_questions")
        .update({
            answer,
            answered_by: "The Makeup Store Specialist",
            answered_by_user_id: user.id,
            answered_at: nowIso,
            is_official: true,
            is_published: true,
        })
        .eq("id", questionId)
        .select("id, product_id, answer, answered_by, answered_at, is_official, is_published")
        .maybeSingle()

    if (error || !data) {
        return { ok: false as const, error: "Could not save answer right now" }
    }

    revalidateQaTargets(data.product_id)
    return {
        ok: true as const,
        item: data,
    }
}

export async function adminToggleQuestionPublish(input: { questionId: string; isPublished: boolean }) {
    await requireAdmin()

    const questionId = String(input.questionId || "").trim()
    if (!UUID_REGEX.test(questionId)) {
        return { ok: false as const, error: "Invalid question ID" }
    }

    const db = await createAdminClient()
    const { data, error } = await db
        .from("product_questions")
        .update({ is_published: Boolean(input.isPublished) })
        .eq("id", questionId)
        .select("id, product_id, is_published")
        .maybeSingle()

    if (error || !data) {
        return { ok: false as const, error: "Could not update visibility" }
    }

    revalidateQaTargets(data.product_id)
    return {
        ok: true as const,
        isPublished: Boolean(data.is_published),
    }
}

export async function adminDeleteProductQuestion(questionIdRaw: string) {
    await requireAdmin()

    const questionId = String(questionIdRaw || "").trim()
    if (!UUID_REGEX.test(questionId)) {
        return { ok: false as const, error: "Invalid question ID" }
    }

    const db = await createAdminClient()
    const { data: existing } = await db
        .from("product_questions")
        .select("product_id")
        .eq("id", questionId)
        .maybeSingle()

    const { error } = await db
        .from("product_questions")
        .delete()
        .eq("id", questionId)

    if (error) {
        return { ok: false as const, error: "Could not delete question" }
    }

    revalidateQaTargets(existing?.product_id)
    return { ok: true as const }
}
