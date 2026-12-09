import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { WelcomePromosClient } from "./welcome-promos-client"
import { normalizeWelcomeFilters } from "@/lib/welcome-promos-admin"

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  exportCSV: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}))
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))
vi.mock("@/components/admin/PromoControls", () => ({
  PromoStatusToggle: ({ isActive }: { isActive: boolean }) => (
    <span>{isActive ? "Active" : "Draft"}</span>
  ),
}))
vi.mock("@/app/actions/welcome-promos-admin", () => ({
  exportWelcomePromosCSV: mocks.exportCSV,
}))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

let root: Root
let container: HTMLDivElement

describe("WelcomePromosClient", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    mocks.push.mockReset()
    mocks.exportCSV.mockReset()
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it("renders welcome promos & device details, filters by date preset, and switches to blocked attempts", async () => {
    const filters = normalizeWelcomeFilters({ preset: "all" })
    await act(async () => {
      root.render(
        <WelcomePromosClient
          filters={filters}
          telemetryMigrationPending={false}
          vouchers={{
            totalCount: 1,
            totalPages: 1,
            page: 1,
            summary: {
              totalIssued: 1,
              appSignupCount: 1,
              referralCount: 0,
              uniqueDeviceCount: 1,
              redeemedCount: 1,
              conversionRate: 100,
              totalRevenue: 1650,
              totalDiscount: 200,
            },
            pagedRows: [
              {
                id: "v1",
                voucherId: "v1",
                promoCodeId: "pc1",
                code: "WELCOME-APP99",
                source: "app_signup",
                userId: "u1",
                customerName: "Linthoi Chanu",
                customerEmail: "linthoi@example.com",
                customerPhone: "9876500001",
                deviceId: "android-hw-9876543210abcdef",
                devicePlatform: "android",
                deviceModel: "Samsung SM-S918B",
                deviceOs: "Android 14",
                pushPlatforms: ["android"],
                pushTokenCount: 1,
                referralCode: null,
                referrerName: null,
                referrerId: null,
                discountValue: 200,
                minOrderAmount: 999,
                isActive: true,
                usedCount: 1,
                usageLimit: 1,
                startsAt: "2026-12-08T10:00:00Z",
                expiresAt: "2026-12-30T10:00:00Z",
                issuedAt: "2026-12-09T09:00:00Z",
                redeemedAt: "2026-12-09T11:00:00Z",
                orderId: "ord99",
                orderTotal: 1650,
                promoDiscountAmount: 200,
                orderStatus: "confirmed",
              },
            ],
          }}
          blocked={{
            totalCount: 1,
            totalPages: 1,
            page: 1,
            pagedRows: [
              {
                id: "b1",
                userId: "u2",
                customerName: "Second Account",
                customerEmail: "dup@example.com",
                customerPhone: "9876500002",
                deviceId: "android-hw-9876543210abcdef",
                devicePlatform: "android",
                deviceModel: "Samsung SM-S918B",
                deviceOs: "Android 14",
                source: "app_signup",
                existingUserId: "u1",
                existingUserName: "Linthoi Chanu",
                outcome: "blocked_duplicate_device",
                createdAt: "2026-12-09T12:00:00Z",
              },
            ],
          }}
        />
      )
    })

    expect(container.textContent).toContain("WELCOME-APP99")
    expect(container.textContent).toContain("Samsung SM-S918B")
    expect(container.textContent).toContain("MUS-ORD99")

    const todayBtn = [...container.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Today"
    )!
    await act(async () => todayBtn.click())
    expect(mocks.push).toHaveBeenCalledWith("/admin/welcome-promos?preset=today")

    const blockedTab = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Blocked Device Attempts")
    )!
    await act(async () => blockedTab.click())
    expect(mocks.push).toHaveBeenCalledWith("/admin/welcome-promos?tab=blocked")
  })
})
