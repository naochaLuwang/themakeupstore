"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { createClient } from "@/utils/supabase/client"
import { Star, ArrowLeft, X, Loader2, ChevronLeft, ChevronRight, Camera, CheckCircle2 } from "lucide-react"
import { ReviewCard } from "./review-card"
import { submitProductReview, toggleReviewHelpful } from "@/app/actions/reviews"
import { compressImageForUpload } from "@/lib/image-compress"
import { computeRatingDistribution, doesReviewMatchProfile, filterReviews, type ReviewFilterMode, type ReviewRow } from "@/lib/review-utils"
import type { BeautyProfileData } from "@/lib/beauty-profile"

interface ReviewVariantOption {
    id: string
    title?: string | null
}

interface ReviewModalProps {
    visible: boolean
    productId: string
    variants?: ReviewVariantOption[]
    defaultOpenSubmit?: boolean
    defaultVariantTitle?: string | null
    beautyProfile?: BeautyProfileData | null
    initialFilterMode?: ReviewFilterMode
    onClose: () => void
}

export function ReviewModal({
    visible,
    productId,
    variants = [],
    defaultOpenSubmit = false,
    defaultVariantTitle = null,
    beautyProfile = null,
    initialFilterMode = "all",
    onClose,
}: ReviewModalProps) {
    const supabase = createClient()
    const [reviews, setReviews] = useState<ReviewRow[]>([])
    const [votedIds, setVotedIds] = useState<Set<string>>(new Set())
    const [loading, setLoading] = useState(true)
    const [submitting, setSubmitting] = useState(false)
    const [showSubmitForm, setShowSubmitForm] = useState(false)
    const [submittedPending, setSubmittedPending] = useState(false)
    const [rating, setRating] = useState<number | null>(null)
    const [title, setTitle] = useState("")
    const [comment, setComment] = useState("")
    const [variantTitle, setVariantTitle] = useState("")
    const [photoFiles, setPhotoFiles] = useState<Array<{ file: File; preview: string }>>([])
    const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
    const [user, setUser] = useState<{ id: string } | null>(null)
    const [filterMode, setFilterMode] = useState<ReviewFilterMode>("all")
    const [starFilter, setStarFilter] = useState<number | null>(null)
    const [currentPage, setCurrentPage] = useState(0)
    const [reviewNotice, setReviewNotice] = useState<{ type: "error" | "info"; text: string } | null>(null)
    const REVIEWS_PER_PAGE = 8

    useEffect(() => {
        if (!visible) return
        const matchedVariant = defaultVariantTitle
            ? variants.find((v) => v.title?.trim().toLowerCase() === defaultVariantTitle.trim().toLowerCase())?.title?.trim() || defaultVariantTitle.trim()
            : ""
        setCurrentPage(0)
        setShowSubmitForm(Boolean(defaultOpenSubmit))
        setSubmittedPending(false)
        setRating(null)
        setTitle("")
        setComment("")
        setVariantTitle(matchedVariant)
        setFilterMode(initialFilterMode || "all")
        setStarFilter(null)
        setPhotoFiles((prev) => {
            prev.forEach((p) => URL.revokeObjectURL(p.preview))
            return []
        })
        fetchReviews()
        loadUserVotes()
    }, [visible, productId, defaultOpenSubmit, defaultVariantTitle])

    useEffect(() => {
        if (!visible) return
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose()
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [visible, onClose])

    const fetchReviews = async () => {
        try {
            setLoading(true)
            const { data, error } = await supabase
                .from("product_reviews")
                .select("id, user_name, rating, title, comment, is_verified, variant_title, reviewer_skin_type, reviewer_skin_tone, photo_urls, helpful_count, created_at")
                .eq("product_id", productId)
                .eq("is_approved", true)
                .order("created_at", { ascending: false })

            if (error) throw error
            setReviews(data || [])
        } catch (error) {
            console.error("Error fetching reviews:", error)
        } finally {
            setLoading(false)
        }
    }

    const loadUserVotes = async () => {
        const { data: { user: u } } = await supabase.auth.getUser()
        setUser(u)
        if (!u?.id) return
        try {
            const { data } = await supabase
                .from("review_helpful_votes")
                .select("review_id")
                .eq("user_id", u.id)
            if (data) {
                setVotedIds(new Set(data.map((r: { review_id: string }) => r.review_id)))
            }
        } catch { /* ignore */ }
    }

    const distribution = useMemo(() => computeRatingDistribution(reviews), [reviews])

    const hasBeautyProfile = Boolean(beautyProfile && (beautyProfile.skinType || beautyProfile.skinTone))
    const profileMatchCount = useMemo(
        () => (hasBeautyProfile ? reviews.filter((r) => doesReviewMatchProfile(r, beautyProfile)).length : 0),
        [reviews, hasBeautyProfile, beautyProfile]
    )

    const filteredReviews = useMemo(
        () => filterReviews(reviews, { mode: filterMode, star: starFilter, beautyProfile }),
        [reviews, filterMode, starFilter, beautyProfile]
    )

    const handlePhotoPick = async (files: FileList | null) => {
        if (!files || files.length === 0) return
        const remaining = 3 - photoFiles.length
        if (remaining <= 0) {
            setReviewNotice({ type: "info", text: "You can upload up to 3 photos per review." })
            return
        }
        setReviewNotice(null)
        const selected = Array.from(files).slice(0, remaining)
        const compressed = await Promise.all(selected.map((file) => compressImageForUpload(file)))
        const picked = compressed.map((file) => ({
            file,
            preview: URL.createObjectURL(file),
        }))
        setPhotoFiles((prev) => [...prev, ...picked])
    }

    const removePhotoAt = (idx: number) => {
        setPhotoFiles((prev) => {
            const target = prev[idx]
            if (target) URL.revokeObjectURL(target.preview)
            return prev.filter((_, i) => i !== idx)
        })
    }

    const handleSubmitReview = async () => {
        if (!user?.id || !rating || comment.trim().length < 10) return
        setReviewNotice(null)
        try {
            setSubmitting(true)
            const fd = new FormData()
            fd.set("productId", productId)
            fd.set("rating", String(rating))
            fd.set("title", title.trim())
            fd.set("comment", comment.trim())
            if (variantTitle) fd.set("variantTitle", variantTitle)
            for (const p of photoFiles) {
                fd.append("photos", p.file)
            }

            const res = await submitProductReview(fd)
            if (!res.ok) {
                setReviewNotice({ type: "error", text: res.error })
                return
            }

            setRating(null)
            setTitle("")
            setComment("")
            setVariantTitle("")
            photoFiles.forEach((p) => URL.revokeObjectURL(p.preview))
            setPhotoFiles([])
            setShowSubmitForm(false)
            setSubmittedPending(true)
            fetchReviews()
        } catch {
            setReviewNotice({ type: "error", text: "Failed to submit review" })
        } finally {
            setSubmitting(false)
        }
    }

    const handleToggleHelpful = async (reviewId: string) => {
        if (!user?.id) {
            setReviewNotice({ type: "info", text: "Sign in to vote on reviews." })
            return
        }
        setReviewNotice(null)
        const res = await toggleReviewHelpful(reviewId)
        if (!res.ok) {
            setReviewNotice({ type: "error", text: res.error })
            return
        }
        setVotedIds((prev) => {
            const next = new Set(prev)
            if (res.voted) next.add(reviewId)
            else next.delete(reviewId)
            return next
        })
        setReviews((prev) =>
            prev.map((r) => (r.id === reviewId ? { ...r, helpful_count: res.helpfulCount } : r))
        )
    }

    const paginatedReviews = filteredReviews.slice(
        currentPage * REVIEWS_PER_PAGE,
        (currentPage + 1) * REVIEWS_PER_PAGE
    )
    const totalPages = Math.ceil(filteredReviews.length / REVIEWS_PER_PAGE)

    if (!visible) return null

    const distinctVariantTitles = [...new Set(variants.map((v) => String(v.title || "").trim()).filter(Boolean))]

    return (
        <div
            className="fixed inset-0 z-50 bg-white flex flex-col"
            role="dialog"
            aria-modal="true"
            aria-label="Customer reviews"
            data-state="open"
        >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-4 pt-12 pb-3 border-b border-gray-100">
                <button onClick={onClose} className="flex items-center gap-1 text-gray-800">
                    <ArrowLeft className="w-5 h-5" />
                    <span className="text-sm font-medium">Back</span>
                </button>
                <span className="text-sm font-semibold text-gray-900">Customer Reviews</span>
                <div className="w-12" />
            </div>

            <div className="flex-1 overflow-y-auto max-w-3xl w-full mx-auto">
                {/* Rating Summary + Distribution Bars */}
                <div className="mx-4 mt-4 p-4 border border-gray-100 rounded-xl bg-gray-50/70 space-y-4">
                    <div className="flex items-center gap-4">
                        <div className="text-center min-w-[64px]">
                            <span className="text-3xl font-black text-gray-900">
                                {distribution.average > 0 ? distribution.average.toFixed(1) : "-"}
                            </span>
                            <div className="flex items-center justify-center gap-0.5 mt-1">
                                {[1, 2, 3, 4, 5].map((s) => (
                                    <Star
                                        key={s}
                                        className={`w-3.5 h-3.5 ${s <= Math.round(distribution.average) ? "fill-yellow-400 text-yellow-400" : "text-gray-200"}`}
                                    />
                                ))}
                            </div>
                            <p className="text-[11px] text-gray-400 mt-1">
                                {distribution.total} {distribution.total === 1 ? "review" : "reviews"}
                            </p>
                        </div>

                        <div className="flex-1 space-y-1">
                            {([5, 4, 3, 2, 1] as const).map((star) => {
                                const count = distribution.counts[star]
                                const pct = distribution.total > 0 ? Math.round((count / distribution.total) * 100) : 0
                                const selected = starFilter === star
                                return (
                                    <button
                                        key={star}
                                        type="button"
                                        onClick={() => {
                                            setStarFilter(selected ? null : star)
                                            setCurrentPage(0)
                                        }}
                                        className={`w-full flex items-center gap-2 text-[11px] rounded px-1 py-0.5 transition-colors ${
                                            selected ? "bg-pink-50 font-bold text-[#fc2779]" : "text-gray-600 hover:bg-white"
                                        }`}
                                    >
                                        <span className="w-6 text-left">{star}★</span>
                                        <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                                            <div
                                                className={`h-full rounded-full ${selected ? "bg-[#fc2779]" : "bg-amber-400"}`}
                                                style={{ width: `${pct}%` }}
                                            />
                                        </div>
                                        <span className="w-8 text-right text-gray-400 tabular-nums">{count}</span>
                                    </button>
                                )
                            })}
                        </div>

                        {user?.id && (
                            <div className="shrink-0 flex flex-col items-center gap-0.5">
                                <button
                                    onClick={() => setShowSubmitForm(!showSubmitForm)}
                                    className="border border-[#fc2779] rounded-lg px-3 py-2 flex items-center gap-1 bg-white hover:bg-pink-50"
                                >
                                    {showSubmitForm ? (
                                        <X className="w-3.5 h-3.5 text-[#fc2779]" />
                                    ) : (
                                        <Star className="w-3.5 h-3.5 text-[#fc2779]" />
                                    )}
                                    <span className="text-[11px] font-bold text-[#fc2779]">
                                        {showSubmitForm ? "Cancel" : "Write"}
                                    </span>
                                </button>
                                {!showSubmitForm && (
                                    <span className="text-[9px] font-semibold text-[#fc2779]">Earn 20 M Coins</span>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Customer Photos Gallery Strip */}
                    {distribution.allPhotos.length > 0 && (
                        <div className="pt-3 border-t border-gray-200/70">
                            <p className="text-[11px] font-bold text-gray-700 mb-2">
                                Customer Photos ({distribution.allPhotos.length})
                            </p>
                            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                                {distribution.allPhotos.slice(0, 12).map((p, idx) => (
                                    <button
                                        key={`${p.reviewId}-${idx}`}
                                        type="button"
                                        onClick={() => setLightboxUrl(p.url)}
                                        className="w-16 h-16 rounded-lg overflow-hidden border border-gray-200 shrink-0"
                                    >
                                        <img src={p.url} alt="" className="w-full h-full object-cover" />
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {reviewNotice && (
                    <p
                        role="status"
                        className={`mx-4 mt-3 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                            reviewNotice.type === "error"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                    >
                        {reviewNotice.text}
                    </p>
                )}

                {submittedPending && (
                    <div className="mx-4 mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-emerald-800">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div>
                            <p className="font-semibold">Review submitted — pending approval</p>
                            <p className="text-[11px] text-emerald-700 mt-0.5">
                                Your review will appear publicly here once verified by our moderation team. 20 M Coins have been added to your rewards wallet.
                            </p>
                        </div>
                    </div>
                )}

                {/* Filter Chips */}
                {reviews.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 px-4 mt-3">
                        {([
                            { id: "all", label: `All (${reviews.length})` },
                            ...(hasBeautyProfile
                                ? [{ id: "matches_me" as const, label: `Reviews Like Me (${profileMatchCount})` }]
                                : []),
                            { id: "with_photos", label: `With Photos (${distribution.photoCount})` },
                            { id: "verified", label: `Verified Buyers (${distribution.verifiedCount})` },
                        ] as const).map((chip) => (
                            <button
                                key={chip.id}
                                type="button"
                                onClick={() => {
                                    setFilterMode(chip.id)
                                    setCurrentPage(0)
                                }}
                                className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                                    filterMode === chip.id
                                        ? chip.id === "matches_me"
                                            ? "bg-[#fc2779] text-white border-[#fc2779]"
                                            : "bg-gray-900 text-white border-gray-900"
                                        : chip.id === "matches_me"
                                        ? "bg-pink-50 text-[#fc2779] border-pink-200 hover:bg-pink-100/70"
                                        : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                                }`}
                            >
                                {chip.label}
                            </button>
                        ))}
                        {starFilter !== null && (
                            <button
                                type="button"
                                onClick={() => setStarFilter(null)}
                                className="px-2.5 py-1 rounded-full text-xs font-semibold bg-pink-50 text-[#fc2779] border border-pink-200 inline-flex items-center gap-1"
                            >
                                {starFilter}★ only <X className="w-3 h-3" />
                            </button>
                        )}
                    </div>
                )}

                {/* Submit Form */}
                {showSubmitForm && !user?.id && (
                    <div className="mx-4 mt-4 p-4 border border-pink-200 bg-pink-50/70 rounded-xl flex items-center justify-between gap-3">
                        <p className="text-xs font-medium text-gray-800">
                            Sign in to submit your review and earn <span className="font-bold text-[#fc2779]">20 M Coins</span>.
                        </p>
                        <Link
                            href="/login"
                            className="shrink-0 px-3.5 py-2 rounded-lg bg-[#fc2779] text-white text-xs font-bold hover:opacity-95"
                        >
                            Sign In
                        </Link>
                    </div>
                )}

                {showSubmitForm && user?.id && (
                    <div className="mx-4 mt-4 p-4 border border-gray-200 rounded-xl space-y-3 bg-white">
                        <div>
                            <label className="text-xs font-bold text-gray-700">Rating *</label>
                            <div className="flex gap-1 mt-1.5">
                                {[1, 2, 3, 4, 5].map((s) => (
                                    <button key={s} onClick={() => setRating(s)} type="button">
                                        <Star
                                            className={`w-7 h-7 ${rating && s <= rating ? "fill-yellow-400 text-yellow-400" : "text-gray-200"}`}
                                        />
                                    </button>
                                ))}
                            </div>
                        </div>

                        {distinctVariantTitles.length > 0 && (
                            <div>
                                <label className="text-xs font-bold text-gray-700 block">Shade / Variant Used (Optional)</label>
                                <select
                                    value={variantTitle}
                                    onChange={(e) => setVariantTitle(e.target.value)}
                                    className="w-full mt-1.5 px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white outline-none focus:border-gray-400"
                                >
                                    <option value="">Auto-detect or select shade...</option>
                                    {distinctVariantTitles.map((vt) => (
                                        <option key={vt} value={vt}>{vt}</option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div>
                            <label className="text-xs font-bold text-gray-700 block">Title (Optional)</label>
                            <input
                                type="text"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Summarize your review"
                                maxLength={100}
                                className="w-full mt-1.5 px-3 py-2 text-sm border border-gray-200 rounded-lg outline-none focus:border-gray-400"
                            />
                        </div>

                        <div>
                            <label className="text-xs font-bold text-gray-700 block">Review *</label>
                            <textarea
                                value={comment}
                                onChange={(e) => setComment(e.target.value)}
                                placeholder="Share how the shade, texture, or formula worked for you"
                                maxLength={500}
                                rows={4}
                                className="w-full mt-1.5 px-3 py-2 text-sm border border-gray-200 rounded-lg outline-none focus:border-gray-400 resize-none"
                            />
                            <p className="text-[10px] text-gray-400 mt-1 text-right">{comment.length}/500</p>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-gray-700 block mb-1.5">
                                Add Photos / Swatches (Up to 3)
                            </label>
                            <div className="flex flex-wrap items-center gap-2.5">
                                {photoFiles.map((p, idx) => (
                                    <div key={idx} className="relative w-16 h-16 rounded-lg overflow-hidden border border-gray-200">
                                        <img src={p.preview} alt="" className="w-full h-full object-cover" />
                                        <button
                                            type="button"
                                            onClick={() => removePhotoAt(idx)}
                                            className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center"
                                        >
                                            <X className="w-3 h-3" />
                                        </button>
                                    </div>
                                ))}
                                {photoFiles.length < 3 && (
                                    <label className="w-16 h-16 rounded-lg border-2 border-dashed border-gray-200 hover:border-[#fc2779] flex flex-col items-center justify-center gap-1 cursor-pointer text-gray-400 hover:text-[#fc2779] transition-colors">
                                        <Camera className="w-5 h-5" />
                                        <span className="text-[9px] font-semibold">Add</span>
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp,image/avif"
                                            multiple
                                            className="hidden"
                                            onChange={(e) => {
                                                handlePhotoPick(e.target.files)
                                                e.target.value = ""
                                            }}
                                        />
                                    </label>
                                )}
                            </div>
                        </div>

                        <p className="text-[11px] text-gray-400 flex items-start gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                            <span>Verified buyer status is checked automatically. <span className="text-[#fc2779] font-semibold">Earn 20 M Coins when you leave a review.</span></span>
                        </p>

                        <button
                            onClick={handleSubmitReview}
                            disabled={submitting || !rating || comment.trim().length < 10}
                            className="w-full h-11 rounded-lg bg-gray-900 text-white text-xs font-bold disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                            {submitting ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : "Submit Review"}
                        </button>
                    </div>
                )}

                {/* Reviews List */}
                <div className="px-4 mt-4 pb-8">
                    {loading ? (
                        <div className="flex justify-center py-12">
                            <Loader2 className="w-8 h-8 animate-spin text-gray-300" />
                        </div>
                    ) : filteredReviews.length === 0 ? (
                        <div className="flex flex-col items-center py-16 text-gray-400">
                            <p className="text-xs text-gray-400">
                                {reviews.length === 0
                                    ? "No reviews yet. Be the first to review!"
                                    : "No reviews match this filter."}
                            </p>
                        </div>
                    ) : (
                        <>
                            {paginatedReviews.map((review) => (
                                <ReviewCard
                                    key={review.id}
                                    review={review}
                                    voted={votedIds.has(review.id)}
                                    onToggleHelpful={handleToggleHelpful}
                                    onPhotoClick={setLightboxUrl}
                                />
                            ))}

                            {totalPages > 1 && (
                                <div className="flex items-center justify-center gap-4 mt-4">
                                    <button
                                        disabled={currentPage === 0}
                                        onClick={() => setCurrentPage(currentPage - 1)}
                                        className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center disabled:opacity-40"
                                    >
                                        <ChevronLeft className="w-4 h-4" />
                                    </button>
                                    <span className="text-xs font-semibold text-gray-500">
                                        {currentPage + 1} / {totalPages}
                                    </span>
                                    <button
                                        disabled={currentPage === totalPages - 1}
                                        onClick={() => setCurrentPage(currentPage + 1)}
                                        className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center disabled:opacity-40"
                                    >
                                        <ChevronRight className="w-4 h-4" />
                                    </button>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>

            {lightboxUrl && (
                <div
                    onClick={() => setLightboxUrl(null)}
                    className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
                >
                    <button
                        type="button"
                        onClick={() => setLightboxUrl(null)}
                        className="absolute top-6 right-5 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center"
                    >
                        <X className="w-5 h-5" />
                    </button>
                    <img
                        src={lightboxUrl}
                        alt="Customer review photo"
                        onClick={(e) => e.stopPropagation()}
                        className="max-w-full max-h-[85vh] rounded-xl object-contain"
                    />
                </div>
            )}
        </div>
    )
}
