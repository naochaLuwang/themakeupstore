"use client"

import { useState } from "react"
import Image from "next/image"
import { Star, CheckCircle2, ThumbsUp } from "lucide-react"

interface ReviewCardProps {
    review: {
        id: string
        user_name: string
        rating: number
        title?: string | null
        comment: string
        is_verified?: boolean | null
        variant_title?: string | null
        reviewer_skin_type?: string | null
        reviewer_skin_tone?: string | null
        photo_urls?: string[] | null
        helpful_count?: number | null
        created_at: string
    }
    voted?: boolean
    onToggleHelpful?: (reviewId: string) => void
    onPhotoClick?: (url: string) => void
}

export function ReviewCard({ review, voted = false, onToggleHelpful, onPhotoClick }: ReviewCardProps) {
    const [expanded, setExpanded] = useState(false)
    const formattedDate = new Date(review.created_at).toLocaleDateString("en-IN", {
        year: "numeric",
        month: "short",
        day: "numeric",
    })
    const isLongComment = review.comment?.length > 150
    const photos = Array.isArray(review.photo_urls) ? review.photo_urls.filter(Boolean) : []
    const helpfulCount = Number(review.helpful_count || 0)

    return (
        <div className="border border-gray-100 rounded-xl p-3.5 mb-3 bg-white">
            <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-full bg-[#fc2779] flex items-center justify-center text-white text-sm font-bold shrink-0">
                    {(review.user_name || "U").charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-xs font-bold text-gray-800 truncate">{review.user_name}</p>
                            {review.is_verified && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full shrink-0">
                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                    Verified
                                </span>
                            )}
                        </div>
                        <span className="text-[10px] text-gray-400 shrink-0">{formattedDate}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                        <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((s) => (
                                <Star
                                    key={s}
                                    className={`w-2.5 h-2.5 ${s <= review.rating ? "fill-yellow-400 text-yellow-400" : "text-gray-200"}`}
                                />
                            ))}
                        </div>
                        {review.variant_title && (
                            <span className="text-[10px] font-medium text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                                Shade: {review.variant_title}
                            </span>
                        )}
                        {(review.reviewer_skin_type || review.reviewer_skin_tone) && (
                            <span className="text-[10px] font-medium text-[#fc2779] bg-pink-50 px-2 py-0.5 rounded-full">
                                {[review.reviewer_skin_type ? `${review.reviewer_skin_type} skin` : null, review.reviewer_skin_tone].filter(Boolean).join(" · ")}
                            </span>
                        )}
                    </div>
                </div>
            </div>

            {review.title && (
                <p className="text-xs font-semibold text-gray-800 mt-2.5">{review.title}</p>
            )}

            <p className={`text-xs text-gray-600 leading-relaxed mt-1 ${expanded ? "" : "line-clamp-3"}`}>
                {review.comment}
            </p>

            {isLongComment && (
                <button
                    type="button"
                    onClick={() => setExpanded(!expanded)}
                    className="text-[#fc2779] text-[11px] font-semibold mt-1"
                >
                    {expanded ? "Show less" : "Read more"}
                </button>
            )}

            {photos.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2.5">
                    {photos.map((url, idx) => (
                        <button
                            key={`${url}-${idx}`}
                            type="button"
                            onClick={() => onPhotoClick?.(url)}
                            className="relative w-16 h-16 rounded-lg overflow-hidden border border-gray-200 bg-gray-50 shrink-0 hover:opacity-90 transition-opacity"
                        >
                            <Image src={url} alt={`Customer photo ${idx + 1}`} fill sizes="64px" className="object-cover" />
                        </button>
                    ))}
                </div>
            )}

            {onToggleHelpful && (
                <div className="mt-2.5 pt-2 border-t border-gray-50 flex items-center justify-between">
                    <button
                        type="button"
                        onClick={() => onToggleHelpful(review.id)}
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border transition-colors ${
                            voted
                                ? "border-[#fc2779]/40 bg-pink-50 text-[#fc2779]"
                                : "border-gray-200 text-gray-500 hover:bg-gray-50"
                        }`}
                    >
                        <ThumbsUp className="w-3 h-3" />
                        Helpful{helpfulCount > 0 ? ` (${helpfulCount})` : ""}
                    </button>
                </div>
            )}
        </div>
    )
}
