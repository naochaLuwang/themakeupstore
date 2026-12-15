'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { deleteStoreImage, uploadStoreImage, validateImageFile } from '@/lib/storage'
import { rateLimit } from '@/lib/rate-limit'

const reviewLimiter = rateLimit('product-review', { windowMs: 60_000, max: 5 })
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function submitProductReview(formData: FormData) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) {
    return { ok: false as const, error: 'Please sign in to submit a review' }
  }
  if (!reviewLimiter.check(`user:${user.id}`).success) {
    return { ok: false as const, error: 'Too many review submissions. Please try again in a minute.' }
  }

  const productId = String(formData.get('productId') || '').trim()
  if (!UUID_REGEX.test(productId)) {
    return { ok: false as const, error: 'Invalid product' }
  }

  const rating = Number(formData.get('rating'))
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false as const, error: 'Please select a star rating from 1 to 5' }
  }

  const title = String(formData.get('title') || '').trim().slice(0, 100)
  const comment = String(formData.get('comment') || '').trim().slice(0, 500)
  if (comment.length < 10) {
    return { ok: false as const, error: 'Please write at least 10 characters in your review' }
  }

  const requestedVariantTitle = String(formData.get('variantTitle') || '').trim().slice(0, 80) || null

  const photoFiles = formData
    .getAll('photos')
    .filter((entry): entry is File => entry instanceof File && entry.size > 0)
    .slice(0, 3)

  for (const file of photoFiles) {
    try {
      validateImageFile(file)
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : 'Invalid photo upload' }
    }
  }

  const db = await createAdminClient()

  const [{ data: existing }, { data: purchasedItems }, { data: profile }] = await Promise.all([
    db.from('product_reviews')
      .select('id')
      .eq('product_id', productId)
      .eq('user_id', user.id)
      .limit(1),
    db.from('order_items')
      .select('variant_title, orders!inner(user_id, status)')
      .eq('product_id', productId)
      .eq('orders.user_id', user.id)
      .neq('orders.status', 'cancelled')
      .limit(5),
    db.from('profiles')
      .select('full_name')
      .eq('id', user.id)
      .maybeSingle(),
  ])

  if (existing && existing.length > 0) {
    return { ok: false as const, error: 'You have already reviewed this product' }
  }

  const isVerified = Boolean(purchasedItems && purchasedItems.length > 0)
  const purchasedVariantTitle = purchasedItems?.find((i: { variant_title?: string | null }) => i.variant_title)?.variant_title || null
  const finalVariantTitle = requestedVariantTitle || purchasedVariantTitle || null

  const uploadedUrls: string[] = []
  try {
    for (const file of photoFiles) {
      const url = await uploadStoreImage(`reviews/${productId}`, file)
      uploadedUrls.push(url)
    }
  } catch (err) {
    await Promise.allSettled(uploadedUrls.map((url) => deleteStoreImage(url)))
    return { ok: false as const, error: err instanceof Error ? err.message : 'Failed to upload review photos' }
  }

  const displayName =
    String(profile?.full_name || '').trim() ||
    String(user.user_metadata?.full_name || '').trim() ||
    'Verified Shopper'

  const { data: reviewId, error: reviewErr } = await db.rpc('submit_product_review', {
    p_user_id: user.id,
    p_product_id: productId,
    p_user_name: displayName.slice(0, 80),
    p_rating: rating,
    p_title: title || null,
    p_comment: comment,
    p_variant_title: finalVariantTitle,
    p_photo_urls: uploadedUrls,
    p_is_verified: isVerified,
  })

  if (reviewErr || !reviewId) {
    console.error('Product review submission failed', { code: reviewErr?.code, message: reviewErr?.message })
    await Promise.allSettled(uploadedUrls.map((url) => deleteStoreImage(url)))
    if (reviewErr?.message.includes('already reviewed')) {
      return { ok: false as const, error: 'You have already reviewed this product' }
    }
    return { ok: false as const, error: 'Could not save your review and reward. Please try again.' }
  }

  revalidatePath(`/products/${productId}`)
  revalidatePath('/admin/reviews')
  return { ok: true as const, coinsAwarded: 20 }
}

export async function toggleReviewHelpful(reviewId: string) {
  if (!UUID_REGEX.test(reviewId || '')) {
    return { ok: false as const, error: 'Invalid review ID' }
  }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { ok: false as const, error: 'Sign in to mark reviews helpful' }
  }

  const { data, error } = await supabase.rpc('toggle_review_helpful', {
    p_review_id: reviewId,
  })

  if (error || !data) {
    return { ok: false as const, error: error?.message || 'Could not update vote' }
  }

  return {
    ok: true as const,
    voted: Boolean((data as { voted?: boolean }).voted),
    helpfulCount: Number((data as { helpful_count?: number }).helpful_count || 0),
  }
}
