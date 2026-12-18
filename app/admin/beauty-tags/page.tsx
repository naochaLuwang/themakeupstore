import { requireAdmin } from "@/lib/admin"
import { BeautyTagsManager, type BeautyTagRow } from "./beauty-tags-manager"

export default async function BeautyTagsPage() {
    const { supabase } = await requireAdmin()

    const { data, error } = await supabase
        .from("products")
        .select(
            "id, name, brand, status, thumbnail_url, description, ingredients, how_to_use, skin_types, fragrance_free, product_categories(category:category_id(name))"
        )
        .order("name")

    type RawProduct = {
        id: string
        name: string
        brand: string | null
        status: string
        thumbnail_url: string | null
        description: string | null
        ingredients: string | null
        how_to_use: string | null
        skin_types: string[] | null
        fragrance_free: boolean | null
        product_categories: { category: { name: string | null } | null }[] | null
    }

    const rows: BeautyTagRow[] = ((data || []) as unknown as RawProduct[]).map((p) => ({
        id: p.id,
        name: p.name,
        brand: p.brand ?? null,
        status: p.status,
        thumbnail_url: p.thumbnail_url ?? null,
        description: p.description ?? null,
        ingredients: p.ingredients ?? null,
        how_to_use: p.how_to_use ?? null,
        categoryNames: (p.product_categories || []).map((pc) => pc?.category?.name).filter((n): n is string => Boolean(n)),
        skin_types: Array.isArray(p.skin_types) ? p.skin_types : [],
        fragrance_free: p.fragrance_free === true ? "yes" : p.fragrance_free === false ? "no" : "unknown",
    }))

    const categories = [...new Set(rows.flatMap((r) => r.categoryNames))].sort()

    return (
        <div className="space-y-6">
            <div className="space-y-1">
                <h1 className="text-2xl font-black tracking-tight text-slate-900">Beauty tags</h1>
                <p className="text-sm text-slate-500">Set skin types and fragrance for each product. Used for fit checks on product pages.</p>
            </div>
            {error ? (
                <div className="rounded-2xl border bg-white p-6 shadow-sm text-sm text-rose-600">Could not load products: {error.message}</div>
            ) : (
                <BeautyTagsManager rows={rows} categories={categories} />
            )}
        </div>
    )
}
