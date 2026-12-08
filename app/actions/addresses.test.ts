import { beforeEach, describe, expect, it, vi } from "vitest"
import { deleteSavedAddress } from "./addresses"

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: mocks.from,
  }),
}))

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}))

const ADDR_1 = "11111111-1111-4111-8111-111111111111"
const ADDR_2 = "22222222-2222-4222-8222-222222222222"

describe("deleteSavedAddress", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } })
  })

  it("rejects invalid UUIDs and unauthenticated callers", async () => {
    expect(await deleteSavedAddress("bad-id")).toEqual({ ok: false, error: "Invalid address ID" })

    mocks.getUser.mockResolvedValueOnce({ data: { user: null } })
    expect(await deleteSavedAddress(ADDR_1)).toEqual({
      ok: false,
      error: "Please sign in to manage your addresses",
    })
  })

  it("deletes a non-default saved address scoped to the signed-in user", async () => {
    const deleteEqUser = vi.fn().mockResolvedValue({ error: null })
    const deleteEqId = vi.fn(() => ({ eq: deleteEqUser }))

    mocks.from.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { id: ADDR_1, is_default: false }, error: null }),
          }),
        }),
      }),
      delete: () => ({ eq: deleteEqId }),
    }))

    const res = await deleteSavedAddress(ADDR_1)
    expect(res).toEqual({ ok: true, nextDefaultId: null })
    expect(deleteEqId).toHaveBeenCalledWith("id", ADDR_1)
    expect(deleteEqUser).toHaveBeenCalledWith("user_id", "user-1")
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/profile/addresses")
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/checkout")
  })

  it("promotes the newest remaining address when deleting the default address", async () => {
    let selectCalls = 0
    const promoteEqUser = vi.fn().mockResolvedValue({ error: null })
    const promoteEqId = vi.fn(() => ({ eq: promoteEqUser }))
    const update = vi.fn(() => ({ eq: promoteEqId }))

    mocks.from.mockImplementation(() => ({
      select: () => {
        selectCalls += 1
        if (selectCalls === 1) {
          return {
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { id: ADDR_1, is_default: true }, error: null }),
              }),
            }),
          }
        }
        return {
          eq: () => ({
            order: () => ({
              limit: async () => ({ data: [{ id: ADDR_2 }], error: null }),
            }),
          }),
        }
      },
      delete: () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }),
      update,
    }))

    const res = await deleteSavedAddress(ADDR_1)
    expect(res).toEqual({ ok: true, nextDefaultId: ADDR_2 })
    expect(update).toHaveBeenCalledWith({ is_default: true })
    expect(promoteEqId).toHaveBeenCalledWith("id", ADDR_2)
    expect(promoteEqUser).toHaveBeenCalledWith("user_id", "user-1")
  })
})
