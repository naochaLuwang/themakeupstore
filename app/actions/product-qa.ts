"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { rateLimit } from "@/lib/rate-limit"

const qaLimiter = rateLimit("product-qa", { windowMs: 60_000, max: 5 })
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface ProductQuestionRow {
    id: string
    product_id: string
    user_name: string
    question: string
    answer: string | null
    answered_by: string | null
    answered_at: string | null
    is_official: boolean
    created_at: string
}

export async function getProductQuestions(productId: string): Promise<ProductQuestionRow[]> {
    if (!UUID_REGEX.test(productId || "")) return []
    const supabase = await createClient()
    const { data, error } = await supabase
        .from("product_questions")
        .select("id, product_id, user_name, question, answer, answered_by, answered_at, is_official, created_at")
        .eq("product_id", productId)
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(20)

    if (error) return []
    return (data || []) as ProductQuestionRow[]
}

export async function askProductQuestion(input: { productId: string; question: string }) {
    const productId = String(input.productId || "").trim()
    if (!UUID_REGEX.test(productId)) {
        return { ok: false as const, error: "Invalid product" }
    }

    const question = String(input.question || "").replace(/\s+/g, " ").trim()
    if (question.length < 6 || question.length > 400) {
        return { ok: false as const, error: "Please enter a question between 6 and 400 characters" }
    }

    const auth = await createClient()
    const {
        data: { user },
    } = await auth.auth.getUser()

    if (!user) {
        return { ok: false as const, error: "Please sign in to ask a question" }
    }
    if (!qaLimiter.check(`user:${user.id}`).success) {
        return { ok: false as const, error: "Too many questions submitted. Please wait a minute and try again." }
    }

    const db = await createAdminClient()
    const { data: profile } = await db
        .from("profiles")
        .select("full_name")
        .eq("id", user.id)
        .maybeSingle()

    const displayName =
        String(profile?.full_name || "").trim() ||
        String(user.user_metadata?.full_name || "").trim() ||
        "Beauty Shopper"

    const { data: inserted, error } = await db
        .from("product_questions")
        .insert({
            product_id: productId,
            user_id: user.id,
            user_name: displayName.slice(0, 80),
            question,
            is_published: true,
        })
        .select("id, product_id, user_name, question, answer, answered_by, answered_at, is_official, created_at")
        .single()

    if (error || !inserted) {
        return { ok: false as const, error: "Could not submit your question right now" }
    }

    revalidatePath(`/products/${productId}`)
    return { ok: true as const, item: inserted as ProductQuestionRow }
}

export async function answerProductQuestion(input: { questionId: string; answer: string }) {
    const questionId = String(input.questionId || "").trim()
    if (!UUID_REGEX.test(questionId)) {
        return { ok: false as const, error: "Invalid question" }
    }

    const answer = String(input.answer || "").replace(/\s+/g, " ").trim()
    if (answer.length < 4 || answer.length > 600) {
        return { ok: false as const, error: "Please write an answer between 4 and 600 characters" }
    }

    const auth = await createClient()
    const {
        data: { user },
    } = await auth.auth.getUser()

    if (!user) {
        return { ok: false as const, error: "Please sign in to answer" }
    }

    const db = await createAdminClient()
    const [{ data: qRow }, { data: profile }] = await Promise.all([
        db.from("product_questions").select("id, product_id, answer").eq("id", questionId).maybeSingle(),
        db.from("profiles").select("full_name, is_admin, user_type").eq("id", user.id).maybeSingle(),
    ])

    if (!qRow) {
        return { ok: false as const, error: "Question not found" }
    }

    const isAdmin = Boolean(profile?.is_admin || profile?.user_type === "admin")
    if (!isAdmin) {
        const { data: purchase } = await db
            .from("order_items")
            .select("id, orders!inner(user_id, status)")
            .eq("product_id", qRow.product_id)
            .eq("orders.user_id", user.id)
            .neq("orders.status", "cancelled")
            .limit(1)

        if (!purchase || purchase.length === 0) {
            return { ok: false as const, error: "Only store specialists or verified buyers can answer questions" }
        }
    }

    const answeredBy = isAdmin
        ? "The Makeup Store Specialist"
        : `${String(profile?.full_name || "Verified Buyer").trim().slice(0, 60)} (Verified Buyer)`

    const nowIso = new Date().toISOString()
    const { error } = await db
        .from("product_questions")
        .update({
            answer,
            answered_by: answeredBy,
            answered_by_user_id: user.id,
            answered_at: nowIso,
            is_official: isAdmin,
        })
        .eq("id", questionId)

    if (error) {
        return { ok: false as const, error: "Could not save answer" }
    }

    revalidatePath(`/products/${qRow.product_id}`)
    return {
        ok: true as const,
        answer,
        answered_by: answeredBy,
        answered_at: nowIso,
        is_official: isAdmin,
    }
}
