import { expect, it } from "vitest"
import { Activity, Award, Bell, ClipboardList, History, PackageSearch, Receipt, ShoppingBag, Tag } from "lucide-react"
import { filterSidebarGroups, resolveActiveHref, type SidebarGroup } from "./admin-sidebar-utils"

const sampleGroups: SidebarGroup[] = [
    {
        id: "overview",
        label: "Overview",
        items: [{ title: "Dashboard", href: "/admin", icon: Activity }],
    },
    {
        id: "catalog",
        label: "Catalog & Stock",
        items: [
            { title: "Inventory", href: "/admin/inventory", icon: PackageSearch },
            { title: "Back in Stock", href: "/admin/inventory/demand", icon: Bell },
            { title: "Purchase", href: "/admin/purchase", icon: Receipt },
            { title: "Purchase History", href: "/admin/purchase/list", icon: History },
        ],
    },
    {
        id: "promo",
        label: "Promotions",
        items: [
            { title: "Orders", href: "/admin/orders", icon: ClipboardList, keywords: ["pickup", "delivery"] },
            { title: "Promos", href: "/admin/promos", icon: Tag, keywords: ["coupon", "discount"] },
            { title: "Rewards", href: "/admin/rewards", icon: Award },
            { title: "Reward Users", href: "/admin/rewards/users", icon: ShoppingBag },
        ],
    },
]

const flatItems = sampleGroups.flatMap((g) => g.items)

it("highlights only the most specific matching route for nested admin siblings", () => {
    expect(resolveActiveHref("/admin", flatItems)).toBe("/admin")
    expect(resolveActiveHref("/admin/purchase", flatItems)).toBe("/admin/purchase")
    expect(resolveActiveHref("/admin/purchase/list", flatItems)).toBe("/admin/purchase/list")
    expect(resolveActiveHref("/admin/inventory/demand", flatItems)).toBe("/admin/inventory/demand")
    expect(resolveActiveHref("/admin/rewards/users/u-123", flatItems)).toBe("/admin/rewards/users")
})

it("filters groups cleanly by title or keyword alias", () => {
    const couponGroups = filterSidebarGroups(sampleGroups, "coupon")
    expect(couponGroups).toHaveLength(1)
    expect(couponGroups[0].items.map((i) => i.title)).toEqual(["Promos"])

    const pickupGroups = filterSidebarGroups(sampleGroups, "pickup")
    expect(pickupGroups[0].items.map((i) => i.title)).toEqual(["Orders"])
})
