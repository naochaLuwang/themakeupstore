import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ReviewModal } from "./review-modal"

vi.mock("@/utils/supabase/client", () => ({
    createClient: () => ({
        from: () => ({
            select: () => ({
                eq: () => ({
                    eq: () => ({
                        order: async () => ({ data: [], error: null }),
                    }),
                }),
            }),
        }),
        auth: {
            getUser: async () => ({ data: { user: { id: "user-1" } } }),
        },
    }),
}))

vi.mock("@/app/actions/reviews", () => ({
    submitProductReview: vi.fn(),
    toggleReviewHelpful: vi.fn(),
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    container = document.createElement("div")
    document.body.appendChild(container)
    root = createRoot(container)
})

afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
})

describe("ReviewModal deep-link behavior", () => {
    it("opens directly into the review form with the matching shade preselected", async () => {
        await act(async () => {
            root.render(
                <ReviewModal
                    visible={true}
                    productId="prod-1"
                    variants={[
                        { id: "v1", title: "Pillow Talk" },
                        { id: "v2", title: "Walk of No Shame" },
                    ]}
                    defaultOpenSubmit={true}
                    defaultVariantTitle="pillow talk"
                    onClose={vi.fn()}
                />
            )
        })

        expect(container.textContent).toContain("Submit Review")
        expect(container.textContent).toContain("Earn 20 M Coins when you leave a review.")
        const select = container.querySelector("select") as HTMLSelectElement | null
        expect(select?.value).toBe("Pillow Talk")
    })
})
