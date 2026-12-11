import { requireAdmin } from "@/lib/admin"
import { readCatalogPages } from "@/lib/catalog-pages"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Plus, Package, Eye, EyeOff } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { ProductSearch } from "@/components/admin/product-search"
import { CategoryFilter } from "@/components/admin/category-filter"
import { revalidatePath, revalidateTag } from "next/cache"
import { DeleteProductButton } from "@/components/admin/delete-product-button"
import { Card, CardContent } from "@/components/ui/card"

const PRODUCTS_PAGE_SIZE = 50

interface AdminProductRow {
    id: string
    name: string
    slug: string
    brand: string | null
    status: string
    thumbnail_url: string | null
    category_id: string | null
    product_categories?: Array<{
        category_id: string
        categories?: { name: string | null } | Array<{ name: string | null }> | null
    }> | null
    product_variants?: Array<{ id: string; stock: number | null }> | null
}

export default async function ProductsPage({
    searchParams,
}: {
    searchParams: Promise<{
        query?: string
        category?: string
        status?: string
        stock?: string
        page?: string
    }>
}) {
    const params = await searchParams
    const query = (params.query || "").trim()
    const category = params.category || "all"
    const statusFilter = params.status === "active" || params.status === "inactive" ? params.status : "all"
    const stockFilter = params.stock === "oos" || params.stock === "low" ? params.stock : "all"
    const rawPage = Math.floor(Number(params.page || 1))
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1

    const { supabase } = await requireAdmin()

    const { data: categoriesList } = await supabase
        .from("categories")
        .select("id, name, is_active")
        .order("name")

    const inactiveCategoryIds = new Set(
        (categoriesList || [])
            .filter((cat) => cat.is_active === false)
            .map((cat) => cat.id)
    )

    const selectCols =
        category && category !== "all"
            ? "id, name, slug, brand, status, thumbnail_url, category_id, product_categories!inner(category_id, categories(name)), product_variants(id, stock)"
            : "id, name, slug, brand, status, thumbnail_url, category_id, product_categories(category_id, categories(name)), product_variants(id, stock)"

    const buildQuery = (withCount = false) => {
        let q = supabase
            .from("products")
            .select(selectCols, withCount ? { count: "exact" } : undefined)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })

        if (query) {
            q = q.or(`name.ilike.%${query}%,brand.ilike.%${query}%`)
        }
        if (category && category !== "all") {
            q = q.eq("product_categories.category_id", category)
        }
        if (statusFilter !== "all") {
            q = q.eq("status", statusFilter)
        }
        return q
    }

    let products: AdminProductRow[] = []
    let totalCount = 0

    if (stockFilter === "all") {
        const from = (page - 1) * PRODUCTS_PAGE_SIZE
        const to = from + PRODUCTS_PAGE_SIZE - 1
        const { data, count } = await buildQuery(true).range(from, to)
        products = (data || []) as unknown as AdminProductRow[]
        totalCount = count ?? products.length
    } else {
        const allMatching = await readCatalogPages<AdminProductRow>(
            async (rangeFrom, rangeTo) => {
                const res = await buildQuery(false).range(rangeFrom, rangeTo)
                return { data: (res.data || []) as unknown as AdminProductRow[], error: res.error }
            },
            500
        )
        const filtered = allMatching.filter((p) => {
            const totalStock = (p.product_variants || []).reduce(
                (acc, curr) => acc + Number(curr.stock || 0),
                0
            )
            return stockFilter === "oos" ? totalStock <= 0 : totalStock > 0 && totalStock <= 10
        })
        totalCount = filtered.length
        products = filtered.slice(
            (page - 1) * PRODUCTS_PAGE_SIZE,
            page * PRODUCTS_PAGE_SIZE
        )
    }

    const totalPages = Math.max(1, Math.ceil(totalCount / PRODUCTS_PAGE_SIZE))

    const pageHref = (patch: { status?: string; stock?: string; page?: number }) => {
        const sp = new URLSearchParams()
        if (query) sp.set("query", query)
        if (category && category !== "all") sp.set("category", category)
        const nextStatus = patch.status ?? statusFilter
        const nextStock = patch.stock ?? stockFilter
        const nextPage = patch.page ?? 1
        if (nextStatus !== "all") sp.set("status", nextStatus)
        if (nextStock !== "all") sp.set("stock", nextStock)
        if (nextPage > 1) sp.set("page", String(nextPage))
        const qs = sp.toString()
        return qs ? `/admin/products?${qs}` : "/admin/products"
    }

    async function toggleStatus(id: string, currentStatus: string) {
        "use server"
        const { supabase } = await requireAdmin()
        const newStatus = currentStatus === "active" ? "inactive" : "active"
        const { error } = await supabase.from("products").update({ status: newStatus }).eq("id", id)
        if (error) {
            throw new Error("Unable to update product visibility. Check its category status and refresh.")
        }
        revalidatePath("/admin/products")
        revalidateTag("storefront-discovery-catalog", { expire: 0 })
        revalidatePath("/", "layout")
    }

    async function deleteProduct(formData: FormData) {
        "use server"
        const { supabase } = await requireAdmin()
        const id = formData.get("productId") as string
        const { error } = await supabase.from("products").delete().eq("id", id)
        if (error) {
            throw new Error("Could not delete this product because existing orders reference it.")
        }
        revalidatePath("/admin/products")
        revalidateTag("storefront-discovery-catalog", { expire: 0 })
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                    <h1 className="text-slate-900 text-2xl font-black tracking-tight">Products</h1>
                    <p className="text-sm text-slate-500">
                        Catalog &amp; visibility management · {totalCount.toLocaleString("en-IN")} product
                        {totalCount === 1 ? "" : "s"}
                    </p>
                </div>
                <Button asChild className="rounded-xl h-11 px-5 bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">
                    <Link href="/admin/products/add">
                        <Plus className="mr-2 h-4 w-4 stroke-[1.5]" /> Add Product
                    </Link>
                </Button>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="grid grid-cols-1 md:flex items-center gap-3">
                    <div className="w-full md:w-80">
                        <ProductSearch />
                    </div>
                    <div className="w-full md:w-60">
                        <CategoryFilter categories={categoriesList || []} />
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {([
                        { id: "all", label: "All Status" },
                        { id: "active", label: "Active" },
                        { id: "inactive", label: "Inactive" },
                    ] as const).map((s) => (
                        <Link
                            key={s.id}
                            href={pageHref({ status: s.id, page: 1 })}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                statusFilter === s.id
                                    ? "bg-slate-900 border-slate-900 text-white"
                                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                            }`}
                        >
                            {s.label}
                        </Link>
                    ))}
                    <span className="text-slate-300">|</span>
                    {([
                        { id: "all", label: "All Stock" },
                        { id: "low", label: "Low (≤10)" },
                        { id: "oos", label: "Out of Stock" },
                    ] as const).map((st) => (
                        <Link
                            key={st.id}
                            href={pageHref({ stock: st.id, page: 1 })}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                stockFilter === st.id
                                    ? "bg-pink-600 border-pink-600 text-white"
                                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                            }`}
                        >
                            {st.label}
                        </Link>
                    ))}
                </div>
            </div>

            {/* DESKTOP DATA TABLE */}
            <div className="hidden lg:block rounded-2xl border bg-white overflow-x-auto shadow-sm min-w-0 max-w-full">
                <table className="w-full">
                    <thead className="bg-slate-50/50">
                        <tr className="text-xs font-semibold text-slate-600 tracking-normal">
                            <th className="py-4 px-6 text-left">Product Info</th>
                            <th className="py-4 px-6 text-left">Brand</th>
                            <th className="py-4 px-6 text-left">Status</th>
                            <th className="py-4 px-6 text-left">Inventory</th>
                            <th className="py-4 px-6 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                        {products.map((product) => {
                            const totalStock = (product.product_variants || []).reduce(
                                (acc, curr) => acc + Number(curr.stock || 0),
                                0
                            )
                            const isActive = product.status === "active"
                            const categoryInactive =
                                (product.category_id ? inactiveCategoryIds.has(product.category_id) : false) ||
                                (product.product_categories || []).some((link) =>
                                    inactiveCategoryIds.has(link.category_id)
                                )

                            return (
                                <tr
                                    key={product.id}
                                    className={`group hover:bg-slate-50/50 transition-colors ${!isActive ? "opacity-60" : ""}`}
                                >
                                    <td className="py-4 px-6 tabular-nums">
                                        <div className="flex items-center gap-4">
                                            <div className="h-14 w-14 relative rounded-xl border border-slate-200 bg-slate-100 overflow-hidden flex-shrink-0">
                                                {product.thumbnail_url ? (
                                                    <Image fill src={product.thumbnail_url} alt={product.name} className="object-cover" />
                                                ) : (
                                                    <Package className="h-5 w-5 m-auto absolute inset-0 text-slate-400 stroke-[1.5]" />
                                                )}
                                            </div>
                                            <div className="flex flex-col">
                                                <span className="font-semibold text-slate-900 text-sm">{product.name}</span>
                                                <span className="text-xs text-slate-500 font-mono">{product.slug}</span>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="py-4 px-6 tabular-nums">
                                        <span className="text-xs font-medium text-slate-500">{product.brand || "Generic"}</span>
                                    </td>
                                    <td className="py-4 px-6 tabular-nums">
                                        <Badge
                                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border-none ${
                                                isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                                            }`}
                                        >
                                            {product.status}
                                        </Badge>
                                    </td>
                                    <td className="py-4 px-6 tabular-nums">
                                        <div className="flex items-center gap-2">
                                            <span className="font-semibold text-slate-900">{totalStock}</span>
                                            <div className={`h-1.5 w-1.5 rounded-full ${totalStock > 0 ? "bg-emerald-500" : "bg-red-500"}`} />
                                        </div>
                                    </td>
                                    <td className="py-4 px-6 text-right tabular-nums">
                                        <div className="flex justify-end items-center gap-2">
                                            <form action={toggleStatus.bind(null, product.id, product.status)}>
                                                <Button
                                                    disabled={!isActive && categoryInactive}
                                                    title={categoryInactive ? "Activate the product categories first" : undefined}
                                                    variant="outline"
                                                    size="icon"
                                                    className="rounded-lg h-9 w-9 border border-slate-200 hover:bg-slate-100 transition-colors text-slate-500"
                                                >
                                                    {isActive ? (
                                                        <EyeOff className="h-4 w-4 stroke-[1.5]" />
                                                    ) : (
                                                        <Eye className="h-4 w-4 text-emerald-500 stroke-[1.5]" />
                                                    )}
                                                </Button>
                                            </form>
                                            <Button variant="secondary" size="sm" asChild className="h-9 px-4 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200">
                                                <Link href={`/admin/products/edit/${product.id}`}>Edit</Link>
                                            </Button>
                                            <DeleteProductButton productId={product.id} onDelete={deleteProduct} />
                                        </div>
                                    </td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>

            {/* MOBILE CARD VIEW */}
            <div className="lg:hidden space-y-4">
                {products.map((product) => {
                    const totalStock = (product.product_variants || []).reduce(
                        (acc, curr) => acc + Number(curr.stock || 0),
                        0
                    )
                    const isActive = product.status === "active"
                    const categoryInactive =
                        (product.category_id ? inactiveCategoryIds.has(product.category_id) : false) ||
                        (product.product_categories || []).some((link) =>
                            inactiveCategoryIds.has(link.category_id)
                        )

                    return (
                        <Card key={product.id} className={`rounded-2xl border bg-white shadow-sm overflow-hidden ${!isActive ? "opacity-70" : ""}`}>
                            <CardContent className="p-0">
                                <div className="p-4 flex items-center gap-4">
                                    <div className="h-20 w-20 relative rounded-xl border border-slate-100 bg-slate-50 overflow-hidden shrink-0">
                                        {product.thumbnail_url ? (
                                            <Image fill src={product.thumbnail_url} alt={product.name} className="object-cover" />
                                        ) : (
                                            <Package className="h-6 w-6 m-auto absolute inset-0 text-slate-200 stroke-[1.5]" />
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
                                            <Badge
                                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border-none ${
                                                    isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                                                }`}
                                            >
                                                {product.status}
                                            </Badge>
                                            <span className="text-xs font-medium text-slate-500 truncate">{product.brand || "Generic"}</span>
                                        </div>
                                        <h3 className="font-semibold text-slate-900 text-sm truncate">{product.name}</h3>
                                        <div className="flex items-center gap-3 mt-2">
                                            <span className="text-xs text-slate-500">{totalStock} units</span>
                                            <span className="text-xs text-slate-500">{product.product_variants?.length || 0} variants</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-3 border-t border-slate-100">
                                    <form action={toggleStatus.bind(null, product.id, product.status)} className="border-r border-slate-100">
                                        <button
                                            disabled={!isActive && categoryInactive}
                                            title={categoryInactive ? "Activate the product categories first" : undefined}
                                            className="disabled:opacity-50 w-full py-3 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 active:bg-slate-50 transition-colors"
                                        >
                                            {isActive ? <EyeOff className="w-4 h-4 stroke-[1.5]" /> : <Eye className="w-4 h-4 text-emerald-500 stroke-[1.5]" />}
                                            {isActive ? "Hide" : "Show"}
                                        </button>
                                    </form>
                                    <Link href={`/admin/products/edit/${product.id}`} className="flex items-center justify-center py-3 text-xs font-medium text-slate-600 border-r border-slate-100 active:bg-slate-50 transition-colors">
                                        Edit
                                    </Link>
                                    <div className="flex items-center justify-center py-1">
                                        <DeleteProductButton productId={product.id} onDelete={deleteProduct} />
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    )
                })}
            </div>

            {products.length === 0 && (
                <div className="rounded-2xl border-2 border-dashed border-slate-200 p-12 text-center">
                    <Package className="w-12 h-12 text-slate-200 mx-auto mb-4 stroke-[1.5]" />
                    <p className="text-slate-500 font-medium">No products found</p>
                </div>
            )}

            {totalPages > 1 && (
                <div className="rounded-2xl border bg-white px-6 py-3 shadow-sm flex items-center justify-between text-xs text-slate-600">
                    <span className="tabular-nums">
                        Page {page} of {totalPages} ({totalCount.toLocaleString("en-IN")} total)
                    </span>
                    <div className="flex items-center gap-2">
                        {page > 1 ? (
                            <Link
                                href={pageHref({ page: page - 1 })}
                                className="rounded-lg h-9 px-3 border border-slate-200 bg-white font-semibold inline-flex items-center hover:bg-slate-50"
                            >
                                Previous
                            </Link>
                        ) : (
                            <span className="rounded-lg h-9 px-3 border border-slate-100 bg-slate-50 text-slate-400 font-semibold inline-flex items-center">
                                Previous
                            </span>
                        )}
                        {page < totalPages ? (
                            <Link
                                href={pageHref({ page: page + 1 })}
                                className="rounded-lg h-9 px-3 border border-slate-200 bg-white font-semibold inline-flex items-center hover:bg-slate-50"
                            >
                                Next
                            </Link>
                        ) : (
                            <span className="rounded-lg h-9 px-3 border border-slate-100 bg-slate-50 text-slate-400 font-semibold inline-flex items-center">
                                Next
                            </span>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
