"use server"

import { revalidatePath } from "next/cache"
import { requireAdmin } from "@/lib/admin"
import { isValidUuid, normalizeBarcode } from "@/lib/barcodes"

export interface BarcodeConflictInfo {
    variantId: string
    productId: string
    productName: string
    variantTitle: string
    sku: string | null
}

export interface UpdateBarcodeResult {
    success: boolean
    variantId?: string
    barcode?: string | null
    clearedFromVariantId?: string
    conflict?: BarcodeConflictInfo
    error?: string
}

export interface BarcodeLookupVariant {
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
    productName: string
    productBrand: string | null
    productStatus: string | null
    productThumbnail: string | null
    hasVariants: boolean
}

export interface LookupBarcodeResult {
    success: boolean
    barcode?: string
    found: boolean
    variant?: BarcodeLookupVariant
    skuMatch?: BarcodeLookupVariant
    error?: string
}

interface RawJoinedVariantRow {
    id: string
    product_id: string
    title: string | null
    sku: string | null
    barcode: string | null
    stock: number | string | null
    price: number | string | null
    hex_code: string | null
    image_url: string | null
    is_default: boolean | null
    products:
        | {
              id?: string
              name?: string | null
              brand?: string | null
              status?: string | null
              thumbnail_url?: string | null
              has_variants?: boolean | null
          }
        | Array<{
              id?: string
              name?: string | null
              brand?: string | null
              status?: string | null
              thumbnail_url?: string | null
              has_variants?: boolean | null
          }>
        | null
}

function mapJoinedVariant(row: RawJoinedVariantRow): BarcodeLookupVariant {
    const product = Array.isArray(row?.products) ? row.products[0] : row?.products
    return {
        id: row.id,
        product_id: row.product_id,
        title: row.title ?? null,
        sku: row.sku ?? null,
        barcode: row.barcode ?? null,
        stock: typeof row.stock === "number" ? row.stock : Number(row.stock ?? 0),
        price: typeof row.price === "number" ? row.price : Number(row.price ?? 0),
        hex_code: row.hex_code ?? null,
        image_url: row.image_url ?? null,
        is_default: row.is_default ?? null,
        productName: product?.name || "Unnamed product",
        productBrand: product?.brand ?? null,
        productStatus: product?.status ?? null,
        productThumbnail: product?.thumbnail_url ?? null,
        hasVariants: Boolean(product?.has_variants),
    }
}

export async function updateVariantBarcode(
    variantId: string,
    barcodeInput: string | null,
    options?: { forceReassign?: boolean }
): Promise<UpdateBarcodeResult> {
    const { supabase } = await requireAdmin()

    if (!isValidUuid(variantId)) {
        return { success: false, error: "Invalid variant ID." }
    }

    let normalized: string | null
    try {
        normalized = normalizeBarcode(barcodeInput)
    } catch (err: unknown) {
        return {
            success: false,
            error: err instanceof Error ? err.message : "Invalid barcode format.",
        }
    }

    const { data: targetVariant, error: targetError } = await supabase
        .from("product_variants")
        .select("id, product_id, barcode")
        .eq("id", variantId)
        .maybeSingle()

    if (targetError) {
        return { success: false, error: targetError.message }
    }
    if (!targetVariant) {
        return { success: false, error: "Variant not found." }
    }

    if (targetVariant.barcode === normalized) {
        return { success: true, variantId, barcode: normalized }
    }

    let clearedFromVariantId: string | undefined

    if (normalized !== null) {
        const { data: conflictRows, error: conflictError } = await supabase
            .from("product_variants")
            .select("id, product_id, title, sku, products(id, name)")
            .eq("barcode", normalized)
            .neq("id", variantId)
            .limit(1)

        if (conflictError) {
            return { success: false, error: conflictError.message }
        }

        const conflict = conflictRows?.[0]
        if (conflict) {
            const productObj = Array.isArray(conflict.products) ? conflict.products[0] : conflict.products
            const productName = productObj?.name || "Another product"
            const variantTitle = conflict.title || "Standard"

            if (!options?.forceReassign) {
                return {
                    success: false,
                    error: `Barcode already linked to ${productName} (${variantTitle}).`,
                    conflict: {
                        variantId: conflict.id,
                        productId: conflict.product_id,
                        productName,
                        variantTitle,
                        sku: conflict.sku ?? null,
                    },
                }
            }

            const { error: clearError } = await supabase
                .from("product_variants")
                .update({ barcode: null, updated_at: new Date().toISOString() })
                .eq("id", conflict.id)

            if (clearError) {
                return { success: false, error: clearError.message }
            }
            clearedFromVariantId = conflict.id
        }
    }

    const { error: updateError } = await supabase
        .from("product_variants")
        .update({ barcode: normalized, updated_at: new Date().toISOString() })
        .eq("id", variantId)

    if (updateError) {
        if (updateError.code === "23505") {
            return {
                success: false,
                error: "This barcode was just assigned to another variant. Please retry.",
            }
        }
        return { success: false, error: updateError.message }
    }

    revalidatePath("/admin/barcodes")
    revalidatePath("/admin/products")
    revalidatePath("/pos")
    revalidatePath("/pos/kiosk")

    return {
        success: true,
        variantId,
        barcode: normalized,
        clearedFromVariantId,
    }
}

export async function lookupAdminBarcode(rawCode: string): Promise<LookupBarcodeResult> {
    const { supabase } = await requireAdmin()

    let normalized: string | null
    try {
        normalized = normalizeBarcode(rawCode)
    } catch (err: unknown) {
        return {
            success: false,
            found: false,
            error: err instanceof Error ? err.message : "Invalid barcode format.",
        }
    }

    if (!normalized) {
        return { success: false, found: false, error: "Scan or enter a barcode first." }
    }

    const { data: exactRow, error } = await supabase
        .from("product_variants")
        .select(
            "id, product_id, title, sku, barcode, stock, price, hex_code, image_url, is_default, products(id, name, brand, status, thumbnail_url, has_variants)"
        )
        .eq("barcode", normalized)
        .maybeSingle()

    if (error) {
        return { success: false, found: false, error: error.message }
    }

    if (exactRow) {
        return {
            success: true,
            barcode: normalized,
            found: true,
            variant: mapJoinedVariant(exactRow),
        }
    }

    const { data: skuRow } = await supabase
        .from("product_variants")
        .select(
            "id, product_id, title, sku, barcode, stock, price, hex_code, image_url, is_default, products(id, name, brand, status, thumbnail_url, has_variants)"
        )
        .eq("sku", normalized)
        .maybeSingle()

    return {
        success: true,
        barcode: normalized,
        found: false,
        skuMatch: skuRow ? mapJoinedVariant(skuRow) : undefined,
    }
}
