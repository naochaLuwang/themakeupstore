import Link from "next/link"
import { requireAdmin } from "@/lib/admin"
import BarcodeManager, {
    type BarcodeCategory,
    type BarcodeProduct,
} from "./barcode-manager"

export const dynamic = "force-dynamic"

export default async function AdminBarcodesPage() {
    const { supabase } = await requireAdmin()

    async function loadProducts() {
        const products: BarcodeProduct[] = []
        let total = Infinity
        while (products.length < total) {
            const { data, error, count } = await supabase
                .from("products")
                .select(
                    `
                    id, name, brand, slug, status, thumbnail_url, has_variants,
                    product_categories(category_id),
                    product_variants(id, title, sku, barcode, stock, price, hex_code, image_url, is_default)
                `,
                    { count: "exact" }
                )
                .order("name")
                .order("id")
                .range(products.length, products.length + 499)
                .returns<BarcodeProduct[]>()

            if (error || !data || (data.length === 0 && products.length < (count || 0))) {
                throw new Error("Unable to load products for barcode management. Please try again.")
            }
            products.push(...data)
            total = count ?? products.length
        }
        return products
    }

    const [categoriesRes, productsRes] = await Promise.allSettled([
        supabase.from("categories").select("id, name").order("name").returns<BarcodeCategory[]>(),
        loadProducts(),
    ])

    const categories =
        categoriesRes.status === "fulfilled" && !categoriesRes.value.error
            ? categoriesRes.value.data || []
            : []
    const failed = productsRes.status === "rejected" || categoriesRes.status === "rejected"

    return (
        <div className="space-y-6">
            <div className="space-y-1">
                <h1 className="text-slate-900 text-2xl font-black tracking-tight">Barcode Management</h1>
                <p className="text-sm text-slate-500">
                    Scan with your camera or USB handheld scanner to link retail barcodes to products and shades
                </p>
            </div>

            {failed ? (
                <div role="alert" className="rounded-2xl border bg-white p-6 space-y-3 text-sm shadow-sm">
                    <p className="text-red-600 font-medium">
                        Unable to load the complete catalog for barcode assignment.
                    </p>
                    <Link href="/admin/barcodes" className="font-semibold underline text-slate-800">
                        Try again
                    </Link>
                </div>
            ) : (
                <BarcodeManager
                    initialProducts={productsRes.status === "fulfilled" ? productsRes.value : []}
                    categories={categories}
                />
            )}
        </div>
    )
}
