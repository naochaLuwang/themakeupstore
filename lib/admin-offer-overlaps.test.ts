import { describe, expect, it } from "vitest"
import { findOfferOverlaps, type OfferWindowCampaign } from "./admin-offer-overlaps"

const NOW = Date.parse("2026-12-10T10:00:00.000Z")

describe("admin-offer-overlaps", () => {
    const storePromo: OfferWindowCampaign = {
        kind: "promo",
        id: "p1",
        title: "WINTER10",
        scope: "all",
        scopeLabel: "Storewide",
        startsAt: "2026-12-09T00:00:00Z",
        endsAt: "2026-12-15T23:59:59Z",
        href: "/admin/promos/edit/p1",
    }

    const brandFlash: OfferWindowCampaign = {
        kind: "flash",
        id: "f1",
        title: "Lip Flash 20%",
        scope: "scoped",
        scopeLabel: "Brand: Lakme",
        scopeKeys: ["brand:lakme"],
        startsAt: "2026-12-10T00:00:00Z",
        endsAt: "2026-12-12T23:59:59Z",
        href: "/admin/flash-sales/edit/f1",
    }

    it("detects overlapping storewide promo and flash sale windows", () => {
        const warnings = findOfferOverlaps([storePromo, brandFlash], NOW)
        expect(warnings).toHaveLength(1)
        expect(warnings[0].severity).toBe("high")
        expect(warnings[0].reason).toContain("stack")
    })

    it("ignores promo-vs-promo pairs and disjoint scopes", () => {
        const secondPromo: OfferWindowCampaign = {
            ...storePromo,
            id: "p2",
            title: "GLOW15",
        }
        const otherBrandFlash: OfferWindowCampaign = {
            ...brandFlash,
            id: "f2",
            title: "Maybelline Flash",
            scopeKeys: ["brand:maybelline"],
        }
        const warnings = findOfferOverlaps([storePromo, secondPromo, brandFlash, otherBrandFlash], NOW)
        // storePromo+brandFlash, storePromo+otherBrandFlash, secondPromo+brandFlash, secondPromo+otherBrandFlash — no p1/p2 or f1/f2
        expect(warnings.some((w) => w.a.kind === "promo" && w.b.kind === "promo")).toBe(false)
        expect(warnings.some((w) => w.a.kind === "flash" && w.b.kind === "flash")).toBe(false)
    })

    it("skips expired campaigns and BXGY rules set to replace_discounts", () => {
        const expiredFlash: OfferWindowCampaign = {
            ...brandFlash,
            id: "f-old",
            startsAt: "2026-11-01T00:00:00Z",
            endsAt: "2026-11-05T00:00:00Z",
        }
        const nonStackingBxgy: OfferWindowCampaign = {
            kind: "bxgy",
            id: "b1",
            title: "Buy 2 Get 1",
            scope: "all",
            scopeLabel: "Storewide",
            startsAt: null,
            endsAt: null,
            href: "/admin/bxgy/edit/b1",
            combinesWithDiscounts: false,
        }
        expect(findOfferOverlaps([storePromo, expiredFlash, nonStackingBxgy], NOW)).toHaveLength(0)
    })
})
