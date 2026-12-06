import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    requireAdmin: vi.fn(),
    revalidatePath: vi.fn(),
    deleteStoreImage: vi.fn(),
}))

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock("@/lib/admin", () => ({ requireAdmin: mocks.requireAdmin }))
vi.mock("@/lib/storage", () => ({ deleteStoreImage: mocks.deleteStoreImage }))

import { approveReview, deleteReview, toggleVerification } from "./actions"

describe("admin review moderation actions", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.deleteStoreImage.mockResolvedValue(undefined)
    })

    it("deletes review photo assets from storage and revalidates the specific product page", async () => {
        const selectSingle = vi.fn().mockResolvedValue({
            data: {
                product_id: "prod-1",
                photo_urls: ["https://cdn.example/photo1.jpg", "https://cdn.example/photo2.jpg"],
            },
        })
        const selectEq = vi.fn().mockReturnValue({ maybeSingle: selectSingle })
        const deleteEq = vi.fn().mockResolvedValue({ error: null })
        const from = vi.fn(() => ({
            select: () => ({ eq: selectEq }),
            delete: () => ({ eq: deleteEq }),
        }))
        mocks.requireAdmin.mockResolvedValue({ supabase: { from } })

        await deleteReview("rev-1")

        expect(deleteEq).toHaveBeenCalledWith("id", "rev-1")
        expect(mocks.deleteStoreImage).toHaveBeenCalledTimes(2)
        expect(mocks.deleteStoreImage).toHaveBeenCalledWith("https://cdn.example/photo1.jpg")
        expect(mocks.deleteStoreImage).toHaveBeenCalledWith("https://cdn.example/photo2.jpg")
        expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/reviews")
        expect(mocks.revalidatePath).toHaveBeenCalledWith("/products/prod-1")
        expect(mocks.revalidatePath).toHaveBeenCalledWith("/")
    })

    it("approves and verifies reviews while revalidating the specific product route", async () => {
        const updateMaybeSingle = vi.fn().mockResolvedValue({
            data: { product_id: "prod-2" },
            error: null,
        })
        const from = vi.fn(() => ({
            update: () => ({
                eq: () => ({
                    select: () => ({ maybeSingle: updateMaybeSingle }),
                }),
            }),
        }))
        mocks.requireAdmin.mockResolvedValue({ supabase: { from } })

        const fd = new FormData()
        fd.set("id", "rev-2")
        await approveReview(fd)
        expect(mocks.revalidatePath).toHaveBeenCalledWith("/products/prod-2")

        vi.clearAllMocks()
        await toggleVerification("rev-2", false)
        expect(mocks.revalidatePath).toHaveBeenCalledWith("/products/prod-2")
    })
})
