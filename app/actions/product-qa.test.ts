import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    authClient: vi.fn(),
    adminClient: vi.fn(),
    revalidatePath: vi.fn(),
}))

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.authClient }))
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: mocks.adminClient }))

import { answerProductQuestion, askProductQuestion } from "./product-qa"

const VALID_PID = "10000000-0000-4000-8000-000000000001"
const VALID_QID = "20000000-0000-4000-8000-000000000002"

describe("product Q&A actions", () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it("rejects unauthenticated or too-short questions", async () => {
        mocks.authClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: null } }) } })
        const shortRes = await askProductQuestion({ productId: VALID_PID, question: "Hi?" })
        expect(shortRes).toEqual({ ok: false, error: "Please enter a question between 6 and 400 characters" })

        const anonRes = await askProductQuestion({ productId: VALID_PID, question: "Does this oxidize after 4 hours?" })
        expect(anonRes).toEqual({ ok: false, error: "Please sign in to ask a question" })
    })

    it("posts a verified question and records official admin answers", async () => {
        mocks.authClient.mockResolvedValue({
            auth: { getUser: async () => ({ data: { user: { id: "u1", user_metadata: { full_name: "Bina" } } } }) },
        })
        const single = vi.fn().mockResolvedValue({
            data: { id: VALID_QID, product_id: VALID_PID, user_name: "Bina", question: "Is this matte?", answer: null, answered_by: null, answered_at: null, is_official: false, created_at: "2026-12-06T00:00:00Z" },
            error: null,
        })
        mocks.adminClient.mockResolvedValue({
            from: (table: string) => table === "profiles"
                ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: "Bina", is_admin: true, user_type: "admin" } }) }) }) }
                : {
                    insert: () => ({ select: () => ({ single }) }),
                    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: VALID_QID, product_id: VALID_PID, answer: null } }) }) }),
                    update: () => ({ eq: async () => ({ error: null }) }),
                },
        })

        const qRes = await askProductQuestion({ productId: VALID_PID, question: "Is this matte finish?" })
        expect(qRes.ok).toBe(true)

        const aRes = await answerProductQuestion({ questionId: VALID_QID, answer: "Yes, soft matte without drying." })
        expect(aRes).toMatchObject({ ok: true, is_official: true, answered_by: "The Makeup Store Specialist" })
        expect(mocks.revalidatePath).toHaveBeenCalledWith(`/products/${VALID_PID}`)
    })
})
