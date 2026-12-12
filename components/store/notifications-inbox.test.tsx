import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { NotificationsInbox } from "./notifications-inbox"

const mocks = vi.hoisted(() => ({
    markNotificationsRead: vi.fn(),
    dismissNotification: vi.fn(),
    refresh: vi.fn(),
}))

vi.mock("@/app/actions/notifications", () => ({
    markNotificationsRead: mocks.markNotificationsRead,
    dismissNotification: mocks.dismissNotification,
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    mocks.markNotificationsRead.mockResolvedValue({ ok: true })
    mocks.dismissNotification.mockResolvedValue({ ok: true })
    container = document.createElement("div")
    document.body.appendChild(container)
    root = createRoot(container)
})

afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
})

const notifications = [
    {
        id: "n1",
        title: "Order packed",
        body: "Your order is ready to ship.",
        type: "order",
        link_url: null,
        image_url: null,
        is_read: false,
        created_at: "2026-12-12T09:00:00.000Z",
    },
    {
        id: "n2",
        title: "Weekend offer",
        body: "A new offer is live.",
        type: "promo",
        link_url: null,
        image_url: null,
        is_read: true,
        created_at: "2026-12-11T09:00:00.000Z",
    },
]

it("filters unread notifications and marks all read without a Recent Updates heading", async () => {
    await act(async () => root.render(<NotificationsInbox initialNotifications={notifications} />))

    expect(container.textContent).toContain("Unread")
    expect(container.textContent).not.toContain("Recent Updates")
    expect(container.textContent).not.toContain("Inbox")
    expect(container.textContent).toContain("Order packed")
    expect(container.textContent).toContain("Weekend offer")

    const unreadTab = [...container.querySelectorAll("button")].find((button) => button.textContent?.includes("Unread"))!
    await act(async () => unreadTab.click())

    expect(container.textContent).toContain("Order packed")
    expect(container.textContent).not.toContain("Weekend offer")

    const markAll = [...container.querySelectorAll("button")].find((button) => button.textContent?.includes("Mark all read"))!
    await act(async () => {
        markAll.click()
        await Promise.resolve()
    })

    expect(mocks.markNotificationsRead).toHaveBeenCalledOnce()
    expect(mocks.refresh).toHaveBeenCalledOnce()
    expect(container.textContent).toContain("You're all caught up")
    expect(container.textContent).not.toContain("Order packed")
})

it("dismisses a notification after swiping left", async () => {
    await act(async () => root.render(<NotificationsInbox initialNotifications={notifications} />))

    const row = container.querySelector(".touch-pan-y") as HTMLElement
    await act(async () => {
        row.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 220, clientY: 20 }))
        row.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 100, clientY: 22 }))
        row.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, clientX: 100, clientY: 22 }))
        await Promise.resolve()
    })

    expect(mocks.dismissNotification).toHaveBeenCalledWith("n1")
    expect(container.textContent).not.toContain("Order packed")
})

it("dismisses a notification from its accessible dismiss button", async () => {
    await act(async () => root.render(<NotificationsInbox initialNotifications={notifications} />))

    const dismiss = container.querySelector('button[aria-label="Dismiss Order packed"]') as HTMLButtonElement
    await act(async () => {
        dismiss.click()
        await Promise.resolve()
    })

    expect(mocks.dismissNotification).toHaveBeenCalledWith("n1")
    expect(mocks.refresh).toHaveBeenCalledOnce()
    expect(container.textContent).not.toContain("Order packed")
    expect(container.textContent).toContain("Weekend offer")
})
