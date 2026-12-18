import { beforeEach, describe, expect, it, vi } from "vitest"
import { lookupAdminBarcode, updateVariantBarcode } from "./barcodes"

const VARIANT_A = "11111111-1111-4111-8111-111111111111"
const VARIANT_B = "22222222-2222-4222-8222-222222222222"
const PRODUCT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const PRODUCT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"

const mocks = vi.hoisted(() => ({
    requireAdmin: vi.fn(),
    revalidatePath: vi.fn(),
}))

vi.mock("@/lib/admin", () => ({ requireAdmin: mocks.requireAdmin }))
vi.mock("next/cache", () => ({
    revalidatePath: mocks.revalidatePath,
}))

interface MockConflictRow {
    id: string
    product_id: string
    title: string | null
    sku: string | null
    products: { id: string; name: string }
}

interface MockJoinedVariantRow {
    id: string
    product_id: string
    title: string | null
    sku: string | null
    barcode: string | null
    stock: number | null
    price: number | null
    hex_code: string | null
    image_url: string | null
    is_default: boolean | null
    products: {
        id: string
        name: string
        brand: string | null
        status: string | null
        thumbnail_url: string | null
        has_variants: boolean
    }
}

function createSupabaseMock(options?: {
    target?: { id: string; product_id: string; barcode: string | null } | null
    conflict?: MockConflictRow[]
    updateErrors?: Array<{ code?: string; message: string } | null>
    lookupBarcodeRow?: MockJoinedVariantRow | null
    lookupSkuRow?: MockJoinedVariantRow | null
}) {
    const updateCalls: Array<{ payload: Record<string, unknown>; id: string }> = []
    let updateIdx = 0
    let selectPhase = 0

    return {
        updateCalls,
        from: (table: string) => {
            if (table !== "product_variants") throw new Error(`Unexpected table ${table}`)
            return {
                select: (columns: string) => ({
                    eq: (col: string, val: string) => {
                        if (columns.includes("products(") && col === "barcode") {
                            return {
                                neq: () => ({
                                    limit: async () => ({
                                        data: options?.conflict ?? [],
                                        error: null,
                                    }),
                                }),
                                maybeSingle: async () => ({
                                    data: options?.lookupBarcodeRow ?? null,
                                    error: null,
                                }),
                            }
                        }
                        if (columns.includes("products(") && col === "sku") {
                            return {
                                maybeSingle: async () => ({
                                    data: options?.lookupSkuRow ?? null,
                                    error: null,
                                }),
                            }
                        }
                        selectPhase++
                        void selectPhase
                        return {
                            maybeSingle: async () => ({
                                data: options?.target === undefined
                                    ? { id: val, product_id: PRODUCT_A, barcode: null }
                                    : options.target,
                                error: null,
                            }),
                        }
                    },
                }),
                update: (payload: Record<string, unknown>) => ({
                    eq: async (_col: string, id: string) => {
                        updateCalls.push({ payload, id })
                        const err = options?.updateErrors?.[updateIdx++] ?? null
                        return { error: err }
                    },
                }),
            }
        },
    }
}

describe("barcodes server actions", () => {
    beforeEach(() => {
        mocks.revalidatePath.mockReset()
        mocks.requireAdmin.mockReset()
    })

    it("enforces admin access and validates variant ID and barcode input", async () => {
        const client = createSupabaseMock()
        mocks.requireAdmin.mockResolvedValue({ user: { id: "admin-1" }, supabase: client })

        const badId = await updateVariantBarcode("bad-id", "8901030891234")
        expect(badId.success).toBe(false)
        expect(badId.error).toMatch(/Invalid variant/)
        expect(mocks.requireAdmin).toHaveBeenCalledOnce()

        const badCode = await updateVariantBarcode(VARIANT_A, "ab")
        expect(badCode.success).toBe(false)
        expect(badCode.error).toMatch(/3 to 64/)
    })

    it("returns structured conflict info when barcode already belongs to another variant", async () => {
        const client = createSupabaseMock({
            conflict: [
                {
                    id: VARIANT_B,
                    product_id: PRODUCT_B,
                    title: "Ruby Woo",
                    sku: "mac-ruby-woo",
                    products: { id: PRODUCT_B, name: "MAC Matte Lipstick" },
                },
            ],
        })
        mocks.requireAdmin.mockResolvedValue({ user: { id: "admin-1" }, supabase: client })

        const res = await updateVariantBarcode(VARIANT_A, "8901030891234")
        expect(res.success).toBe(false)
        expect(res.conflict).toEqual({
            variantId: VARIANT_B,
            productId: PRODUCT_B,
            productName: "MAC Matte Lipstick",
            variantTitle: "Ruby Woo",
            sku: "mac-ruby-woo",
        })
        expect(client.updateCalls).toHaveLength(0)
    })

    it("moves conflicting barcode and updates target variant when forceReassign is true", async () => {
        const client = createSupabaseMock({
            conflict: [
                {
                    id: VARIANT_B,
                    product_id: PRODUCT_B,
                    title: "Ruby Woo",
                    sku: "mac-ruby-woo",
                    products: { id: PRODUCT_B, name: "MAC Matte Lipstick" },
                },
            ],
        })
        mocks.requireAdmin.mockResolvedValue({ user: { id: "admin-1" }, supabase: client })

        const res = await updateVariantBarcode(VARIANT_A, " 8901030891234\n", { forceReassign: true })
        expect(res).toEqual({
            success: true,
            variantId: VARIANT_A,
            barcode: "8901030891234",
            clearedFromVariantId: VARIANT_B,
        })
        expect(client.updateCalls).toHaveLength(2)
        expect(client.updateCalls[0]).toMatchObject({ id: VARIANT_B, payload: { barcode: null } })
        expect(client.updateCalls[1]).toMatchObject({ id: VARIANT_A, payload: { barcode: "8901030891234" } })
        expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/barcodes")
        expect(mocks.revalidatePath).toHaveBeenCalledWith("/pos")
    })

    it("clears a barcode back to null", async () => {
        const client = createSupabaseMock({
            target: { id: VARIANT_A, product_id: PRODUCT_A, barcode: "8901030891234" },
        })
        mocks.requireAdmin.mockResolvedValue({ user: { id: "admin-1" }, supabase: client })

        const res = await updateVariantBarcode(VARIANT_A, "")
        expect(res.success).toBe(true)
        expect(res.barcode).toBeNull()
        expect(client.updateCalls[0]).toMatchObject({ id: VARIANT_A, payload: { barcode: null } })
    })

    it("handles concurrent unique index violation gracefully", async () => {
        const client = createSupabaseMock({
            updateErrors: [{ code: "23505", message: "duplicate key value violates unique constraint" }],
        })
        mocks.requireAdmin.mockResolvedValue({ user: { id: "admin-1" }, supabase: client })

        const res = await updateVariantBarcode(VARIANT_A, "8901030891234")
        expect(res.success).toBe(false)
        expect(res.error).toMatch(/just assigned/i)
    })

    it("looks up mapped barcodes and falls back to SKU hints when unmapped", async () => {
        const mappedClient = createSupabaseMock({
            lookupBarcodeRow: {
                id: VARIANT_A,
                product_id: PRODUCT_A,
                title: "01 Ivory",
                sku: "fitme-01",
                barcode: "8901030891234",
                stock: 9,
                price: 549,
                hex_code: "#f3d6c4",
                image_url: null,
                is_default: false,
                products: {
                    id: PRODUCT_A,
                    name: "Fit Me Foundation",
                    brand: "Maybelline",
                    status: "active",
                    thumbnail_url: null,
                    has_variants: true,
                },
            },
        })
        mocks.requireAdmin.mockResolvedValue({ user: { id: "admin-1" }, supabase: mappedClient })

        const hit = await lookupAdminBarcode("8901030891234")
        expect(hit.success).toBe(true)
        expect(hit.found).toBe(true)
        expect(hit.variant?.productName).toBe("Fit Me Foundation")

        const skuHintClient = createSupabaseMock({
            lookupBarcodeRow: null,
            lookupSkuRow: {
                id: VARIANT_A,
                product_id: PRODUCT_A,
                title: "01 Ivory",
                sku: "fitme-01",
                barcode: null,
                stock: 9,
                price: 549,
                hex_code: null,
                image_url: null,
                is_default: false,
                products: {
                    id: PRODUCT_A,
                    name: "Fit Me Foundation",
                    brand: "Maybelline",
                    status: "active",
                    thumbnail_url: null,
                    has_variants: true,
                },
            },
        })
        mocks.requireAdmin.mockResolvedValue({ user: { id: "admin-1" }, supabase: skuHintClient })

        const miss = await lookupAdminBarcode("fitme-01")
        expect(miss.success).toBe(true)
        expect(miss.found).toBe(false)
        expect(miss.skuMatch?.sku).toBe("fitme-01")
    })
})
