"use client"

import { memo, useState } from "react"
import { ChevronRight, Coins, Gift, Info, Loader2, Wallet, X } from "lucide-react"
import type { AvailableGiftCard } from "@/lib/gift-cards-server"

const INR = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
})

function formatInr(amount: number) {
    return INR.format(amount)
}

export interface CheckoutCreditsCardProps {
    walletBalance: number
    useWallet: boolean
    maxUsableWallet: number
    walletDiscount: number
    remainingWalletAfterOrder: number
    walletQuickChips: number[]
    walletAmountInput: string | null
    coinBalance: number
    useCoins: boolean
    coinDiscount: number
    potentialCoinDiscount: number
    giftCard: { code: string; remaining_balance: number } | null
    giftCardDiscount: number
    availableGiftCards: AvailableGiftCard[]
    applyingGiftCard: boolean
    giftCardError: string
    stockControlLocked: boolean
    adjustedTotal: number
    paymentLabel: string
    onToggleWallet: () => void
    onWalletAmountInputChange: (val: string | null) => void
    onToggleCoins: () => void
    onShowCoinInfo: () => void
    onApplyGiftCardByCode: (code: string, clearAfter?: boolean) => Promise<boolean> | Promise<void> | void
    onRemoveGiftCard: () => void
}

export const CheckoutCreditsCard = memo(function CheckoutCreditsCard({
    walletBalance,
    useWallet,
    maxUsableWallet,
    walletDiscount,
    remainingWalletAfterOrder,
    walletQuickChips,
    walletAmountInput,
    coinBalance,
    useCoins,
    coinDiscount,
    potentialCoinDiscount,
    giftCard,
    giftCardDiscount,
    availableGiftCards,
    applyingGiftCard,
    giftCardError,
    stockControlLocked,
    adjustedTotal,
    paymentLabel,
    onToggleWallet,
    onWalletAmountInputChange,
    onToggleCoins,
    onShowCoinInfo,
    onApplyGiftCardByCode,
    onRemoveGiftCard,
}: CheckoutCreditsCardProps) {
    const [localGiftCode, setLocalGiftCode] = useState("")

    const totalCreditsApplied = walletDiscount + coinDiscount + giftCardDiscount
    const coveragePct =
        maxUsableWallet > 0 && useWallet
            ? Math.min(100, Math.max(0, Math.round((walletDiscount / maxUsableWallet) * 100)))
            : 0

    return (
        <div className="rounded-2xl border border-stone-200/90 bg-[#FCFBF9] shadow-[0_2px_10px_rgba(15,23,42,0.04)] overflow-hidden divide-y divide-stone-200/70">
            {/* Unified Hub Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-gradient-to-r from-[#FAF5EE] to-[#FDF9F5]">
                <span className="text-[11px] font-black uppercase tracking-[0.14em] text-slate-700">
                    Store Credits &amp; Gift Cards
                </span>
                {totalCreditsApplied > 0 && (
                    <span className="rounded-full bg-emerald-100/90 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700 tabular-nums">
                        −₹{Math.round(totalCreditsApplied).toLocaleString("en-IN")} applied
                    </span>
                )}
            </div>

            {/* M Wallet Row */}
            {walletBalance > 0 && (
                <div data-checkout-wallet-toggle className="bg-white/80">
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-pink-50 border border-pink-100 flex items-center justify-center shrink-0">
                                <Wallet className="w-4 h-4 text-[#fc2779]" />
                            </span>
                            <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-bold text-gray-900">M Wallet</span>
                                    <span className="text-[11px] font-bold text-[#fc2779] bg-pink-50 border border-pink-100 px-2 py-0.5 rounded-full tabular-nums">
                                        {formatInr(walletBalance)}
                                    </span>
                                </div>
                                <p className="text-[11px] text-gray-500 mt-0.5">
                                    {useWallet && walletDiscount > 0
                                        ? `Using −₹${walletDiscount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
                                        : maxUsableWallet > 0
                                            ? `Up to ₹${maxUsableWallet.toLocaleString("en-IN", { maximumFractionDigits: 2 })} usable here`
                                            : "Already covered by other credits"}
                                </p>
                            </div>
                        </div>

                        <button
                            type="button"
                            aria-label="Toggle M Wallet payment"
                            aria-pressed={useWallet}
                            onClick={onToggleWallet}
                            disabled={stockControlLocked}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${useWallet ? "bg-[#fc2779]" : "bg-gray-200"}`}
                        >
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${useWallet ? "translate-x-6" : "translate-x-1"}`} />
                        </button>
                    </div>

                    {useWallet && maxUsableWallet > 0 && (
                        <div className="border-t border-stone-100 bg-[#FAF7F2]/80 px-4 py-3 space-y-2.5">
                            <div className="h-1.5 w-full rounded-full bg-stone-200/80 overflow-hidden">
                                <div
                                    className="h-full rounded-full bg-gradient-to-r from-[#fc2779] to-rose-400 transition-all duration-200"
                                    style={{ width: `${coveragePct}%` }}
                                />
                            </div>

                            <div className="flex items-center gap-2">
                                <label htmlFor="checkout-wallet-amount" className="text-xs font-medium text-gray-600 shrink-0">
                                    Use amount
                                </label>
                                <div className="relative flex-1 min-w-0">
                                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                                        ₹
                                    </span>
                                    <input
                                        id="checkout-wallet-amount"
                                        aria-label="M Wallet amount to use"
                                        type="number"
                                        inputMode="decimal"
                                        min={0}
                                        max={maxUsableWallet}
                                        step="0.01"
                                        disabled={stockControlLocked}
                                        value={walletAmountInput === null ? String(walletDiscount) : walletAmountInput}
                                        onChange={(e) => {
                                            const raw = e.target.value
                                            if (raw === "") {
                                                onWalletAmountInputChange("")
                                                return
                                            }
                                            const parsed = Number(raw)
                                            if (!Number.isFinite(parsed) || parsed < 0) return
                                            onWalletAmountInputChange(parsed > maxUsableWallet ? String(maxUsableWallet) : raw)
                                        }}
                                        onBlur={() => {
                                            if (walletAmountInput === "" || walletDiscount === maxUsableWallet) {
                                                if (walletDiscount === maxUsableWallet) onWalletAmountInputChange(null)
                                                return
                                            }
                                            onWalletAmountInputChange(String(walletDiscount))
                                        }}
                                        className="h-9 w-full rounded-xl border border-stone-200 bg-white pl-6 pr-2.5 text-sm font-bold tabular-nums text-gray-900 outline-none focus:border-[#fc2779]"
                                    />
                                </div>
                                <button
                                    type="button"
                                    disabled={stockControlLocked || walletDiscount === maxUsableWallet}
                                    onClick={() => onWalletAmountInputChange(null)}
                                    className="h-9 shrink-0 rounded-xl border border-pink-200 bg-pink-50 px-3 text-xs font-bold text-[#fc2779] hover:bg-pink-100 disabled:opacity-50"
                                >
                                    Max
                                </button>
                            </div>

                            {walletQuickChips.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {walletQuickChips.map((chip) => {
                                        const active = walletDiscount === chip
                                        return (
                                            <button
                                                key={chip}
                                                type="button"
                                                disabled={stockControlLocked}
                                                onClick={() => onWalletAmountInputChange(String(chip))}
                                                className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                                    active
                                                        ? "border-[#fc2779] bg-[#fc2779] text-white"
                                                        : "border-stone-200 bg-white text-gray-700 hover:border-stone-300"
                                                }`}
                                            >
                                                ₹{chip.toLocaleString("en-IN")}
                                            </button>
                                        )
                                    })}
                                </div>
                            )}

                            <p className="text-[11px] font-medium text-gray-500">
                                Using{" "}
                                <span className="font-bold text-gray-800">
                                    ₹{walletDiscount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                                </span>
                                {" · "}
                                ₹{remainingWalletAfterOrder.toLocaleString("en-IN", { maximumFractionDigits: 2 })} stays in M Wallet
                            </p>
                        </div>
                    )}
                </div>
            )}

            {/* M Coins Row */}
            {coinBalance > 0 && (
                <div className="flex items-center justify-between gap-3 px-4 py-3 bg-white/80">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center shrink-0">
                            <Coins className="w-4 h-4 text-amber-600" />
                        </span>
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-sm font-bold text-gray-900">M Coins</span>
                                <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full tabular-nums">
                                    {coinBalance} coins = ₹{coinBalance}
                                </span>
                                <button
                                    type="button"
                                    aria-label="What are M Coins?"
                                    onClick={(e) => {
                                        e.stopPropagation()
                                        onShowCoinInfo()
                                    }}
                                    className="text-gray-400 hover:text-gray-600 transition-colors"
                                >
                                    <Info className="w-3.5 h-3.5" />
                                </button>
                            </div>
                            <p className="text-[11px] text-gray-500 mt-0.5">
                                {useCoins && coinDiscount > 0
                                    ? `Saving −₹${coinDiscount.toLocaleString("en-IN")} on this order`
                                    : potentialCoinDiscount > 0
                                        ? `Save ₹${potentialCoinDiscount.toLocaleString("en-IN")} instantly`
                                        : "Order total is already covered"}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        aria-label="Toggle M Coins redemption"
                        aria-pressed={useCoins}
                        onClick={onToggleCoins}
                        disabled={stockControlLocked}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${useCoins ? "bg-[#fc2779]" : "bg-gray-200"}`}
                    >
                        <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${useCoins ? "translate-x-6" : "translate-x-1"}`}
                        />
                    </button>
                </div>
            )}

            {/* Gift Card Row */}
            <details open={availableGiftCards.length > 0 || Boolean(giftCard) || undefined} className="group bg-white/80">
                <summary className="flex items-center gap-2.5 px-4 py-3 cursor-pointer list-none text-sm font-bold text-gray-800 hover:bg-stone-50/70 transition-colors">
                    <span className="w-8 h-8 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                        <Gift className="w-4 h-4 text-slate-700" />
                    </span>
                    <span>Gift Card</span>
                    {giftCard ? (
                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full ml-auto">
                            Applied
                        </span>
                    ) : availableGiftCards.length > 0 ? (
                        <span className="ml-auto rounded-full bg-pink-50 border border-pink-100 px-2 py-0.5 text-[10px] font-bold text-[#fc2779]">
                            {availableGiftCards.length} available
                        </span>
                    ) : null}
                    <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform group-open:rotate-90 ${!giftCard && availableGiftCards.length === 0 ? "ml-auto" : ""}`} />
                </summary>
                <div className="px-4 pb-4">
                    {giftCard ? (
                        <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-3 flex items-center gap-3 mt-1">
                            <div className="w-9 h-9 bg-blue-500 rounded-lg flex items-center justify-center shrink-0">
                                <Gift className="w-[18px] h-[18px] text-white" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-bold text-gray-900 truncate">{giftCard.code}</p>
                                <p className="text-xs font-semibold text-blue-600">
                                    Balance: {formatInr(Number(giftCard.remaining_balance))}
                                </p>
                            </div>
                            <button
                                type="button"
                                aria-label="Remove gift card"
                                onClick={onRemoveGiftCard}
                            >
                                <X className="w-[18px] h-[18px] text-gray-400" />
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-2.5 mt-1">
                            {availableGiftCards.length > 0 && (
                                <div data-available-gift-cards className="space-y-1.5">
                                    <p className="text-[11px] font-semibold text-gray-500">Available on your account</p>
                                    <div className="space-y-1.5">
                                        {availableGiftCards.map((card) => (
                                            <div
                                                key={card.id}
                                                className="flex items-center justify-between gap-2 rounded-xl border border-pink-100 bg-pink-50/40 px-3 py-2"
                                            >
                                                <div className="min-w-0">
                                                    <p className="truncate font-mono text-xs font-bold text-gray-900">
                                                        {card.code}
                                                    </p>
                                                    <p className="text-[11px] font-semibold text-[#fc2779]">
                                                        Balance: {formatInr(Number(card.remaining_balance))}
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    aria-label={`Use gift card ${card.code}`}
                                                    disabled={applyingGiftCard}
                                                    onClick={() => void onApplyGiftCardByCode(card.code)}
                                                    className="h-8 shrink-0 rounded-lg bg-[#fc2779] px-3 text-xs font-bold text-white hover:bg-[#e01567] disabled:opacity-40 transition-colors"
                                                >
                                                    {applyingGiftCard ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Use"}
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <div className="bg-white border border-stone-200 rounded-xl p-2.5">
                                <div className="flex items-center gap-2">
                                    <input
                                        type="text"
                                        aria-label="Gift card code"
                                        placeholder="Enter gift card code"
                                        value={localGiftCode}
                                        onChange={(e) => setLocalGiftCode(e.target.value.toUpperCase())}
                                        className="flex-1 h-9 px-3 rounded-lg border border-stone-200 text-sm font-medium text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779] transition-colors placeholder:text-gray-400"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => {
                                            void Promise.resolve(onApplyGiftCardByCode(localGiftCode, true)).then((ok) => {
                                                if (ok !== false) setLocalGiftCode("")
                                            })
                                        }}
                                        disabled={applyingGiftCard || !localGiftCode.trim()}
                                        className="h-9 px-4 bg-[#fc2779] text-white text-xs font-bold rounded-lg disabled:opacity-40 hover:bg-[#e01567] transition-colors shrink-0"
                                    >
                                        {applyingGiftCard ? <Loader2 className="w-4 h-4 animate-spin" /> : "Apply"}
                                    </button>
                                </div>
                                {giftCardError && (
                                    <p className="text-[11px] font-medium text-red-500 mt-2">{giftCardError}</p>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </details>

            {/* Remaining Payable Readout */}
            {totalCreditsApplied > 0 && (
                <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 text-white text-xs">
                    <span className="font-medium text-slate-300">
                        Credits applied: −₹{Math.round(totalCreditsApplied).toLocaleString("en-IN")}
                    </span>
                    <span className="font-extrabold tabular-nums">
                        {adjustedTotal === 0
                            ? "Fully covered · ₹0 to pay"
                            : `Pay via ${paymentLabel}: ${formatInr(adjustedTotal)}`}
                    </span>
                </div>
            )}
        </div>
    )
})
