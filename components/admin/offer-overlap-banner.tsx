import Link from "next/link"
import { AlertTriangle } from "lucide-react"
import type { OfferKind, OfferOverlapWarning } from "@/lib/admin-offer-overlaps"

const KIND_BADGE: Record<OfferKind, string> = {
    promo: "Promo",
    flash: "Flash",
    bxgy: "BXGY",
}

export function OfferOverlapBanner({
    overlaps,
    focusKind,
}: {
    overlaps: OfferOverlapWarning[]
    focusKind?: OfferKind
}) {
    const relevant = focusKind
        ? overlaps.filter((item) => item.a.kind === focusKind || item.b.kind === focusKind)
        : overlaps

    if (relevant.length === 0) return null

    const visible = relevant.slice(0, 4)
    const remaining = relevant.length - visible.length

    return (
        <section
            aria-label="Overlapping offer warnings"
            className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 shadow-sm"
        >
            <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-sm font-semibold text-amber-950">
                            {relevant.length} overlapping active or scheduled campaign{relevant.length === 1 ? "" : "s"}
                        </h2>
                        <span className="text-xs text-amber-800">
                            Review dates or exclusions to avoid unintended discount stacking
                        </span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-amber-900">
                        {visible.map((item) => (
                            <li key={item.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <Link href={item.a.href} className="font-semibold underline hover:text-amber-950">
                                    [{KIND_BADGE[item.a.kind]}] {item.a.title}
                                </Link>
                                <span className="text-amber-700">×</span>
                                <Link href={item.b.href} className="font-semibold underline hover:text-amber-950">
                                    [{KIND_BADGE[item.b.kind]}] {item.b.title}
                                </Link>
                                <span className="text-amber-800">
                                    · {item.reason} ({item.windowLabel})
                                </span>
                            </li>
                        ))}
                    </ul>
                    {remaining > 0 && (
                        <p className="text-xs font-medium text-amber-800">+{remaining} more overlap{remaining === 1 ? "" : "s"}</p>
                    )}
                </div>
            </div>
        </section>
    )
}
