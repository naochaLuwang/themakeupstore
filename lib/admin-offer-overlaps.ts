export type OfferKind = "promo" | "flash" | "bxgy"

export interface OfferWindowCampaign {
    kind: OfferKind
    id: string
    title: string
    scope: "all" | "scoped"
    scopeLabel: string
    scopeKeys?: string[]
    startsAt: string | null
    endsAt: string | null
    href: string
    combinesWithDiscounts?: boolean
}

export interface OfferOverlapWarning {
    id: string
    severity: "high" | "medium"
    reason: string
    windowLabel: string
    a: OfferWindowCampaign
    b: OfferWindowCampaign
}

function parseMs(iso: string | null, fallback: number): number {
    if (!iso) return fallback
    const parsed = Date.parse(iso)
    return Number.isFinite(parsed) ? parsed : fallback
}

function formatIstShort(ms: number): string {
    return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
    }).format(new Date(ms))
}

function scopesCanCollide(a: OfferWindowCampaign, b: OfferWindowCampaign): boolean {
    if (a.scope === "all" || b.scope === "all") return true
    if (!a.scopeKeys?.length || !b.scopeKeys?.length) return true
    const bSet = new Set(b.scopeKeys)
    return a.scopeKeys.some((key) => bSet.has(key))
}

function overlapReason(a: OfferWindowCampaign, b: OfferWindowCampaign): { reason: string; severity: "high" | "medium" } | null {
    // Promo codes are mutually exclusive at checkout (only 1 code allowed per order)
    if (a.kind === "promo" && b.kind === "promo") return null

    if (a.kind === "flash" && b.kind === "flash") {
        if (!scopesCanCollide(a, b)) return null
        return {
            severity: "high",
            reason: "Two flash sales overlap on the same catalog scope",
        }
    }

    if ((a.kind === "promo" && b.kind === "flash") || (a.kind === "flash" && b.kind === "promo")) {
        if (!scopesCanCollide(a, b)) return null
        return {
            severity: "high",
            reason: "Promo code can stack on top of active Flash Sale prices",
        }
    }

    const bxgy = a.kind === "bxgy" ? a : b.kind === "bxgy" ? b : null
    if (bxgy && bxgy.combinesWithDiscounts === false) {
        return null
    }

    if (!scopesCanCollide(a, b)) return null
    return {
        severity: "medium",
        reason: "BXGY combines with discounts during the same window",
    }
}

export function findOfferOverlaps(
    campaigns: OfferWindowCampaign[],
    nowMs = Date.now()
): OfferOverlapWarning[] {
    const activeOrUpcoming = campaigns.filter((c) => {
        const end = parseMs(c.endsAt, Number.POSITIVE_INFINITY)
        return end > nowMs
    })

    const warnings: OfferOverlapWarning[] = []
    for (let i = 0; i < activeOrUpcoming.length; i++) {
        for (let j = i + 1; j < activeOrUpcoming.length; j++) {
            const a = activeOrUpcoming[i]
            const b = activeOrUpcoming[j]
            const aStart = parseMs(a.startsAt, Number.NEGATIVE_INFINITY)
            const aEnd = parseMs(a.endsAt, Number.POSITIVE_INFINITY)
            const bStart = parseMs(b.startsAt, Number.NEGATIVE_INFINITY)
            const bEnd = parseMs(b.endsAt, Number.POSITIVE_INFINITY)

            if (!(aStart < bEnd && bStart < aEnd)) continue

            const evaluated = overlapReason(a, b)
            if (!evaluated) continue

            const overlapStart = Math.max(aStart, bStart, nowMs)
            const overlapEnd = Math.min(aEnd, bEnd)
            const windowLabel = Number.isFinite(overlapEnd)
                ? `${formatIstShort(overlapStart)} – ${formatIstShort(overlapEnd)} IST`
                : `From ${formatIstShort(overlapStart)} IST (open-ended)`

            warnings.push({
                id: `${a.kind}:${a.id}__${b.kind}:${b.id}`,
                severity: evaluated.severity,
                reason: evaluated.reason,
                windowLabel,
                a,
                b,
            })
        }
    }

    return warnings.sort((x, y) => (x.severity === y.severity ? 0 : x.severity === "high" ? -1 : 1))
}
