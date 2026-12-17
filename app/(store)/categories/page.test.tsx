import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"
import type { CatalogCategory } from "@/lib/storefront-catalog"
import CategoriesPage from "./page"

const mocks = vi.hoisted(() => ({ categories: vi.fn() }))

vi.mock("@/lib/storefront-catalog-server", () => ({
    readStoreCategories: mocks.categories,
}))

vi.mock("next/navigation", () => ({
    useSearchParams: () => new URLSearchParams(location.search),
}))

const cat = (
    id: string,
    name: string,
    slug: string,
    parent_id: string | null = null,
    is_active = true
): CatalogCategory => ({
    id,
    name,
    slug,
    parent_id,
    is_active,
})

it("server-renders active categories, expands subcategories, and filters by search", async () => {
    mocks.categories.mockResolvedValue([
        cat("skincare", "Skincare", "skincare"),
        cat("serum", "Serum", "serum", "skincare"),
        cat("sunscreen", "Sunscreen", "sunscreen", "skincare"),
        cat("fun-size", "Fun Size", "fun-size"),
        cat("exclusive", "Exclusive", "exclusive"),
        cat("inactive", "Hidden Cat", "hidden-cat", null, false),
    ])

    const host = document.createElement("div")
    document.body.append(host)
    const root = createRoot(host)
    try {
        window.history.replaceState(null, "", "/categories")
        await act(async () => root.render(await CategoriesPage()))

        expect(host.textContent).toContain("Skincare")
        expect(host.textContent).toContain("Fun Size")
        expect(host.textContent).not.toContain("Exclusive")
        expect(host.textContent).not.toContain("Hidden Cat")
        expect(host.querySelector('a[href="/fun-size"]')).toBeTruthy()
        expect(host.querySelector('a[href="/fun-size"] img[src="/minis/banner-lineup.jpg"]')).toBeTruthy()

        // Expand Skincare accordion
        const skincareBtn = [...host.querySelectorAll("button")].find((b) =>
            b.textContent?.includes("Skincare")
        )!
        await act(async () => skincareBtn.click())
        expect(skincareBtn.getAttribute("aria-expanded")).toBe("true")
        expect(host.querySelector('a[href="/category/skincare"]')).toBeTruthy()
        expect(host.querySelector('a[href="/categories/serum"]')).toBeTruthy()

        // Search subcategory name directly
        const searchInput = host.querySelector("#category-search") as HTMLInputElement
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
                searchInput,
                "sunscreen"
            )
            searchInput.dispatchEvent(new Event("input", { bubbles: true }))
        })

        expect(host.textContent).toContain("1 curated beauty collection")
        expect(host.querySelector('a[href="/categories/sunscreen"]')).toBeTruthy()
        expect(host.querySelector('a[href="/categories/serum"]')).toBeNull()

        // Empty search state + Clear search
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
                searchInput,
                "no-such-item"
            )
            searchInput.dispatchEvent(new Event("input", { bubbles: true }))
        })
        expect(host.textContent).toContain("No categories found")
        const resetBtn = [...host.querySelectorAll("button")].find(
            (b) => b.textContent === "Clear search"
        )!
        await act(async () => resetBtn.click())
        expect(host.textContent).toContain("2 curated beauty collections")
    } finally {
        await act(async () => root.unmount())
        host.remove()
        window.history.replaceState(null, "", "/")
    }
})
