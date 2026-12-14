import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import GiftCardsPage from "./page"

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  onAuthStateChange: vi.fn(),
  purchaseGiftCard: vi.fn(),
  completeGiftCardPurchase: vi.fn(),
  loadRazorpayCheckout: vi.fn(),
}))

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: mocks.getUser,
      onAuthStateChange: mocks.onAuthStateChange,
    },
  }),
}))

vi.mock("@/app/actions/gift-cards", () => ({
  purchaseGiftCard: mocks.purchaseGiftCard,
  completeGiftCardPurchase: mocks.completeGiftCardPurchase,
}))

vi.mock("@/lib/razorpay-checkout", () => ({
  loadRazorpayCheckout: mocks.loadRazorpayCheckout,
}))

describe("GiftCardsPage", () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    sessionStorage.clear()
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } })
    mocks.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    })
    mocks.purchaseGiftCard.mockReset()
    mocks.completeGiftCardPurchase.mockReset()
    mocks.loadRazorpayCheckout.mockReset()
    host = document.createElement("div")
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("updates preview amount and recipient name and prompts guests to sign in", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    await act(async () => root.render(<GiftCardsPage />))

    expect(host.querySelector("[data-gift-signin-prompt]")).toBeTruthy()
    expect(host.querySelector('a[href="/login?next=%2Fgift-cards"]')).toBeTruthy()

    const preset2k = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("2,000")
    )!
    await act(async () => preset2k.click())
    expect(host.textContent).toContain("₹2,000")

    const nameInput = host.querySelector("#gift-recipient-name") as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        nameInput,
        "Linthoi"
      )
      nameInput.dispatchEvent(new Event("input", { bubbles: true }))
    })
    expect(host.querySelector("[data-gift-card-preview]")?.textContent).toContain("For Linthoi")
  })

  it("completes Razorpay purchase flow and renders the issued gift code cleanly", async () => {
    mocks.purchaseGiftCard.mockResolvedValue({
      success: true,
      userId: "user-1",
      purchaseId: "00000000-0000-4000-8000-000000000001",
      orderId: "order_gift_1",
      amountPaise: 100000,
    })
    mocks.completeGiftCardPurchase.mockResolvedValue({
      success: true,
      emailSent: true,
      giftCard: { id: "gc-1", code: "GC-TESTCODE123" },
    })

    class FakeRazorpay {
      private opts: { handler: (r: { razorpay_payment_id: string; razorpay_signature: string }) => void }
      constructor(opts: { handler: (r: { razorpay_payment_id: string; razorpay_signature: string }) => void }) {
        this.opts = opts
      }
      open() {
        this.opts.handler({ razorpay_payment_id: "pay_1", razorpay_signature: "sig_1" })
      }
    }
    mocks.loadRazorpayCheckout.mockResolvedValue(FakeRazorpay)

    await act(async () => root.render(<GiftCardsPage />))

    const emailInput = host.querySelector("#gift-recipient-email") as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        emailInput,
        "linthoi@example.test"
      )
      emailInput.dispatchEvent(new Event("input", { bubbles: true }))
    })

    const submitBtn = host.querySelector('button[type="submit"]') as HTMLButtonElement
    await act(async () => submitBtn.click())

    expect(mocks.purchaseGiftCard).toHaveBeenCalledTimes(1)
    expect(mocks.completeGiftCardPurchase).toHaveBeenCalledWith({
      userId: "user-1",
      purchaseId: "00000000-0000-4000-8000-000000000001",
      paymentId: "pay_1",
      signature: "sig_1",
    })
    expect(host.querySelector("[data-issued-gift-code]")?.textContent).toBe("GC-TESTCODE123")
    expect(host.textContent).toContain("emailed this gift card to linthoi@example.test")
  })
})
