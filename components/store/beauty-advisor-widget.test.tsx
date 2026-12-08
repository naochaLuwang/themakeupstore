import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { BeautyAdvisorTrigger, BeautyAdvisorWidget, openBeautyAdvisor } from "./beauty-advisor-widget"
import { useCart } from "./use-cart"

const mocks = vi.hoisted(() => ({
    pathname: "/",
}))

vi.mock("next/navigation", () => ({
    usePathname: () => mocks.pathname,
}))

// eslint-disable-next-line @next/next/no-img-element
vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} /> }))
vi.mock("next/link", () => ({
    default: ({ href, children, onClick }: { href: string; children: ReactNode; onClick?: () => void }) => (
        <a href={href} onClick={onClick}>{children}</a>
    ),
}))
vi.mock("@/components/ui/sheet", () => ({
    Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? <div role="dialog">{children}</div> : null),
    SheetContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    SheetTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
    SheetDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
    SheetClose: ({ children, ...props }: { children: ReactNode; "aria-label"?: string }) => <button type="button" {...props}>{children}</button>,
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    vi.stubEnv("NEXT_PUBLIC_AI_CHAT_ENABLED", "true")
    Element.prototype.scrollIntoView = vi.fn()
    mocks.pathname = "/"
    useCart.getState().clearCart()
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
})

afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

describe("AI Chat Widget & Trigger", () => {
    it("renders nothing across the storefront when AI Chat is disabled", async () => {
        vi.stubEnv("NEXT_PUBLIC_AI_CHAT_ENABLED", "")
        await act(async () =>
            root.render(
                <>
                    <BeautyAdvisorTrigger />
                    <BeautyAdvisorWidget />
                </>
            )
        )
        expect(container.querySelector('button[aria-label="Open AI Chat"]')).toBeNull()
        await act(async () => {
            openBeautyAdvisor("Oily skin routine")
            await Promise.resolve()
        })
        expect(container.querySelector('[role="dialog"]')).toBeNull()
    })
    it("displays clean AI Chat UI and supports routine bundle add, order card, and web lookup link", async () => {
        mocks.pathname = "/checkout"
        await act(async () =>
            root.render(
                <>
                    <BeautyAdvisorTrigger />
                    <BeautyAdvisorWidget />
                </>
            )
        )
        expect(container.querySelector('button[aria-label="Open AI Chat"]')).toBeNull()

        mocks.pathname = "/shop"
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => ({
                ok: true,
                json: async () => ({
                    ok: true,
                    reply: "Try this 2-step routine under ₹1,500.",
                    products: [
                        {
                            id: "p1",
                            variantId: "v1",
                            name: "Gentle Cleanser",
                            brand: "Simple",
                            categoryId: "cat-1",
                            variantTitle: "Default",
                            price: 385,
                            mrp: 385,
                            stock: 8,
                            image: "/cleanser.jpg",
                            url: "/products/p1",
                        },
                        {
                            id: "p2",
                            variantId: "v2",
                            name: "Matte Sunscreen",
                            brand: "Minimalist",
                            categoryId: "cat-1",
                            variantTitle: "Default",
                            price: 399,
                            mrp: 399,
                            stock: 6,
                            image: "/spf.jpg",
                            url: "/products/p2",
                        },
                    ],
                    orderCard: {
                        id: "ord-1",
                        code: "MUS-ORD1",
                        status: "ready_for_pickup",
                        total: 784,
                        orderType: "pickup",
                        href: "/profile/orders/ord-1",
                    },
                    followUps: ["Check delivery for 795008"],
                }),
            }))
        )

        await act(async () =>
            root.render(
                <>
                    <BeautyAdvisorTrigger />
                    <BeautyAdvisorWidget />
                </>
            )
        )
        const trigger = container.querySelector('button[aria-label="Open AI Chat"]') as HTMLButtonElement
        expect(trigger).not.toBeNull()
        expect(trigger.textContent).toContain("AI Chat")

        await act(async () => trigger.click())
        const dialog = container.querySelector('[role="dialog"]')!
        expect(dialog.textContent).toContain("AI Chat")
        expect(dialog.textContent).toContain("Beauty Assistant")
        expect(dialog.textContent).toContain("Skincare & Beauty Q&A")
        expect(dialog.textContent).toContain("Build a Routine")

        const routineTile = Array.from(dialog.querySelectorAll("button")).find((b) =>
            b.textContent?.includes("Build a Routine")
        ) as HTMLButtonElement

        await act(async () => {
            routineTile.click()
            await Promise.resolve()
            await Promise.resolve()
        })

        expect(dialog.textContent).toContain("Order MUS-ORD1")
        expect(dialog.textContent).not.toContain("Search web details")
        expect(dialog.querySelector('a[href*="google.com"]')).toBeNull()
        const addAllBtn = Array.from(dialog.querySelectorAll("button")).find((b) =>
            b.textContent?.includes("Add All 2 to Bag")
        ) as HTMLButtonElement
        await act(async () => addAllBtn.click())

        expect(useCart.getState().items).toHaveLength(2)

        await act(async () => {
            openBeautyAdvisor("Check delivery for 795008")
            await Promise.resolve()
            await Promise.resolve()
        })
        expect(dialog.textContent).toContain("Check delivery for 795008")
    })

    it("passes productId for viewed products and renders direct Q&A replies without forced product cards", async () => {
        mocks.pathname = "/products/p-snail"
        const fetchMock = vi.fn(async () => ({
            ok: true,
            json: async () => ({
                ok: true,
                reply: "Apply Snail Mucin on damp skin before your moisturizer.",
                products: [],
                followUps: ["Can I layer it with niacinamide?"],
            }),
        }))
        vi.stubGlobal("fetch", fetchMock)

        await act(async () =>
            root.render(
                <>
                    <BeautyAdvisorTrigger />
                    <BeautyAdvisorWidget />
                </>
            )
        )

        await act(async () => {
            openBeautyAdvisor("How do I use Snail Mucin Essence?", "p-snail")
            await Promise.resolve()
            await Promise.resolve()
        })

        const dialog = container.querySelector('[role="dialog"]')!
        expect(dialog.textContent).toContain("Apply Snail Mucin on damp skin before your moisturizer.")
        expect(dialog.textContent).not.toContain("Recommended Products")
        const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown[] | undefined)?.[1] ? ((fetchMock.mock.calls[0] as unknown[])[1] as { body: string }).body : "{}"))
        expect(body.productId).toBe("p-snail")
    })

    it("shows focused product pill, interactive in-card shade switcher, and per-card follow-up buttons", async () => {
        mocks.pathname = "/search"
        const fetchMock = vi.fn(async () => ({
            ok: true,
            json: async () => ({
                ok: true,
                reply: "Here is a bestselling matte tint with 2 in-stock shades.",
                contextLabel: "Oily skin",
                products: [
                    {
                        id: "p-tint",
                        variantId: "v-rose",
                        name: "Velvet Lip Tint",
                        brand: "Rom&nd",
                        categoryId: "cat-lips",
                        variantTitle: "Rose Fig",
                        variants: [
                            { id: "v-rose", title: "Rose Fig", price: 790, mrp: 890, stock: 5 },
                            { id: "v-nude", title: "Warm Nude", price: 820, mrp: 890, stock: 3 },
                        ],
                        price: 790,
                        mrp: 890,
                        stock: 5,
                        image: "/tint.jpg",
                        url: "/products/p-tint",
                    },
                ],
                followUps: ["How do I use Velvet Lip Tint?"],
            }),
        }))
        vi.stubGlobal("fetch", fetchMock)

        await act(async () => root.render(<BeautyAdvisorWidget />))
        await act(async () => {
            openBeautyAdvisor("Suggest a matte lip tint")
            await Promise.resolve()
            await Promise.resolve()
        })

        const dialog = container.querySelector('[role="dialog"]')!
        expect(dialog.textContent).toContain("Oily skin")

        const shadeBtn = Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Warm Nude") as HTMLButtonElement
        expect(shadeBtn).not.toBeUndefined()
        await act(async () => shadeBtn.click())
        expect(dialog.textContent).toContain("₹820")

        const addBtn = Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent?.includes("Add")) as HTMLButtonElement
        await act(async () => addBtn.click())
        expect(useCart.getState().items[0]?.variantId).toBe("v-nude")

        const howBtn = Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "How to use") as HTMLButtonElement
        await act(async () => {
            howBtn.click()
            await Promise.resolve()
            await Promise.resolve()
        })
        expect(dialog.textContent).toContain("Asking about: Velvet Lip Tint")

        const clearBtn = dialog.querySelector('button[aria-label="Clear focused product"]') as HTMLButtonElement
        await act(async () => clearBtn.click())
        expect(dialog.textContent).not.toContain("Asking about: Velvet Lip Tint")
    })
})
