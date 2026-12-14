import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { WalletClient } from "./wallet-client"

const mocks = vi.hoisted(() => ({
  startWalletTopup: vi.fn(),
  completeWalletTopup: vi.fn(),
  claimGiftCardToWallet: vi.fn(),
  loadRazorpayCheckout: vi.fn(),
}))

vi.mock("@/app/actions/wallet", () => ({
  startWalletTopup: mocks.startWalletTopup,
  completeWalletTopup: mocks.completeWalletTopup,
  claimGiftCardToWallet: mocks.claimGiftCardToWallet,
}))

vi.mock("@/lib/razorpay-checkout", () => ({
  loadRazorpayCheckout: mocks.loadRazorpayCheckout,
}))

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: async () => ({ data: [] }),
          }),
        }),
      }),
    }),
  }),
}))

describe("WalletClient", () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    sessionStorage.clear()
    vi.clearAllMocks()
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

  it("prefills gift card claim from email link, claims into wallet, tops up via Razorpay, and filters passbook", async () => {
    mocks.claimGiftCardToWallet.mockResolvedValue({
      success: true,
      code: "GC-EMAIL1000",
      amount: 1000,
      balance: 1500,
    })
    mocks.startWalletTopup.mockResolvedValue({
      success: true,
      userId: "u1",
      topupId: "00000000-0000-4000-8000-000000000020",
      orderId: "order_w_1",
      amountPaise: 50000,
    })
    mocks.completeWalletTopup.mockResolvedValue({
      success: true,
      amount: 500,
      balance: 2000,
    })

    class FakeRazorpay {
      private opts: { handler: (r: { razorpay_payment_id: string; razorpay_signature: string }) => void }
      constructor(opts: { handler: (r: { razorpay_payment_id: string; razorpay_signature: string }) => void }) {
        this.opts = opts
      }
      open() {
        this.opts.handler({ razorpay_payment_id: "pay_w_1", razorpay_signature: "sig_w_1" })
      }
    }
    mocks.loadRazorpayCheckout.mockResolvedValue(FakeRazorpay)

    await act(async () =>
      root.render(
        <WalletClient
          userId="u1"
          userEmail="sana@example.test"
          userName="Sana"
          initialBalance={500}
          initialClaimCode="gc-email1000"
          initialTransactions={[
            {
              id: "tx-1",
              kind: "credit",
              source: "topup",
              amount: 1000,
              balance_before: 0,
              balance_after: 1000,
              reference_type: "wallet_topup",
              reference_id: "t1",
              note: "Added money via Razorpay",
              created_at: "2026-12-14T10:00:00Z",
            },
            {
              id: "tx-2",
              kind: "debit",
              source: "order_payment",
              amount: 500,
              balance_before: 1000,
              balance_after: 500,
              reference_type: "order",
              reference_id: "ord-1",
              note: "Paid at checkout",
              created_at: "2026-12-14T11:00:00Z",
            },
          ]}
        />
      )
    )

    expect(host.querySelector("[data-wallet-balance]")?.textContent).toContain("500")
    expect(host.textContent).toContain("M Wallet")
    expect(host.textContent).not.toContain("M Coins")
    const claimInput = host.querySelector("#wallet-claim-code") as HTMLInputElement
    expect(claimInput.value).toBe("GC-EMAIL1000")

    // Claim gift card to M Wallet
    const claimBtn = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Claim to M Wallet")
    )!
    await act(async () => claimBtn.click())
    expect(mocks.claimGiftCardToWallet).toHaveBeenCalledWith("GC-EMAIL1000")
    expect(host.querySelector("[data-wallet-balance]")?.textContent).toContain("1,500")

    // Open Add Money sheet & top-up via Razorpay
    const openAddBtn = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Add Money")
    )!
    await act(async () => openAddBtn.click())
    const preset500 = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.trim() === "₹500"
    )!
    await act(async () => preset500.click())
    const addBtn = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Add ₹500")
    )!
    await act(async () => addBtn.click())
    expect(mocks.startWalletTopup).toHaveBeenCalledWith(500)
    expect(mocks.completeWalletTopup).toHaveBeenCalledWith(
      expect.objectContaining({
        topupId: "00000000-0000-4000-8000-000000000020",
        paymentId: "pay_w_1",
        signature: "sig_w_1",
      })
    )
    expect(host.querySelector("[data-wallet-balance]")?.textContent).toContain("2,000")

    // Filter grouped passbook tabs
    const spentTab = [...host.querySelectorAll('button[role="tab"]')].find(
      (b) => b.textContent === "Spent"
    ) as HTMLButtonElement
    await act(async () => spentTab.click())
    expect(host.textContent).toContain("Paid at checkout")
    expect(host.textContent).not.toContain("Added to M Wallet")
  })
})
