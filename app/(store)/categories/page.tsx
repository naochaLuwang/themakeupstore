import { Suspense } from "react"
import { CategoryDirectory } from "@/components/store/category-directory"
import { readStoreCategories } from "@/lib/storefront-catalog-server"

export const metadata = {
    title: "Categories",
}

export const dynamic = "force-dynamic"

export default async function CategoriesPage() {
    const categories = await readStoreCategories()
    return (
        <Suspense>
            <CategoryDirectory categories={categories} />
        </Suspense>
    )
}
