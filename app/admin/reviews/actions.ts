"use server"

import { revalidatePath } from "next/cache"
import { requireAdmin } from "@/lib/admin"
import { deleteStoreImage } from "@/lib/storage"

function revalidateReviewTargets(productId?: string | null) {
    revalidatePath("/admin/reviews")
    if (productId) {
        revalidatePath(`/products/${productId}`)
    }
    revalidatePath("/")
}

export async function approveReview(formData: FormData) {
    const { supabase } = await requireAdmin()
    const id = String(formData.get("id") || "").trim()
    if (!id) return

    const { data, error } = await supabase
        .from("product_reviews")
        .update({ is_approved: true })
        .eq("id", id)
        .select("product_id")
        .maybeSingle()

    if (error) {
        console.error("Approval Error:", error.message)
        return
    }

    revalidateReviewTargets(data?.product_id)
}

export async function toggleVerification(reviewId: string, currentStatus: boolean) {
    const { supabase } = await requireAdmin()
    const { data } = await supabase
        .from("product_reviews")
        .update({ is_verified: !currentStatus })
        .eq("id", reviewId)
        .select("product_id")
        .maybeSingle()

    revalidateReviewTargets(data?.product_id)
}

export async function deleteReview(reviewId: string) {
    const { supabase } = await requireAdmin()
    const { data: review } = await supabase
        .from("product_reviews")
        .select("product_id, photo_urls")
        .eq("id", reviewId)
        .maybeSingle()

    const { error } = await supabase
        .from("product_reviews")
        .delete()
        .eq("id", reviewId)

    if (error) {
        console.error("Delete review error:", error.message)
        return
    }

    const photoUrls = Array.isArray(review?.photo_urls)
        ? review.photo_urls.filter((url): url is string => typeof url === "string" && url.length > 0)
        : []

    if (photoUrls.length > 0) {
        await Promise.allSettled(photoUrls.map((url) => deleteStoreImage(url)))
    }

    revalidateReviewTargets(review?.product_id)
}
