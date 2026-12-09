import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  bulkUpdateVariantStock,
  saveAdminLegalSetting,
  setAdminMessageStatus,
} from "./admin-ops"

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  updateEq: vi.fn(),
  upsert: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}))

vi.mock("@/lib/admin", () => ({ requireAdmin: mocks.requireAdmin }))
vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
  revalidateTag: mocks.revalidateTag,
}))

describe("admin-ops server actions", () => {
  beforeEach(() => {
    mocks.updateEq.mockReset().mockResolvedValue({ error: null })
    mocks.upsert.mockReset().mockResolvedValue({ error: null })
    mocks.revalidatePath.mockReset()
    mocks.revalidateTag.mockReset()
    mocks.requireAdmin.mockReset().mockResolvedValue({
      user: { id: "admin-1" },
      supabase: {
        from: () => ({
          update: () => ({ eq: mocks.updateEq }),
          upsert: mocks.upsert,
        }),
      },
    })
  })

  it("rejects unsupported legal keys and saves allowed legal settings with revalidation", async () => {
    const denied = await saveAdminLegalSetting("arbitrary_secret_key", "bad")
    expect(denied.ok).toBe(false)
    expect(mocks.requireAdmin).not.toHaveBeenCalled()

    const allowed = await saveAdminLegalSetting("privacy_policy", "Updated privacy text")
    expect(allowed.ok).toBe(true)
    expect(mocks.requireAdmin).toHaveBeenCalledOnce()
    expect(mocks.upsert).toHaveBeenCalledOnce()
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/legal/privacy_policy")
  })

  it("validates stock quantities and invalidates storefront catalog cache after bulk updates", async () => {
    const invalid = await bulkUpdateVariantStock([{ id: "v1", stock: -3 }])
    expect(invalid.ok).toBe(false)
    expect(mocks.requireAdmin).not.toHaveBeenCalled()

    const ok = await bulkUpdateVariantStock([{ id: "v1", stock: 12 }])
    expect(ok).toEqual({ ok: true, updatedCount: 1 })
    expect(mocks.requireAdmin).toHaveBeenCalledOnce()
    expect(mocks.updateEq).toHaveBeenCalledWith("id", "v1")
    expect(mocks.revalidateTag).toHaveBeenCalledWith("storefront-discovery-catalog", {
      expire: 0,
    })
  })

  it("updates contact message read status behind requireAdmin", async () => {
    const res = await setAdminMessageStatus("m1", "read")
    expect(res).toEqual({ ok: true, status: "read" })
    expect(mocks.updateEq).toHaveBeenCalledWith("id", "m1")
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/messages")
  })
})
