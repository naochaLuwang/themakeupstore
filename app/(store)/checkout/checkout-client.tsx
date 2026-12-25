"use client"

import { useState, useEffect, useMemo, useRef, useCallback } from "react"
import { useCart } from "@/components/store/use-cart"
import { lineSubtotal, linePriceLabel } from "@/lib/line-pricing"
import { roundMoney } from "@/lib/promotion-engine"
import { getCheckoutQuote } from "@/app/actions/offer-quote"
import { paidCartKey } from "@/lib/cart-key"
import { cartStockIssue } from "@/lib/cart-stock"
import { placeOrder } from "@/app/actions/orders"
import { getActivePromos, validatePromoCode } from "@/app/actions/promo"
import { claimGrowthWelcomeAndReferral } from "@/app/actions/growth-rewards"
import { validateGiftCard } from "@/app/actions/gift-cards"
import { getAvailableBalance } from "@/app/actions/loyalty"
import { getAvailableWalletBalance } from "@/app/actions/wallet"
import { deleteSavedAddress } from "@/app/actions/addresses"
import { useRouter } from "next/navigation"
import {
    Plus, Loader2, Check, ChevronRight,
    MapPin, ShoppingBag, Ticket, X, Percent, Gift, Tag, Coins, Store, Truck, Trash2, ExternalLink, Lock,
} from "lucide-react"
import { checkPromoEligibility, recommendBagPromos } from "@/lib/promo-helper"
import { usePromotions } from "@/hooks/use-promotions"

import { createClient } from "@/utils/supabase/client"
import { AddressForm } from "@/components/store/address-form"
import { CheckoutSavingsCard } from "@/components/store/checkout-savings-card"
import { CheckoutCreditsCard } from "@/components/store/checkout-credits-card"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

import {
    COD_MAX_MRP_LIMIT,
    COD_MRP_LIMIT_MESSAGE,
    FREE_SHIPPING_THRESHOLD,
    isCodDisabledByMrp,
} from "@/lib/cart-constants"
import { STORE_DIRECTIONS_URL } from "@/lib/store-info"
import { formatEstimatedDeliveryDate } from "@/lib/pincode-delivery"
import { DispatchCutoffNotice } from "@/components/store/dispatch-cutoff-notice"
import { Capacitor } from "@capacitor/core"
import { APP_ONLY_COUPON_MESSAGE, isAppOnlyWelcomePromo, isPersonalWelcomePromo } from "@/lib/app-coupon"
import { hapticLight } from "@/lib/haptics"
import type { AvailableGiftCard } from "@/lib/gift-cards-server"

const INR_FORMATTER = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 })
const formatCurrency = (n: number) => INR_FORMATTER.format(n)
const EMPTY_PROMOS: any[] = []
const RAZORPAY_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js"
let razorpayLoadPromise: Promise<boolean> | null = null

function ensureRazorpayScript(): Promise<boolean> {
    if (typeof window === "undefined" || typeof document === "undefined") return Promise.resolve(false)
    if ((window as any).Razorpay) return Promise.resolve(true)
    if (razorpayLoadPromise) return razorpayLoadPromise

    razorpayLoadPromise = new Promise<boolean>((resolve) => {
        const existing = document.querySelector<HTMLScriptElement>(`script[src="${RAZORPAY_SCRIPT_SRC}"]`)
        if (existing) {
            if ((window as any).Razorpay) {
                resolve(true)
                return
            }
            existing.addEventListener("load", () => resolve(Boolean((window as any).Razorpay)), { once: true })
            existing.addEventListener("error", () => {
                razorpayLoadPromise = null
                resolve(false)
            }, { once: true })
            return
        }

        const script = document.createElement("script")
        script.src = RAZORPAY_SCRIPT_SRC
        script.async = true
        script.onload = () => resolve(Boolean((window as any).Razorpay))
        script.onerror = () => {
            razorpayLoadPromise = null
            resolve(false)
        }
        document.body.appendChild(script)
    })

    return razorpayLoadPromise
}

interface CheckoutClientProps {
    profile: any
    initialAddresses: any[]
    allPromos?: any[]
    availableGiftCards?: AvailableGiftCard[]
    initialWalletBalance?: number
    initialCoinBalance?: number
}

export default function CheckoutClient({
    profile,
    initialAddresses,
    allPromos = EMPTY_PROMOS,
    availableGiftCards = [],
    initialWalletBalance = 0,
    initialCoinBalance,
}: CheckoutClientProps) {
    const { checking: checkingOffers, error: offerError, refresh: refreshOffers } = usePromotions()
    const supabase = useMemo(() => createClient(), [])
    const router = useRouter()
    const {
        items, shippingPrice, selectedShippingId, shippingLabel, deliveryTimeLabel,
        setShippingMethod, getSubtotal, setShippingPincode,
        appliedPromo, setAppliedPromo, getDiscountAmount, getFinalTotal,
        getGiftItems, getBXGYTotalDiscount, bxgyDiscounts, hasAutomaticOffer, removeItem, updateQuantity,
    } = useCart()

    const [mounted, setMounted] = useState(false)
    const [loading, setLoading] = useState(false)
    const [reviewRequired, setReviewRequired] = useState(() => useCart.getState().items.some(item => !!cartStockIssue(item)))
    const correctionFocus = useRef(false)
    const checkoutItemsRef = useRef<HTMLDivElement>(null)
    const reviewTotalRef = useRef<HTMLButtonElement>(null)
    const continueShoppingRef = useRef<HTMLButtonElement>(null)
    useEffect(() => useCart.subscribe(state => {
        if (state.items.some(item => !!cartStockIssue(item))) setReviewRequired(true)
    }), [])
    const [savedAddresses, setSavedAddresses] = useState(initialAddresses)
    const [selectedAddress, setSelectedAddress] = useState<any | null>(
        initialAddresses.find((a: any) => a.is_default) || initialAddresses[0] || null
    )
    const [fulfillmentType, setFulfillmentType] = useState<"delivery" | "pickup">(() => {
        if (typeof window === "undefined" || !profile?.id) return "delivery"
        try {
            const raw = window.localStorage.getItem(`tms:checkout-prefs:v1:${profile.id}`)
            const parsed = raw ? JSON.parse(raw) : null
            return parsed?.fulfillmentType === "pickup" ? "pickup" : "delivery"
        } catch {
            return "delivery"
        }
    })
    const [pickupName, setPickupName] = useState<string>(
        initialAddresses.find((a: any) => a.is_default)?.full_name || initialAddresses[0]?.full_name || profile?.full_name || ""
    )
    const [pickupPhone, setPickupPhone] = useState<string>(
        initialAddresses.find((a: any) => a.is_default)?.phone || initialAddresses[0]?.phone || profile?.phone || ""
    )
    const [showAddressPicker, setShowAddressPicker] = useState(false)
    const [confirmDeleteAddrId, setConfirmDeleteAddrId] = useState<string | null>(null)
    const [deletingAddrId, setDeletingAddrId] = useState<string | null>(null)
    const [addressPickerNotice, setAddressPickerNotice] = useState<{ type: "error" | "success"; text: string } | null>(null)
    const [showPromoPicker, setShowPromoPicker] = useState(false)
    const [livePromos, setLivePromos] = useState<any[]>(allPromos)
    const [showWelcomePopup, setShowWelcomePopup] = useState(false)
    const [welcomePopupBusy, setWelcomePopupBusy] = useState(false)
    const [isAddModalOpen, setIsAddModalOpen] = useState(false)

    const [showBreakup, setShowBreakup] = useState(false)
    const currency = formatCurrency
    const [giftCard, setGiftCard] = useState<any | null>(null)
    const [applyingGiftCard, setApplyingGiftCard] = useState(false)
    const [giftCardError, setGiftCardError] = useState("")
    const [coinBalance, setCoinBalance] = useState(initialCoinBalance ?? 0)
    const [useCoins, setUseCoins] = useState(false)
    const [showCoinInfo, setShowCoinInfo] = useState(false)
    const [walletBalance, setWalletBalance] = useState(initialWalletBalance)
    const [useWallet, setUseWallet] = useState(false)
    const [walletAmountInput, setWalletAmountInput] = useState<string | null>(null)
    const coinsVerifiedRef = useRef(initialCoinBalance !== undefined)
    const walletVerifiedRef = useRef(false)
    const [checkoutNotice, setCheckoutNotice] = useState<{ type: "error" | "info" | "success"; text: string } | null>(null)
    const [promoNotice, setPromoNotice] = useState<{ type: "error" | "success"; text: string } | null>(null)
    const [pendingPaidOrder, setPendingPaidOrder] = useState<{ userId: string; args: Parameters<typeof placeOrder> } | null>(null)
    const [keyboardOpen, setKeyboardOpen] = useState(false)
    useEffect(() => {
        setPendingPaidOrder(null)
        if (!profile?.id) return
        try {
            const raw = sessionStorage.getItem(`checkout-payment-confirmation:${profile.id}`)
            if (raw) {
                const saved = JSON.parse(raw)
                if (saved.userId === profile.id && Array.isArray(saved.args) && saved.args.length === 10) setPendingPaidOrder(saved)
            }
        } catch { /* Confirmation remains retryable in memory when storage is unavailable. */ }
    }, [profile?.id])
    const confirmPaidOrder = async (pending: { userId: string; args: Parameters<typeof placeOrder> }) => {
        if (pending.userId !== profile?.id) {
            setCheckoutNotice({ type: "error", text: "Sign in to the account used for this payment" })
            return
        }
        setCheckoutNotice(null)
        setLoading(true)
        try {
            const result = await placeOrder(...pending.args)
            if (!result.success) throw new Error(result.message || 'Order confirmation failed')
            try { sessionStorage.removeItem(`checkout-payment-confirmation:${profile.id}`) } catch { /* The order is already committed. */ }
            setPendingPaidOrder(null)
            router.push(`/checkout/success?orderId=${result.orderId}`)
        } catch (error) {
            setCheckoutNotice({ type: "error", text: error instanceof Error ? error.message : 'Could not confirm the paid order. Retry confirmation without paying again.' })
        } finally { setLoading(false) }
    }
    const checkoutAttempt = useRef<{ fingerprint: string; key: string } | null>(null)
    const [paymentMethod, setPaymentMethod] = useState<"cod" | "razorpay">("razorpay")

    useEffect(() => {
        if (!profile?.id) return
        try {
            window.localStorage.setItem(
                `tms:checkout-prefs:v1:${profile.id}`,
                JSON.stringify({ fulfillmentType })
            )
        } catch { /* ignore storage errors */ }
    }, [profile?.id, fulfillmentType])

    useEffect(() => { setMounted(true) }, [])

    useEffect(() => {
        if (typeof window === "undefined") return
        let blurTimer: ReturnType<typeof setTimeout> | null = null
        const isEditableTextField = (el: EventTarget | null) => {
            if (!(el instanceof HTMLElement)) return false
            if (el.tagName === "TEXTAREA") return true
            if (el.tagName === "INPUT") {
                const inputType = ((el as HTMLInputElement).type || "text").toLowerCase()
                return !["checkbox", "radio", "button", "submit", "reset", "file"].includes(inputType)
            }
            return false
        }
        const onFocusIn = (e: FocusEvent) => {
            if (blurTimer) {
                clearTimeout(blurTimer)
                blurTimer = null
            }
            if (window.innerWidth < 768 && isEditableTextField(e.target)) {
                setKeyboardOpen(true)
            }
        }
        const onFocusOut = () => {
            if (blurTimer) clearTimeout(blurTimer)
            blurTimer = setTimeout(() => {
                if (window.innerWidth >= 768 || !isEditableTextField(document.activeElement)) {
                    setKeyboardOpen(false)
                }
            }, 80)
        }
        document.addEventListener("focusin", onFocusIn)
        document.addEventListener("focusout", onFocusOut)
        return () => {
            if (blurTimer) clearTimeout(blurTimer)
            document.removeEventListener("focusin", onFocusIn)
            document.removeEventListener("focusout", onFocusOut)
        }
    }, [])

    useEffect(() => {
        setLivePromos(allPromos)
    }, [allPromos])

    useEffect(() => {
        if (!mounted) return
        let cancelled = false

        const refreshPromosFromServer = async () => {
            try {
                if (typeof getActivePromos !== "function") return
                const promos = await getActivePromos()
                if (!cancelled && Array.isArray(promos)) {
                    setLivePromos(promos)
                }
            } catch { /* ignore transient refresh errors */ }
        }

        const onVoucherIssued = () => {
            void refreshPromosFromServer()
        }
        window.addEventListener("tms:growth-voucher-issued", onVoucherIssued)

        // Native app signups arriving immediately on /checkout might beat GrowthClaimSync
        if (Capacitor.isNativePlatform() && !livePromos.some(isPersonalWelcomePromo) && typeof claimGrowthWelcomeAndReferral === "function") {
            claimGrowthWelcomeAndReferral({ isNativeApp: true })
                .then(async (res) => {
                    if (!cancelled && res?.ok && (res.newlyIssuedCode || res.existingCode)) {
                        await refreshPromosFromServer()
                    }
                })
                .catch(() => { })
        }

        return () => {
            cancelled = true
            window.removeEventListener("tms:growth-voucher-issued", onVoucherIssued)
        }
    }, [mounted])

    useEffect(() => {
        if (profile?.id && initialCoinBalance === undefined) {
            getAvailableBalance(profile.id)
                .then((bal) => {
                    coinsVerifiedRef.current = true
                    setCoinBalance(bal)
                })
                .catch(() => { })
        }
    }, [profile?.id, initialCoinBalance])

    useEffect(() => {
        let cancelled = false
        if (fulfillmentType === "pickup") {
            setShippingMethod({ id: "pickup", name: "Wangkhei Store Pickup", price: 0, delivery_time_label: "Ready in ~2 hours (9:00 AM – 6:00 PM)" })
            setShippingPincode("795005")
            return () => { cancelled = true }
        }
        if (!selectedAddress) {
            setShippingMethod({ id: "", name: "", price: 0, delivery_time_label: "" })
            setShippingPincode("")
            return () => { cancelled = true }
        }
        const joinedMethod = Array.isArray(selectedAddress.shipping_methods)
            ? selectedAddress.shipping_methods[0]
            : selectedAddress.shipping_methods
        if (joinedMethod && joinedMethod.id && joinedMethod.name != null && joinedMethod.price != null) {
            setShippingMethod({
                id: joinedMethod.id,
                name: joinedMethod.name,
                price: Number(joinedMethod.price),
                delivery_time_label: joinedMethod.delivery_time_label || "",
            })
            setShippingPincode(selectedAddress.pincode || "")
            return () => { cancelled = true }
        }
        const fetchShippingByPincode = async () => {
            if (!selectedAddress?.pincode) return

            const { data: zones, error } = await supabase
                .from("shipping_zones")
                .select("id, shipping_methods(id, name, price, delivery_time_label)")
                .eq("pincode", selectedAddress.pincode)

            if (cancelled) return

            if (error) {
                console.error("Shipping zone lookup failed:", error)
                return
            }

            const zone = zones?.[0]
            const method = zone?.shipping_methods?.[0]

            if (method) {
                setShippingMethod({ id: method.id, name: method.name, price: Number(method.price), delivery_time_label: method.delivery_time_label })
            } else {
                setShippingMethod({ id: "", name: "", price: 0, delivery_time_label: "" })
            }
            setShippingPincode(selectedAddress.pincode)
        }
        fetchShippingByPincode()
        return () => { cancelled = true }
    }, [fulfillmentType, selectedAddress, setShippingMethod, setShippingPincode, supabase])

    const subtotal = getSubtotal()
    const currentSubtotal = mounted ? subtotal : 0
    const discountAmount = mounted ? getDiscountAmount() : 0
    const bxgyDiscount = mounted ? getBXGYTotalDiscount() : 0
    const discountMap = useMemo(() => {
        const map: Record<string, { amount: number; freeQty: number }> = {}
            ; (bxgyDiscounts || []).forEach((d: any) => {
                const existing = map[d.variant_id] || { amount: 0, freeQty: 0 }
                existing.amount += d.discount_amount
                existing.freeQty += d.free_quantity || 0
                map[d.variant_id] = existing
            })
        return map
    }, [bxgyDiscounts])
    const giftItems = mounted ? getGiftItems() : []
    const total = mounted ? getFinalTotal() : 0
    const giftCardDiscount = giftCard ? Math.min(Number(giftCard.remaining_balance), total) : 0
    const maxUsableWallet = walletBalance > 0 ? roundMoney(Math.min(walletBalance, Math.max(0, total - giftCardDiscount))) : 0
    const parsedWalletInput = walletAmountInput === null ? null : Number(walletAmountInput)
    const desiredWalletAmount =
        parsedWalletInput === null
            ? maxUsableWallet
            : Number.isFinite(parsedWalletInput) && parsedWalletInput >= 0
            ? roundMoney(parsedWalletInput)
            : 0
    const walletDiscount = useWallet && maxUsableWallet > 0 ? roundMoney(Math.min(desiredWalletAmount, maxUsableWallet)) : 0
    const remainingWalletAfterOrder = roundMoney(Math.max(0, walletBalance - walletDiscount))
    const walletQuickChips = useMemo(() => {
        const candidates = [100, 250, 500, 1000, 2000].filter((amt) => amt < maxUsableWallet)
        if (candidates.length > 0) return candidates.slice(0, 3)
        const half = Math.floor(maxUsableWallet / 2)
        return half >= 1 ? [half] : []
    }, [maxUsableWallet])
    const coinDiscount = useCoins && coinBalance > 0 ? Math.min(coinBalance, Math.floor(Math.max(0, total - giftCardDiscount - walletDiscount))) : 0
    const adjustedTotal = Math.max(0, roundMoney(total - giftCardDiscount - walletDiscount - coinDiscount))
    const cartMrpTotal = useMemo(
        () =>
            roundMoney(
                items
                    .filter((item) => !item.is_gift && !item.is_bxgy_free)
                    .reduce(
                        (sum, item) =>
                            sum + Number(item.mrp || item.originalPrice || item.price || 0) * Number(item.quantity || 1),
                        0
                    )
            ),
        [items]
    )
    const codDisabled = isCodDisabledByMrp({
        mrpTotal: cartMrpTotal,
        fulfillmentType,
        payableTotal: adjustedTotal,
    })
    const effectivePaymentMethod = codDisabled ? "razorpay" : paymentMethod
    useEffect(() => {
        if (!mounted || pendingPaidOrder || effectivePaymentMethod !== "razorpay" || adjustedTotal <= 0) return
        const timer = setTimeout(() => {
            void ensureRazorpayScript()
        }, 600)
        return () => clearTimeout(timer)
    }, [mounted, pendingPaidOrder, effectivePaymentMethod, adjustedTotal])
    const hasPaidItems = items.some(item => !item.is_gift && !item.is_bxgy_free)
    const hasStockProblems = items.some(item => !!cartStockIssue(item))
    const checkoutBlocked = !hasPaidItems || hasStockProblems || checkingOffers || !!offerError || reviewRequired
    const stockControlLocked = loading || !!pendingPaidOrder
    useEffect(() => {
        if (!correctionFocus.current || loading) return
        const target = hasStockProblems ? checkoutItemsRef.current?.querySelector<HTMLButtonElement>('[data-stock-correction]:not([disabled])')
            : !hasPaidItems ? continueShoppingRef.current
                : !checkingOffers && !offerError ? reviewTotalRef.current : null
        if (target && !target.disabled) { target.focus(); correctionFocus.current = false }
    }, [items, hasStockProblems, hasPaidItems, checkingOffers, offerError, loading, reviewRequired])
    const normalizedPickupPhone = useMemo(() => {
        const digits = pickupPhone.replace(/\D/g, "")
        if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2)
        if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1)
        return digits
    }, [pickupPhone])
    const isValidPickupPhone = /^[6-9]\d{9}$/.test(normalizedPickupPhone)

    const activeOrderAddress = useMemo(() => (
        fulfillmentType === "pickup"
            ? {
                full_name: pickupName.trim(),
                phone: normalizedPickupPhone,
                street: "Michael Plaza 1st Floor, Wangkhei Angom Leikai",
                city: "Imphal East",
                state: "Manipur",
                pincode: "795005",
            }
            : selectedAddress
    ), [fulfillmentType, pickupName, normalizedPickupPhone, selectedAddress])
    const hasFulfillmentReady = fulfillmentType === "pickup"
        ? Boolean(pickupName.trim()) && isValidPickupPhone
        : Boolean(selectedAddress) && Boolean(selectedShippingId)
    const isFreeShipping = fulfillmentType === "pickup" || (currentSubtotal >= FREE_SHIPPING_THRESHOLD && selectedShippingId)

    const handleAddressAdded = (newAddr: any) => {
        setSavedAddresses((prev: any) => [
            newAddr,
            ...prev.map((a: any) => (newAddr?.is_default ? { ...a, is_default: false } : a)),
        ])
        setSelectedAddress(newAddr)
        if (!pickupName.trim() && newAddr?.full_name) setPickupName(newAddr.full_name)
        if (!pickupPhone.trim() && newAddr?.phone) setPickupPhone(newAddr.phone)
        setIsAddModalOpen(false)
    }

    const handleSelectAddress = (addr: any) => {
        if (loading || deletingAddrId) return
        hapticLight()
        setConfirmDeleteAddrId(null)
        setAddressPickerNotice(null)
        setSelectedAddress(addr)
        setShowAddressPicker(false)
    }

    const handleDeleteSavedAddress = async (addrId: string) => {
        if (loading || deletingAddrId) return
        setAddressPickerNotice(null)
        setDeletingAddrId(addrId)
        try {
            const res = await deleteSavedAddress(addrId)
            if (!res.ok) {
                setAddressPickerNotice({ type: "error", text: res.error })
                return
            }
            const remaining = savedAddresses
                .filter((a: any) => a.id !== addrId)
                .map((a: any) => (res.nextDefaultId && a.id === res.nextDefaultId ? { ...a, is_default: true } : a))
            setSavedAddresses(remaining)
            setConfirmDeleteAddrId(null)
            if (selectedAddress?.id === addrId) {
                setSelectedAddress(remaining[0] || null)
            }
            setAddressPickerNotice({ type: "success", text: "Saved address removed" })
        } finally {
            setDeletingAddrId(null)
        }
    }

    const handleApplyPromo = useCallback(async (promo: any) => {
        if (loading) return
        hapticLight()
        setPromoNotice(null)
        if (hasAutomaticOffer) {
            setPromoNotice({ type: "error", text: "Coupons cannot be combined with these offers" })
            return
        }
        const isNativeApp = Capacitor.isNativePlatform()
        if (isAppOnlyWelcomePromo(promo) && !isNativeApp) {
            setPromoNotice({ type: "error", text: APP_ONLY_COUPON_MESSAGE })
            return
        }
        try {
            const result = await validatePromoCode(promo.code, items, { isNativeApp })
            if (result.success) {
                setAppliedPromo({
                    ...result,
                    allowedProductIds: promo.promo_code_products?.map((p: any) => String(p.product_id)),
                    allowedCategoryIds: promo.promo_code_categories?.map((c: any) => String(c.category_id)),
                })
                setShowPromoPicker(false)
            } else {
                setPromoNotice({ type: "error", text: result.message || "Cannot apply this coupon" })
            }
        } catch (err: any) {
            setPromoNotice({ type: "error", text: err?.message || "Failed to apply coupon" })
        }
    }, [loading, hasAutomaticOffer, items, setAppliedPromo])

    const handleApplyTypedCode = useCallback(async (rawCode: string) => {
        const normalized = rawCode.trim().toUpperCase()
        if (!normalized || loading) return
        const matched = livePromos.find((p: any) => String(p.code || "").toUpperCase() === normalized)
        if (matched) {
            await handleApplyPromo(matched)
            return
        }
        await handleApplyPromo({ code: normalized })
    }, [livePromos, handleApplyPromo, loading])

    const handleRemovePromo = useCallback(() => {
        if (loading) return
        hapticLight()
        setAppliedPromo(null)
        setPromoNotice(null)
    }, [loading, setAppliedPromo])

    const applyGiftCardByCode = useCallback(async (rawCode: string, _clearInput = false) => {
        const trimmed = rawCode.trim()
        if (loading || !trimmed) return false
        setApplyingGiftCard(true)
        setGiftCardError("")
        try {
            const res = await validateGiftCard(trimmed)
            if (res.success) {
                setGiftCard(res.giftCard)
                return true
            }
            setGiftCardError(res.message || "Invalid gift card")
            return false
        } finally {
            setApplyingGiftCard(false)
        }
    }, [loading])

    const handleRemoveGiftCard = useCallback(() => {
        if (loading) return
        setGiftCard(null)
    }, [loading])

    const handleToggleCoinRedemption = useCallback(() => {
        if (stockControlLocked) return
        hapticLight()
        if (useCoins) {
            setUseCoins(false)
            return
        }
        if (coinBalance <= 0) {
            setCheckoutNotice({ type: "info", text: "No M Coins available right now" })
            return
        }
        setUseCoins(true)
        if (profile?.id && !coinsVerifiedRef.current) {
            getAvailableBalance(profile.id)
                .then((balance) => {
                    coinsVerifiedRef.current = true
                    setCoinBalance(balance)
                    if (balance <= 0) {
                        setUseCoins(false)
                        setCheckoutNotice({ type: "info", text: "No M Coins available right now" })
                    }
                })
                .catch(() => { })
        }
    }, [stockControlLocked, useCoins, coinBalance, profile?.id])

    const handleToggleWallet = useCallback(() => {
        if (stockControlLocked) return
        hapticLight()
        if (useWallet) {
            setUseWallet(false)
            return
        }
        if (walletBalance <= 0) {
            setCheckoutNotice({ type: "info", text: "No M Wallet balance available" })
            return
        }
        setWalletAmountInput(null)
        setUseWallet(true)
        if (profile?.id && !walletVerifiedRef.current) {
            getAvailableWalletBalance(profile.id)
                .then((liveBalance) => {
                    walletVerifiedRef.current = true
                    setWalletBalance(liveBalance)
                    if (liveBalance <= 0) {
                        setUseWallet(false)
                        setCheckoutNotice({ type: "info", text: "No M Wallet balance available" })
                    }
                })
                .catch(() => {
                    setCheckoutNotice({ type: "error", text: "Could not verify M Wallet balance" })
                })
        }
    }, [stockControlLocked, useWallet, walletBalance, profile?.id])

    const checkCurrentCheckout = async () => {
        const inputKey = paidCartKey(items)
        const quoteRevision = useCart.getState().offerQuoteRevision
        const isPickup = fulfillmentType === "pickup"
        const isNativeApp = Capacitor.isNativePlatform()
        const checked = await getCheckoutQuote(items, {
            fulfillmentType,
            shippingMethodId: isPickup ? "" : selectedShippingId!,
            pincode: isPickup ? "795005" : String(selectedAddress.pincode),
            promoCode: appliedPromo?.code,
            giftCardCode: giftCard?.code,
            ...(walletDiscount > 0 ? { walletAmount: walletDiscount } : {}),
            coinAmount: coinDiscount,
            isNativeApp,
        })
        if (paidCartKey(useCart.getState().items) !== inputKey) throw new Error('Your basket changed. Please review it before placing your order.')
        if (useCart.getState().offerQuoteRevision !== quoteRevision) {
            setReviewRequired(true)
            throw new Error('Your basket availability changed. Please review checkout again.')
        }
        if (!checked.success) {
            if (checked.stock) {
                useCart.getState().applyCartStock(checked.stock, checked.message)
                setReviewRequired(true)
                return null
            }
            throw new Error(checked.message)
        }
        const quote = checked.quote
        const oldGiftRules = items.filter(i => i.is_gift).map(i => i.gift_rule_id).sort().join(',')
        const newGiftRules = quote.freeItems.map(g => g.ruleId).sort().join(',')
        useCart.getState().applyOfferQuote(quote)
        setShippingMethod({
            id: isPickup ? "pickup" : selectedShippingId!,
            name: quote.shippingLabel,
            price: quote.shippingBasePrice,
            delivery_time_label: quote.deliveryTimeLabel || undefined,
        })
        const changed = Math.round(adjustedTotal * 100) !== Math.round(quote.total * 100) || oldGiftRules !== newGiftRules || inputKey !== paidCartKey(quote.items)
        return { ...checked, changed }
    }

    const handleStockCorrection = (variantId: string, quantity?: number) => {
        if (stockControlLocked) return
        correctionFocus.current = true
        setReviewRequired(true)
        if (quantity === undefined) removeItem(variantId)
        else updateQuantity(variantId, quantity)
    }

    const handleReviewTotal = async () => {
        if (stockControlLocked || hasStockProblems || !hasPaidItems || !hasFulfillmentReady) return
        setCheckoutNotice(null)
        setLoading(true)
        try {
            const checked = await checkCurrentCheckout()
            if (!checked) return
            if (checked.changed) {
                setCheckoutNotice({ type: "info", text: 'Your total or offers changed. Please review the updated amount.' })
                return
            }
            setReviewRequired(false)
        } catch (error) {
            setCheckoutNotice({ type: "error", text: error instanceof Error ? error.message : 'Could not verify the updated total' })
        } finally { setLoading(false) }
    }

    const handlePlaceOrder = async () => {
        if (loading) return
        setCheckoutNotice(null)
        if (pendingPaidOrder) { await confirmPaidOrder(pendingPaidOrder); return }
        if (checkoutBlocked || useCart.getState().items.some(item => !!cartStockIssue(item))) return
        if (fulfillmentType === "pickup") {
            if (!pickupName.trim()) {
                setCheckoutNotice({ type: "error", text: "Please enter a contact name for store pickup" })
                return
            }
            if (!isValidPickupPhone) {
                setCheckoutNotice({ type: "error", text: "Please enter a valid 10-digit mobile number for store pickup" })
                return
            }
        } else {
            if (!selectedAddress) {
                setCheckoutNotice({ type: "error", text: "Please select a delivery address" })
                return
            }
            if (!selectedShippingId) {
                setCheckoutNotice({ type: "error", text: "Sorry, we don't deliver to your pincode yet" })
                return
            }
        }
        setLoading(true)
        try {
            const checked = await checkCurrentCheckout()
            if (!checked) { setLoading(false); return }
            const quote = checked.quote
            if (checked.changed) {
                setReviewRequired(true)
                setCheckoutNotice({ type: "info", text: 'Your prices or offers were updated. Please review the basket and place your order again.' })
                setLoading(false)
                return
            }
            const canonicalItems = useCart.getState().items
            const isNativeApp = Capacitor.isNativePlatform()
            const commonOrderArgs = [
                activeOrderAddress, canonicalItems,
                {
                    total: quote.total, price: quote.shippingPrice, methodName: quote.shippingLabel, deliveryTimeLabel: quote.deliveryTimeLabel || undefined,
                    shipping_method_id: fulfillmentType === "pickup" ? null : selectedShippingId,
                    order_type: fulfillmentType,
                    quoteFingerprint: checked.fingerprint,
                    isNativeApp,
                    ...(Number(quote.walletDiscount || 0) > 0 ? { walletAmount: Number(quote.walletDiscount) } : {}),
                },
                appliedPromo ? { code: appliedPromo.code, discount: quote.promoDiscount } : undefined,
                undefined, undefined,
                giftCard ? { code: giftCard.code, amount: quote.giftCardDiscount } : undefined,
                useCoins && quote.coinDiscount > 0 ? { amount: quote.coinDiscount } : undefined,
            ] as const
            const fingerprint = JSON.stringify(commonOrderArgs)
            if (checkoutAttempt.current?.fingerprint !== fingerprint) checkoutAttempt.current = { fingerprint, key: crypto.randomUUID() }
            const checkoutKey = checkoutAttempt.current.key
            const quoteCodDisabled = isCodDisabledByMrp({
                mrpTotal: typeof quote.mrpTotal === "number" ? quote.mrpTotal : cartMrpTotal,
                fulfillmentType,
                payableTotal: quote.total,
            })
            if (!quoteCodDisabled && (effectivePaymentMethod === "cod" || quote.total === 0)) {
                try {
                    const res = await placeOrder(...commonOrderArgs, undefined, checkoutKey)
                    if (res.success) {
                        router.push(`/checkout/success?orderId=${res.orderId}`)
                    } else {
                        setReviewRequired(true)
                        refreshOffers()
                        setCheckoutNotice({ type: "error", text: res.message || "Order failed" })
                    }
                } catch (err) {
                    setCheckoutNotice({ type: "error", text: err instanceof Error ? err.message : "Order submission failed" })
                } finally {
                    setLoading(false)
                }
                return
            }
            if (quoteCodDisabled && effectivePaymentMethod === "cod") {
                setPaymentMethod("razorpay")
                setCheckoutNotice({ type: "info", text: COD_MRP_LIMIT_MESSAGE })
                setLoading(false)
                return
            }

            // Razorpay flow
            try {
                const amountPaise = Math.round(adjustedTotal * 100)
                if (amountPaise < 100) {
                    setCheckoutNotice({ type: "error", text: "Minimum order amount is ₹1" })
                    setLoading(false)
                    return
                }
                const orderRes = await fetch("/api/create-order", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        checkoutKey,
                        amount: amountPaise,
                        cartItems: canonicalItems,
                        quoteFingerprint: checked.fingerprint,
                        fulfillmentType,
                        shippingPrice: isFreeShipping ? 0 : shippingPrice,
                        shippingMethodId: fulfillmentType === "pickup" ? null : selectedShippingId,
                        pincode: fulfillmentType === "pickup" ? "795005" : (selectedAddress?.pincode || null),
                        promoDiscount: discountAmount,
                        promoCode: appliedPromo?.code || null,
                        bxgyDiscount,
                        giftCardCode: giftCard?.code || null,
                        giftCardDiscount,
                        walletDiscount: Number(quote.walletDiscount || 0),
                        coinDiscount,
                        isNativeApp,
                    }),
                })
                if (!orderRes.ok) {
                    const errData = await orderRes.json()
                    if (errData.stock && paidCartKey(useCart.getState().items) === paidCartKey(canonicalItems)) {
                        useCart.getState().applyCartStock(errData.stock, errData.error)
                        setReviewRequired(true)
                        setLoading(false)
                        return
                    }
                    throw new Error(errData.error || "Failed to create payment order")
                }
                const { order_id, amount } = await orderRes.json()

                const gatewayReady = Boolean((window as any).Razorpay) || (await ensureRazorpayScript())
                if (!gatewayReady || !(window as any).Razorpay) {
                    setCheckoutNotice({ type: "error", text: "Payment gateway loading. Please try again." })
                    setLoading(false)
                    return
                }

                const isCapacitor = typeof window !== "undefined" && !!(window as any).Capacitor?.isNativePlatform?.()

                const razorpay = new (window as any).Razorpay({
                    key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
                    order_id,
                    amount,
                    currency: "INR",
                    name: "THE MAKE UP STORE WANGKHEI",
                    description: `Order ${activeOrderAddress?.full_name || "Customer"}`,
                    ...(isCapacitor ? { webview_intent: true } : {}),
                    prefill: {
                        name: activeOrderAddress?.full_name,
                        email: profile?.email,
                        contact: activeOrderAddress?.phone,
                    },
                    handler: async function (response: any) {
                        const pending = {
                            userId: profile.id, args: [...commonOrderArgs,
                            { method: 'razorpay', payment_id: response.razorpay_payment_id, order_id: response.razorpay_order_id, signature: response.razorpay_signature, status: 'paid' },
                                checkoutKey] as Parameters<typeof placeOrder>
                        }
                        setPendingPaidOrder(pending)
                        try { sessionStorage.setItem(`checkout-payment-confirmation:${profile.id}`, JSON.stringify(pending)) }
                        catch { console.warn('Could not persist payment confirmation; keep this page open to retry') }
                        await confirmPaidOrder(pending)
                    },
                    modal: {
                        ondismiss: function () {
                            setLoading(false)
                            setCheckoutNotice({ type: "info", text: "Payment cancelled. No amount was charged." })
                        },
                    },
                })
                razorpay.open()
            } catch (err: any) {
                setCheckoutNotice({ type: "error", text: err.message || "Payment initiation failed" })
                setLoading(false)
            }
        } catch (err) {
            setCheckoutNotice({ type: "error", text: err instanceof Error ? err.message : "Process interrupted" })
            setLoading(false)
        }
    }

    useEffect(() => {
        if (!mounted || Capacitor.isNativePlatform() || !appliedPromo || livePromos.length === 0) return
        const match = livePromos.find((p: any) => p.code === appliedPromo.code)
        if (match && isAppOnlyWelcomePromo(match)) {
            setAppliedPromo(null)
            setCheckoutNotice({ type: "info", text: APP_ONLY_COUPON_MESSAGE })
        }
    }, [mounted, appliedPromo, livePromos, setAppliedPromo])

    const isNativeApp = Capacitor.isNativePlatform()
    const eligiblePromos = useMemo(() => {
        if (hasAutomaticOffer) return []
        return livePromos.filter((p: any) => {
            if (isAppOnlyWelcomePromo(p) && !isNativeApp) return false
            try { return checkPromoEligibility(p, items).isEligible } catch { return false }
        })
    }, [livePromos, hasAutomaticOffer, isNativeApp, items])

    const ineligiblePromos = useMemo(() => {
        if (!showPromoPicker) return []
        return livePromos.filter((p: any) => {
            if (isAppOnlyWelcomePromo(p) && !isNativeApp) return true
            try { return !checkPromoEligibility(p, items).isEligible } catch { return true }
        })
    }, [livePromos, isNativeApp, items, showPromoPicker])

    const personalWelcomePromo = useMemo(
        () => livePromos.find(isPersonalWelcomePromo),
        [livePromos]
    )

    const promoRecommendations = useMemo(
        () => recommendBagPromos(livePromos, items, { isNativeApp, hasAutomaticOffer }),
        [livePromos, items, isNativeApp, hasAutomaticOffer]
    )

    useEffect(() => {
        if (!mounted || !personalWelcomePromo || appliedPromo || hasAutomaticOffer || pendingPaidOrder || loading) return
        if (isAppOnlyWelcomePromo(personalWelcomePromo) && !isNativeApp) return
        const seenKey = `tms:welcome-popup-seen:${profile?.id || "guest"}:${personalWelcomePromo.code}`
        try {
            if (sessionStorage.getItem(seenKey) === "1") return
            sessionStorage.setItem(seenKey, "1")
        } catch { /* ignore storage restrictions */ }
        setShowWelcomePopup(true)
    }, [mounted, personalWelcomePromo, appliedPromo, hasAutomaticOffer, pendingPaidOrder, loading, isNativeApp, profile?.id])

    const potentialCoinDiscount = coinBalance > 0
        ? Math.min(coinBalance, Math.floor(Math.max(0, total - giftCardDiscount - walletDiscount)))
        : 0

    const openPromoPicker = useCallback(() => {
        if (!loading && !hasAutomaticOffer) {
            setPromoNotice(null)
            setShowPromoPicker(true)
        } else if (hasAutomaticOffer) {
            setCheckoutNotice({ type: "info", text: "Coupons cannot be combined with these offers" })
        }
    }, [loading, hasAutomaticOffer])

    if (!mounted) return null

    return (
        <div className="min-h-screen bg-gray-50/80 pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
            {pendingPaidOrder && (
                <div className="mx-auto mb-4 max-w-5xl rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status">
                    <p>Your payment is waiting for order confirmation. Retry here without paying again.</p>
                    <Button className="mt-3 bg-pink-600 text-white hover:bg-pink-700" disabled={loading} onClick={() => confirmPaidOrder(pendingPaidOrder)}>
                        {loading ? 'Confirming…' : 'Confirm Paid Order'}
                    </Button>
                </div>
            )}

            {offerError && !hasStockProblems && !pendingPaidOrder && <div className="mx-5 my-3 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600" role="status">
                {offerError}
                {offerError && <button className="ml-3 font-bold text-pink-600" onClick={refreshOffers}>Try again</button>}
            </div>}
            {hasAutomaticOffer && <p className="mx-5 my-3 text-xs text-slate-500">Automatic offers applied. Coupons cannot be combined with these offers.</p>}
            {/* Spacer */}
            <div className="h-0" />

            {/* Fulfillment Option: Home Delivery vs Wangkhei Store Pickup */}
            <div className="bg-white border-b border-gray-100 px-5 py-3">
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-gray-100">
                    <button
                        type="button"
                        disabled={loading}
                        onClick={() => setFulfillmentType("delivery")}
                        className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${fulfillmentType === "delivery"
                            ? "bg-white text-gray-900 shadow-sm"
                            : "text-gray-500 hover:text-gray-800"
                            }`}
                    >
                        <Truck className={`w-4 h-4 ${fulfillmentType === "delivery" ? "text-[#fc2779]" : "text-gray-400"}`} />
                        <span>Home Delivery</span>
                    </button>
                    <button
                        type="button"
                        disabled={loading}
                        onClick={() => setFulfillmentType("pickup")}
                        className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${fulfillmentType === "pickup"
                            ? "bg-white text-gray-900 shadow-sm"
                            : "text-gray-500 hover:text-gray-800"
                            }`}
                    >
                        <Store className={`w-4 h-4 ${fulfillmentType === "pickup" ? "text-[#fc2779]" : "text-gray-400"}`} />
                        <span>Free Store Pickup</span>
                    </button>
                </div>
            </div>

            {/* Deliver To or Store Pickup Details */}
            {fulfillmentType === "pickup" ? (
                <div className="bg-white border-b border-gray-100 px-5 py-4 space-y-3">
                    <div className="flex items-start gap-3 rounded-xl bg-pink-50/70 border border-pink-100 p-3.5">
                        <div className="w-9 h-9 rounded-lg bg-[#fc2779] text-white flex items-center justify-center shrink-0">
                            <Store className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-bold text-gray-900">The Makeup Store — Wangkhei</p>
                                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">FREE</span>
                            </div>
                            <p className="text-xs text-gray-600 mt-0.5">Michael Plaza 1st Floor,
                                Wangkhei Angom Leikai, Imphal East, Manipur - 795005</p>
                            <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                                <p className="text-[11px] font-medium text-[#fc2779]">Ready in ~2 hours (9:00 AM – 6:00 PM)</p>
                                <a
                                    href={STORE_DIRECTIONS_URL}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label="View Wangkhei store location on Google Maps"
                                    className="inline-flex items-center gap-1.5 rounded-full border border-pink-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-900 shadow-xs hover:border-[#fc2779] hover:text-[#fc2779] hover:bg-pink-50/50 active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                                >
                                    <MapPin className="w-3.5 h-3.5 text-[#fc2779] shrink-0" />
                                    <span>View Map</span>
                                    <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                                </a>
                            </div>
                            <DispatchCutoffNotice variant="pickup" className="mt-2.5" />
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                            <label htmlFor="pickup-name" className="block text-[11px] font-semibold text-gray-600 mb-1">
                                Pickup Contact Name *
                            </label>
                            <input
                                id="pickup-name"
                                type="text"
                                value={pickupName}
                                onChange={(e) => setPickupName(e.target.value)}
                                placeholder="Full name"
                                className="w-full h-10 rounded-lg border border-gray-200 px-3 text-sm text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779] focus-visible:border-[#fc2779]"
                            />
                        </div>
                        <div>
                            <label htmlFor="pickup-phone" className="block text-[11px] font-semibold text-gray-600 mb-1">
                                Mobile Number *
                            </label>
                            <input
                                id="pickup-phone"
                                type="tel"
                                inputMode="numeric"
                                value={pickupPhone}
                                onChange={(e) => setPickupPhone(e.target.value)}
                                placeholder="10-digit mobile number"
                                className="w-full h-10 rounded-lg border border-gray-200 px-3 text-sm text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779] focus-visible:border-[#fc2779]"
                            />
                            {pickupPhone.trim().length > 0 && !isValidPickupPhone && (
                                <p className="text-[11px] text-red-600 mt-1">Enter a valid 10-digit Indian mobile number</p>
                            )}
                        </div>
                    </div>
                </div>
            ) : selectedAddress ? (
                <>
                    <button
                        onClick={() => setShowAddressPicker(true)}
                        className="w-full bg-white border-b border-gray-100 px-5 py-3.5 flex items-center gap-3 text-left"
                    >
                        <MapPin className="w-[18px] h-[18px] text-gray-900 shrink-0" />
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-gray-900">
                                Deliver to: <span className="font-semibold">{selectedAddress.full_name}</span>
                            </p>
                            <p className="text-xs text-gray-400 truncate mt-0.5">
                                {selectedAddress.street}{selectedAddress.landmark ? `, ${selectedAddress.landmark}` : ""}, {selectedAddress.city}, {selectedAddress.state} - {selectedAddress.pincode}
                            </p>
                            {deliveryTimeLabel && (
                                <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                                    {formatEstimatedDeliveryDate(deliveryTimeLabel)}
                                </p>
                            )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                            <span className="text-xs font-semibold text-gray-900">Change</span>
                            <ChevronRight className="w-4 h-4 text-gray-400" />
                        </div>
                    </button>
                    {savedAddresses.length > 1 && (
                        <div className="bg-white border-b border-gray-100 px-5 pb-3">
                            <div className="flex gap-2 overflow-x-auto no-scrollbar">
                                {savedAddresses.slice(0, 4).map((addr) => {
                                    const addrMethod = Array.isArray(addr.shipping_methods) ? addr.shipping_methods[0] : addr.shipping_methods
                                    const rawFee = addrMethod && addrMethod.price != null ? Number(addrMethod.price) : null
                                    const feeHint =
                                        currentSubtotal >= FREE_SHIPPING_THRESHOLD || rawFee === 0
                                            ? "Free"
                                            : rawFee != null
                                            ? `₹${Math.round(rawFee).toLocaleString("en-IN")}`
                                            : null
                                    return (
                                        <button
                                            key={addr.id}
                                            type="button"
                                            disabled={loading}
                                            onClick={() => handleSelectAddress(addr)}
                                            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                                                selectedAddress.id === addr.id
                                                    ? "border-[#fc2779] bg-pink-50 text-[#fc2779]"
                                                    : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                                            }`}
                                        >
                                            {addr.label || "Address"} · {addr.pincode}{feeHint ? ` · ${feeHint}` : ""}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                    )}
                </>
            ) : (
                <div className="bg-white px-5 py-8 flex flex-col items-center border-b border-gray-100">
                    <MapPin className="w-9 h-9 text-gray-300 mb-3" />
                    <p className="text-sm font-semibold text-gray-700">No saved addresses</p>
                    <p className="text-xs text-gray-400 mt-1 mb-4">Add a delivery address to continue</p>
                    <button
                        onClick={() => setIsAddModalOpen(true)}
                        className="h-10 px-6 bg-pink-600 text-white text-xs font-bold rounded-full flex items-center gap-1.5 hover:bg-pink-700 transition-colors"
                    >
                        <Plus className="w-4 h-4" /> Add New Address
                    </button>
                </div>
            )}

            <div className="px-5 py-5 space-y-6">
                {/* Items */}
                <section>
                    <div className="flex items-center gap-2 mb-3">
                        <ShoppingBag className="w-[18px] h-[18px] text-gray-700" />
                        <h2 className="text-sm font-bold text-gray-900">Items ({items.length})</h2>
                    </div>
                    <div ref={checkoutItemsRef} className="bg-white rounded-xl overflow-hidden border border-gray-100">
                        {items.map((item: any, idx: number) => {
                            const dm = discountMap[item.variantId]
                            const bxgyLine = (dm?.amount || 0) > 0
                            const lineTotal = lineSubtotal(item)
                            const payable = roundMoney(lineTotal - (dm?.amount || 0))
                            const freeQty = dm?.freeQty || 0
                            const coversFullUnits = bxgyLine && freeQty > 0 && (dm?.amount || 0) >= item.price * freeQty
                            return (
                                <div
                                    key={item.variantId}
                                    data-checkout-variant={item.variantId}
                                    className={`flex items-center gap-3 p-3 ${idx < items.length - 1 ? "border-b border-gray-50" : ""}`}
                                >
                                    <img
                                        src={item.image || "/placeholder.png"}
                                        alt={item.name}
                                        className="w-14 h-14 rounded-lg object-cover bg-gray-50"
                                    />
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-semibold text-gray-900 leading-tight line-clamp-2">{item.name}</p>
                                        {item.variantTitle && (
                                            <p className="text-xs text-gray-400 mt-0.5">{item.variantTitle}</p>
                                        )}
                                        <p className="text-xs text-gray-400 mt-0.5">Qty: {item.quantity}</p>
                                        {cartStockIssue(item) && <div className="mt-2" role="status">
                                            <p className="text-xs font-semibold text-red-600">{item.stock <= 0 ? 'Just sold out' : cartStockIssue(item)}</p>
                                            {!pendingPaidOrder && <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                                                {item.stock > 0 && item.quantity > item.stock && <button type="button" disabled={stockControlLocked} onClick={() => handleStockCorrection(item.variantId, item.stock)} className="min-h-8 text-xs font-semibold text-pink-700 underline underline-offset-2 disabled:opacity-40">Use {item.stock}</button>}
                                                <button type="button" data-stock-correction aria-label={`Remove item: ${item.name}`} disabled={stockControlLocked} onClick={() => handleStockCorrection(item.variantId)} className="min-h-8 text-xs font-semibold text-pink-700 underline underline-offset-2 disabled:opacity-40">Remove item</button>
                                            </div>}
                                        </div>}
                                        {item.priceBreakdown?.some((g: { price: number }) => g.price !== item.price) && (
                                            <p className="text-[10px] text-gray-500 mt-0.5">{linePriceLabel(item)} · Offer units use original prices</p>
                                        )}
                                        {coversFullUnits && item.quantity - freeQty > 0 && (
                                            <p className="text-[10px] font-semibold text-pink-600 mt-0.5">{item.quantity - freeQty} paid + {freeQty} free</p>
                                        )}
                                    </div>
                                    <div className="text-right shrink-0">
                                        {bxgyLine ? (
                                            <div className="flex flex-col items-end gap-0.5">
                                                <p className="text-xs text-gray-400 line-through">₹{lineTotal}</p>
                                                <p className="text-sm font-bold text-gray-900">₹{payable}</p>
                                                <span className="text-[10px] font-bold text-pink-600 bg-pink-50 px-1.5 py-0.5 rounded">
                                                    {coversFullUnits ? `${freeQty} FREE` : `SAVE ₹${Math.round(dm?.amount || 0)}`}
                                                </span>
                                            </div>
                                        ) : item.mrp > item.price ? (
                                            <>
                                                <p className="text-xs text-gray-400 line-through">₹{Math.round(item.mrp * item.quantity)}</p>
                                                <p className="text-sm font-bold text-gray-900">₹{lineTotal}</p>
                                            </>
                                        ) : (
                                            <p className="text-sm font-bold text-gray-900">₹{lineTotal}</p>
                                        )}
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </section>

                {/* Offers & Coupons */}
                <CheckoutSavingsCard
                    appliedPromo={appliedPromo}
                    discountAmount={discountAmount}
                    hasAutomaticOffer={hasAutomaticOffer}
                    isNativeApp={isNativeApp}
                    loading={loading}
                    currentSubtotal={currentSubtotal}
                    items={items}
                    eligiblePromos={eligiblePromos}
                    personalWelcomePromo={personalWelcomePromo}
                    recommendations={promoRecommendations}
                    promoNotice={promoNotice}
                    onApplyPromo={handleApplyPromo}
                    onApplyTypedCode={handleApplyTypedCode}
                    onRemovePromo={handleRemovePromo}
                    onOpenPromoPicker={openPromoPicker}
                />

                {/* Unified Store Credits, M Wallet, M Coins & Gift Cards */}
                <CheckoutCreditsCard
                    walletBalance={walletBalance}
                    useWallet={useWallet}
                    maxUsableWallet={maxUsableWallet}
                    walletDiscount={walletDiscount}
                    remainingWalletAfterOrder={remainingWalletAfterOrder}
                    walletQuickChips={walletQuickChips}
                    walletAmountInput={walletAmountInput}
                    coinBalance={coinBalance}
                    useCoins={useCoins}
                    coinDiscount={coinDiscount}
                    potentialCoinDiscount={potentialCoinDiscount}
                    giftCard={giftCard}
                    giftCardDiscount={giftCardDiscount}
                    availableGiftCards={availableGiftCards}
                    applyingGiftCard={applyingGiftCard}
                    giftCardError={giftCardError}
                    stockControlLocked={stockControlLocked}
                    adjustedTotal={adjustedTotal}
                    paymentLabel={
                        effectivePaymentMethod === "razorpay"
                            ? "Pay Online"
                            : fulfillmentType === "pickup"
                                ? "Pay at Store"
                                : "COD"
                    }
                    onToggleWallet={handleToggleWallet}
                    onWalletAmountInputChange={setWalletAmountInput}
                    onToggleCoins={handleToggleCoinRedemption}
                    onShowCoinInfo={() => setShowCoinInfo(true)}
                    onApplyGiftCardByCode={applyGiftCardByCode}
                    onRemoveGiftCard={handleRemoveGiftCard}
                />

                {/* Payment Method */}
                <section>
                    <div className="flex items-center gap-2 mb-3">
                        <svg className="w-[18px] h-[18px] text-gray-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                        </svg>
                        <h2 className="text-sm font-bold text-gray-900">Payment Method</h2>
                    </div>
                    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                        {/* Pay Online — first / default */}
                        <button
                            disabled={loading}
                            onClick={() => {
                                hapticLight()
                                setPaymentMethod("razorpay")
                            }}
                            className={`w-full flex items-center gap-4 px-4 py-4 transition-colors ${effectivePaymentMethod === "razorpay" ? "bg-pink-50/50" : ""
                                } ${effectivePaymentMethod === "cod" ? "border-b border-gray-100" : ""}`}
                        >
                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${effectivePaymentMethod === "razorpay" ? "border-pink-500" : "border-gray-300"
                                }`}>
                                {effectivePaymentMethod === "razorpay" && (
                                    <div className="w-2.5 h-2.5 rounded-full bg-pink-500" />
                                )}
                            </div>
                            <div className="flex items-center gap-2 flex-1">
                                <svg className="w-5 h-5 text-gray-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.078.879 4.249 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>
                                <div className="text-left">
                                    <p className="text-sm font-semibold text-gray-900">Pay Online</p>
                                    <p className="text-[11px] text-gray-400">Credit / Debit card, UPI, Net Banking, Wallet</p>
                                </div>
                            </div>
                            {effectivePaymentMethod === "razorpay" && (
                                <div className="flex items-center gap-1">
                                    <img src="https://img.icons8.com/color/24/visa.png" alt="Visa" className="w-5 h-5" />
                                    <img src="https://img.icons8.com/color/24/mastercard.png" alt="Mastercard" className="w-5 h-5" />
                                    <img src="https://img.icons8.com/color/24/rupay.png" alt="RuPay" className="w-5 h-5" />
                                </div>
                            )}
                        </button>

                        {/* COD — second */}
                        <button
                            disabled={loading || codDisabled}
                            onClick={() => {
                                if (!codDisabled) {
                                    hapticLight()
                                    setPaymentMethod("cod")
                                }
                            }}
                            aria-disabled={codDisabled || undefined}
                            className={`w-full flex items-center gap-4 px-4 py-4 border-t border-gray-100 transition-colors ${
                                codDisabled
                                    ? "bg-gray-50/80 opacity-60 cursor-not-allowed"
                                    : effectivePaymentMethod === "cod"
                                    ? "bg-pink-50/50"
                                    : ""
                            }`}
                        >
                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${effectivePaymentMethod === "cod" && !codDisabled ? "border-pink-500" : "border-gray-300"
                                }`}>
                                {effectivePaymentMethod === "cod" && !codDisabled && (
                                    <div className="w-2.5 h-2.5 rounded-full bg-pink-500" />
                                )}
                            </div>
                            <div className="flex items-center gap-2 flex-1">
                                <svg className="w-5 h-5 text-gray-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125V9M2.25 6h18m10.5 0V9" />
                                </svg>
                                <div className="text-left">
                                    <p className="text-sm font-semibold text-gray-900">
                                        {fulfillmentType === "pickup" ? "Pay at Store" : "Cash on Delivery"}
                                    </p>
                                    {codDisabled ? (
                                        <p className="text-[11px] font-medium text-amber-700">
                                            Unavailable above ₹{COD_MAX_MRP_LIMIT.toLocaleString("en-IN")} MRP (Bag MRP: ₹{cartMrpTotal.toLocaleString("en-IN")}) · Pay online or use Store Pickup
                                        </p>
                                    ) : (
                                        <p className="text-[11px] text-gray-400">
                                            {fulfillmentType === "pickup"
                                                ? "Pay by cash or UPI at Michael Plaza when collecting"
                                                : "Pay when your order is delivered"}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </button>
                    </div>
                </section>

                {/* Price Breakup Accordion */}
                {!hasPaidItems && !pendingPaidOrder && <section className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600" role="status">
                    <p>Your bag is empty. Add a product to continue.</p>
                    <button ref={continueShoppingRef} type="button" onClick={() => router.push('/shop')} className="mt-2 min-h-9 text-sm font-semibold text-pink-700">Continue shopping</button>
                </section>}
                {reviewRequired && !hasStockProblems && hasPaidItems && !pendingPaidOrder && <section className="rounded-xl border border-pink-100 bg-white p-4" aria-label="Review updated checkout">
                    <p className="text-sm font-semibold text-gray-900">Your basket has been updated</p>
                    <p className="mt-1 text-xs text-gray-500">Review your offers and {fulfillmentType === "pickup" ? "pickup details" : "delivery charges"} before continuing.</p>
                    <button ref={reviewTotalRef} type="button" onClick={handleReviewTotal} disabled={loading || checkingOffers || !!offerError || !hasFulfillmentReady} className="mt-3 min-h-10 rounded-lg bg-pink-600 px-4 text-xs font-semibold text-white disabled:opacity-40">
                        {loading ? 'Checking total…' : `Confirm updated total · ${currency(adjustedTotal)}`}
                    </button>
                </section>}
                <section>
                    <div className="bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.06)] border border-gray-100 overflow-hidden">
                        <button
                            onClick={() => setShowBreakup(!showBreakup)}
                            className="w-full flex items-center gap-3 px-5 py-4 hover:bg-gray-50/50 transition-colors"
                        >
                            <div className="w-9 h-9 rounded-xl bg-pink-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                                <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                                </svg>
                            </div>
                            <div className="flex-1 text-left">
                                <p className="text-sm font-bold text-gray-900">Price Breakup</p>
                                <p className="text-[11px] text-gray-400">{showBreakup ? "Tap to hide details" : "Tap to view details"}</p>
                            </div>
                            <div className="text-right">
                                <p className="text-base font-extrabold text-gray-900">₹{adjustedTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
                            </div>
                            <svg
                                className={`w-5 h-5 text-gray-400 transition-transform duration-300 ${showBreakup ? "rotate-180" : ""}`}
                                fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
                            >
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                            </svg>
                        </button>

                        <div className={`transition-all duration-300 ease-in-out ${showBreakup ? "max-h-[600px] opacity-100" : "max-h-0 opacity-0"}`}>
                            <div className="border-t border-gray-100">
                                <div className="px-5 py-2 flex justify-between">
                                    <span className="text-sm text-gray-500">MRP Subtotal</span>
                                    <span className="text-sm font-medium text-gray-700">₹{roundMoney(items.filter((i: any) => !i.is_gift && !i.is_bxgy_free).reduce((a: number, i: any) => a + i.mrp * i.quantity, 0))}</span>
                                </div>
                                <div className="h-px bg-gray-50 mx-5" />
                                <div className="px-5 py-2 flex justify-between">
                                    <span className="text-sm text-red-500 font-medium">
                                        Total Discount
                                        {(() => {
                                            const paidItems = items.filter((i: any) => !i.is_gift && !i.is_bxgy_free)
                                            const d = paidItems.reduce((a: number, i: any) => a + Math.max(0, i.mrp * i.quantity - lineSubtotal(i)), 0) + bxgyDiscount
                                            const m = paidItems.reduce((a: number, i: any) => a + i.mrp * i.quantity, 0)
                                            const pct = m > 0 ? Math.round((d / m) * 100) : 0
                                            return pct > 0 ? ` (${pct}% off)` : ""
                                        })()}
                                    </span>
                                    <span className="text-sm font-semibold text-red-500">
                                        −₹{roundMoney(items.filter((i: any) => !i.is_gift && !i.is_bxgy_free).reduce((a: number, i: any) => a + Math.max(0, i.mrp * i.quantity - lineSubtotal(i)), 0) + bxgyDiscount)}
                                    </span>
                                </div>
                                {bxgyDiscount > 0 && (
                                    <p className="px-5 pb-2 -mt-0.5 text-[10px] font-semibold text-pink-600">
                                        incl. {[...new Set((bxgyDiscounts || []).map((d: { rule_name: string }) => d.rule_name).filter(Boolean))].join(", ") || "Buy X Get Y"} −₹{roundMoney(bxgyDiscount)}
                                    </p>
                                )}
                                <div className="h-px bg-gray-50 mx-5" />
                                <div className="px-5 py-3.5 flex justify-between">
                                    <span className="text-sm text-gray-500">Subtotal after discount</span>
                                    <span className="text-sm font-semibold text-gray-900">₹{roundMoney(Math.max(0, currentSubtotal - bxgyDiscount))}</span>
                                </div>
                                <div className="h-px bg-gray-50 mx-5" />
                                <div className="px-5 py-2 flex justify-between">
                                    <div>
                                        <span className="text-sm text-gray-500">
                                            {fulfillmentType === "pickup"
                                                ? "Store Pickup (Michael Plaza)"
                                                : `Shipping${shippingLabel !== "Standard" && shippingLabel !== "FREE" ? ` (${shippingLabel})` : ""}`}
                                        </span>
                                        {fulfillmentType === "delivery" && shippingPrice > 0 && currentSubtotal < FREE_SHIPPING_THRESHOLD && (
                                            <p className="text-[10px] font-semibold text-pink-500 mt-0.5">
                                                Free shipping above ₹{FREE_SHIPPING_THRESHOLD.toLocaleString("en-IN")}
                                            </p>
                                        )}
                                    </div>
                                    <span className={`text-sm font-semibold ${isFreeShipping ? "text-pink-500" : "text-gray-900"}`}>
                                        {isFreeShipping ? "FREE" : `₹${shippingPrice}`}
                                    </span>
                                </div>
                                {discountAmount > 0 && (
                                    <>
                                        <div className="h-px bg-gray-50 mx-5" />
                                        <div className="px-5 py-3.5 flex justify-between bg-pink-50/50">
                                            <span className="text-sm font-medium text-pink-600">Promo Discount</span>
                                            <span className="text-sm font-bold text-pink-600">−₹{discountAmount}</span>
                                        </div>
                                    </>
                                )}
                                {giftItems.length > 0 && (
                                    <>
                                        <div className="h-px bg-gray-50 mx-5" />
                                        <div className="px-5 py-2 flex justify-between bg-purple-50/50">
                                            <span className="text-sm font-medium text-purple-600">Free Gift{giftItems.length > 1 ? 's' : ''}</span>
                                            <span className="text-sm font-bold text-purple-600">₹0</span>
                                        </div>
                                    </>
                                )}
                                {giftCardDiscount > 0 && (
                                    <>
                                        <div className="h-px bg-gray-50 mx-5" />
                                        <div className="px-5 py-2 flex justify-between bg-blue-50/50">
                                            <span className="text-sm font-medium text-blue-600">Gift Card</span>
                                            <span className="text-sm font-bold text-blue-600">−₹{Math.round(giftCardDiscount)}</span>
                                        </div>
                                    </>
                                )}
                                {walletDiscount > 0 && (
                                    <>
                                        <div className="h-px bg-gray-50 mx-5" />
                                        <div className="px-5 py-2 flex justify-between bg-pink-50/50">
                                            <span className="text-sm font-medium text-[#fc2779]">M Wallet</span>
                                            <span className="text-sm font-bold text-[#fc2779]">−₹{walletDiscount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
                                        </div>
                                    </>
                                )}
                                {coinDiscount > 0 && (
                                    <>
                                        <div className="h-px bg-gray-50 mx-5" />
                                        <div className="px-5 py-2 flex justify-between bg-pink-50/50">
                                            <span className="text-sm font-medium text-pink-600">M Coins</span>
                                            <span className="text-sm font-bold text-pink-600">−₹{Math.round(coinDiscount)}</span>
                                        </div>
                                    </>
                                )}
                                <div className="h-px bg-gray-200 mx-5" />
                                <div className="px-5 py-4 flex justify-between">
                                    <span className="text-sm font-bold text-gray-900">Total</span>
                                    <span className="text-lg font-extrabold text-gray-900">₹{adjustedTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            </div>

            {checkoutNotice && (
                <div
                    role="status"
                    data-checkout-notice
                    className={`fixed bottom-[4.75rem] left-3 right-3 sm:left-auto sm:right-5 sm:max-w-md z-50 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg flex items-center justify-between gap-3 ${
                        checkoutNotice.type === "error"
                            ? "bg-rose-50 text-rose-800 border-rose-200"
                            : checkoutNotice.type === "success"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-amber-50 text-amber-900 border-amber-200"
                    }`}
                >
                    <span>{checkoutNotice.text}</span>
                    <button
                        type="button"
                        aria-label="Dismiss message"
                        onClick={() => setCheckoutNotice(null)}
                        className="shrink-0 p-0.5 rounded hover:bg-black/5"
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                </div>
            )}

            {/* Bottom Action Bar */}
            <div className={`fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-gray-100 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center gap-3 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] z-50 transition-all duration-150 ${keyboardOpen ? "translate-y-full opacity-0 pointer-events-none md:translate-y-0 md:opacity-100 md:pointer-events-auto" : ""}`}>
                <div>
                    <p className="text-[10px] font-black tracking-wider text-gray-400 uppercase">Total</p>
                    <p className="text-xl font-extrabold text-gray-900">₹{adjustedTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
                    <p className="text-[10px] text-gray-500">
                        {fulfillmentType === "pickup" ? "Store Pickup" : "Delivery"} · {effectivePaymentMethod === "razorpay" && adjustedTotal > 0 ? "Online Pay" : adjustedTotal === 0 ? "Paid in Full" : fulfillmentType === "pickup" ? "Pay at Store" : "COD"}
                    </p>
                </div>
                <div className="flex-1">
                    {!pendingPaidOrder && hasPaidItems && !hasStockProblems && fulfillmentType === "delivery" && !selectedAddress ? (
                        <button
                            type="button"
                            onClick={() => setShowAddressPicker(true)}
                            className="w-full h-[46px] bg-pink-600 text-white text-xs font-black tracking-wider rounded-full flex items-center justify-center gap-1.5 hover:bg-pink-700 transition-colors"
                        >
                            <Plus className="w-4 h-4" />
                            <span>Add Address</span>
                        </button>
                    ) : (
                        <button
                            onClick={handlePlaceOrder}
                            disabled={loading || (!pendingPaidOrder && (!hasFulfillmentReady || checkoutBlocked))}
                            className="w-full h-[46px] bg-pink-600 text-white text-xs font-black tracking-wider rounded-full flex items-center justify-center gap-2 disabled:opacity-40 hover:bg-pink-700 transition-colors"
                        >
                            {loading ? (
                                <Loader2 className="w-5 h-5 animate-spin" />
                            ) : pendingPaidOrder ? (
                                <span>Confirm Paid Order</span>
                            ) : !hasPaidItems ? (
                                <span>Add items to continue</span>
                            ) : hasStockProblems ? (
                                <span>Update items to continue</span>
                            ) : checkingOffers || offerError ? (
                                <span>Checking availability</span>
                            ) : reviewRequired ? (
                                <span>Review updated total</span>
                            ) : adjustedTotal === 0 ? (
                                <span>Place Order • Paid in Full</span>
                            ) : effectivePaymentMethod === "razorpay" && adjustedTotal > 0 ? (
                                <span>Pay ₹{adjustedTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                            ) : fulfillmentType === "pickup" ? (
                                <span>Place Order • Pay at Store</span>
                            ) : (
                                <span>Place Order • COD</span>
                            )}
                        </button>
                    )}
                </div>
            </div>

            {/* Address Picker Modal */}
            <Dialog
                open={showAddressPicker}
                onOpenChange={(open) => {
                    setShowAddressPicker(open)
                    if (!open) {
                        setConfirmDeleteAddrId(null)
                        setAddressPickerNotice(null)
                    }
                }}
            >
                <DialogContent
                    showCloseButton={false}
                    className="top-auto bottom-0 left-[50%] translate-x-[-50%] translate-y-0 sm:top-[50%] sm:bottom-auto sm:translate-y-[-50%] w-full max-w-full sm:max-w-lg rounded-t-3xl rounded-b-none sm:rounded-3xl border border-slate-100 bg-white p-0 shadow-2xl max-h-[80dvh] flex flex-col overflow-hidden gap-0"
                >
                    <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0">
                        <DialogHeader className="text-left gap-0.5">
                            <DialogTitle className="text-base font-bold text-gray-900">Select Delivery Address</DialogTitle>
                            <DialogDescription className="text-xs text-slate-500">Choose a saved address, delete old ones, or add a new one</DialogDescription>
                        </DialogHeader>
                        <button
                            type="button"
                            onClick={() => setShowAddressPicker(false)}
                            aria-label="Close address picker"
                            className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-gray-500 hover:bg-slate-200 hover:text-gray-700 transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                    <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-3">
                        {addressPickerNotice && (
                            <p
                                role="status"
                                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                                    addressPickerNotice.type === "error"
                                        ? "bg-rose-50 text-rose-700 border-rose-200"
                                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}
                            >
                                {addressPickerNotice.text}
                            </p>
                        )}
                        {savedAddresses.length === 0 ? (
                            <div className="py-6 text-center">
                                <div className="w-12 h-12 rounded-2xl bg-pink-50 flex items-center justify-center mx-auto mb-3">
                                    <MapPin className="w-6 h-6 text-[#fc2779]" />
                                </div>
                                <p className="text-sm font-semibold text-slate-900">No saved addresses yet</p>
                                <p className="text-xs text-slate-500 mt-1">Add a new delivery address to continue to payment.</p>
                            </div>
                        ) : (
                            savedAddresses.map((addr: any) => {
                                const isConfirmingDelete = confirmDeleteAddrId === addr.id
                                const isDeletingThis = deletingAddrId === addr.id
                                return (
                                    <div
                                        key={addr.id}
                                        data-checkout-address-card={addr.id}
                                        className={`w-full rounded-xl border-2 transition-colors ${selectedAddress?.id === addr.id
                                            ? "border-[#fc2779] bg-pink-50/40"
                                            : "border-gray-200 hover:border-gray-300"
                                            }`}
                                    >
                                        <div className="flex items-start gap-2 p-4">
                                            <button
                                                type="button"
                                                onClick={() => handleSelectAddress(addr)}
                                                className="flex-1 min-w-0 text-left"
                                            >
                                                <div className="flex items-start gap-3">
                                                    <div className={`w-5 h-5 rounded-full border-2 mt-0.5 flex items-center justify-center shrink-0 ${selectedAddress?.id === addr.id ? "border-pink-600" : "border-gray-300"
                                                        }`}>
                                                        {selectedAddress?.id === addr.id && (
                                                            <div className="w-2.5 h-2.5 rounded-full bg-pink-600" />
                                                        )}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-2 mb-1">
                                                            <span className="text-xs font-bold text-gray-900 uppercase">{addr.label}</span>
                                                            <span className="text-sm font-semibold text-gray-900">{addr.full_name}</span>
                                                            {addr.is_default && (
                                                                <span className="text-[10px] font-bold text-[#fc2779] bg-pink-100/70 px-1.5 py-0.5 rounded">
                                                                    DEFAULT
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="text-xs text-gray-600 leading-relaxed">
                                                            {addr.street}{addr.landmark ? `, ${addr.landmark}` : ""}{addr.area_name ? `, ${addr.area_name}` : ""}, {addr.city}, {addr.state} - {addr.pincode}
                                                        </p>
                                                        <p className="text-xs text-gray-500 mt-1">{addr.phone}</p>
                                                    </div>
                                                </div>
                                            </button>
                                            <button
                                                type="button"
                                                disabled={Boolean(deletingAddrId)}
                                                aria-label={`Delete saved address ${addr.full_name || addr.label}`}
                                                onClick={() => {
                                                    setAddressPickerNotice(null)
                                                    setConfirmDeleteAddrId((prev) => (prev === addr.id ? null : addr.id))
                                                }}
                                                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fc2779]"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>

                                        {isConfirmingDelete && (
                                            <div className="px-4 pb-3 pt-2 border-t border-rose-100 bg-rose-50/50 flex items-center justify-between gap-2 rounded-b-xl">
                                                <span className="text-xs font-medium text-rose-800">Delete this saved address?</span>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <button
                                                        type="button"
                                                        disabled={isDeletingThis}
                                                        onClick={() => setConfirmDeleteAddrId(null)}
                                                        className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                                    >
                                                        Cancel
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={isDeletingThis}
                                                        onClick={() => { void handleDeleteSavedAddress(addr.id) }}
                                                        className="h-8 px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-60 inline-flex items-center gap-1"
                                                    >
                                                        {isDeletingThis && <Loader2 className="w-3 h-3 animate-spin" />}
                                                        {isDeletingThis ? "Deleting..." : "Delete"}
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )
                            })
                        )}
                    </div>
                    <div className="px-5 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shrink-0 border-t border-gray-100 bg-white">
                        <button
                            type="button"
                            onClick={() => { setShowAddressPicker(false); setIsAddModalOpen(true) }}
                            className="w-full h-12 bg-pink-600 text-white text-xs font-bold rounded-full flex items-center justify-center gap-2 hover:bg-pink-700 transition-colors"
                        >
                            <Plus className="w-4 h-4" /> Add New Address
                        </button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Promo Picker Modal */}
            <Dialog open={showPromoPicker} onOpenChange={setShowPromoPicker}>
                <DialogContent
                    showCloseButton={false}
                    className="top-auto bottom-0 left-[50%] translate-x-[-50%] translate-y-0 sm:top-[50%] sm:bottom-auto sm:translate-y-[-50%] w-full max-w-full sm:max-w-lg rounded-t-3xl rounded-b-none sm:rounded-3xl border-0 bg-white p-0 shadow-2xl max-h-[80dvh] flex flex-col overflow-hidden gap-0"
                >
                    <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-[#fc2779] via-[#e0226b] to-[#b3175a] px-5 pt-5 pb-5 text-white">
                        <div className="pointer-events-none absolute -right-6 -top-10 h-24 w-24 rounded-full bg-white/10" />
                        <div className="relative flex items-start justify-between gap-3">
                            <DialogHeader className="text-left gap-1">
                                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.18em]">
                                    <Ticket className="h-3 w-3" /> Coupons
                                </span>
                                <DialogTitle className="text-xl font-black tracking-tight text-white">Available Offers</DialogTitle>
                                <DialogDescription className="text-xs font-medium text-white/80">
                                    {eligiblePromos.length > 0
                                        ? `${eligiblePromos.length} coupon${eligiblePromos.length !== 1 ? "s" : ""} ready to use on this order`
                                        : "No coupon is ready for this bag yet"}
                                </DialogDescription>
                            </DialogHeader>
                            <button
                                type="button"
                                onClick={() => setShowPromoPicker(false)}
                                aria-label="Close offers dialog"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 transition-colors hover:bg-white/30"
                            >
                                <X className="w-5 h-5 text-white" />
                            </button>
                        </div>
                    </div>
                    <div className="flex-1 overflow-y-auto overscroll-contain bg-slate-50/70 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-5">
                        {promoNotice && (
                            <p
                                role="status"
                                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                                    promoNotice.type === "error"
                                        ? "bg-rose-50 text-rose-700 border-rose-200"
                                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}
                            >
                                {promoNotice.text}
                            </p>
                        )}
                        {eligiblePromos.length > 0 && (
                            <section className="space-y-3">
                                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">Available for you</p>
                                {eligiblePromos.map((promo: any) => {
                                    const applied = appliedPromo?.code === promo.code
                                    const value = promo.discount_type === "percentage"
                                        ? `${promo.discount_value}%`
                                        : `₹${promo.discount_value}`
                                    const minOrder = Number(promo.min_order_amount || 0)
                                    return (
                                        <div
                                            key={promo.id}
                                            className={`flex items-start gap-3 rounded-2xl border bg-white p-3.5 shadow-sm transition-colors ${
                                                applied ? "border-emerald-300 ring-1 ring-emerald-200" : "border-slate-200"
                                            }`}
                                        >
                                            <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-pink-50 px-1 py-2 text-[#fc2779]">
                                                <span className="text-sm font-black leading-none">{value}</span>
                                                <span className="mt-1 text-[9px] font-black uppercase tracking-wider">OFF</span>
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2">
                                                    <span className="truncate font-mono text-xs font-black uppercase tracking-wider text-slate-900">{promo.code}</span>
                                                    {applied && (
                                                        <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-700">Applied</span>
                                                    )}
                                                </div>
                                                <p className="mt-0.5 whitespace-pre-line break-words text-[11px] text-slate-500">
                                                    {promo.description || (minOrder > 0 ? `On orders above ₹${minOrder.toLocaleString("en-IN")}` : "No minimum order")}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleApplyPromo(promo)}
                                                disabled={loading || applied}
                                                className={`flex h-8 shrink-0 items-center gap-1 self-center rounded-full px-3.5 text-xs font-bold transition-colors ${
                                                    applied
                                                        ? "bg-emerald-100 text-emerald-700"
                                                        : "bg-[#fc2779] text-white hover:bg-[#e0226b] disabled:opacity-40"
                                                }`}
                                            >
                                                {applied ? <><Check className="h-3.5 w-3.5" /> Applied</> : "Apply"}
                                            </button>
                                        </div>
                                    )
                                })}
                            </section>
                        )}
                        {ineligiblePromos.length > 0 && (
                            <section className="space-y-3">
                                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Other offers</p>
                                {ineligiblePromos.map((promo: any) => {
                                    const { reasons } = (() => {
                                        if (isAppOnlyWelcomePromo(promo) && !isNativeApp) {
                                            return { reasons: [APP_ONLY_COUPON_MESSAGE] }
                                        }
                                        try { return checkPromoEligibility(promo, items) } catch { return { reasons: ["Error checking eligibility"] } }
                                    })()
                                    const value = promo.discount_type === "percentage"
                                        ? `${promo.discount_value}% OFF`
                                        : `₹${promo.discount_value} OFF`
                                    return (
                                        <div
                                            key={promo.id}
                                            className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white/70 p-3.5"
                                        >
                                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                                                <Lock className="h-4 w-4" />
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2">
                                                    <span className="truncate font-mono text-xs font-bold uppercase tracking-wider text-slate-500">{promo.code}</span>
                                                    <span className="shrink-0 text-[10px] font-black text-slate-400">{value}</span>
                                                </div>
                                                {promo.description && (
                                                    <p className="mt-0.5 whitespace-pre-line break-words text-[11px] text-slate-500">{promo.description}</p>
                                                )}
                                                {(hasAutomaticOffer || reasons[0]) && (
                                                    <p className="mt-0.5 whitespace-pre-line break-words text-[11px] font-medium text-slate-500">
                                                        {hasAutomaticOffer ? "Not combinable with the current offer" : reasons[0]}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    )
                                })}
                            </section>
                        )}
                        {livePromos.length === 0 && (
                            <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-200 bg-white py-14">
                                <Ticket className="mb-3 h-10 w-10 text-slate-200" />
                                <p className="text-sm font-bold text-slate-500">No offers available right now</p>
                                <p className="mt-1 text-xs text-slate-400">Check back later for new coupons</p>
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            {/* Add Address Modal */}
            <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
                <DialogContent
                    showCloseButton={false}
                    className="top-auto bottom-0 left-[50%] translate-x-[-50%] translate-y-0 sm:top-[50%] sm:bottom-auto sm:translate-y-[-50%] w-full max-w-full sm:max-w-lg rounded-t-3xl rounded-b-none sm:rounded-3xl border border-slate-100 bg-white p-0 shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden gap-0"
                >
                    <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0">
                        <DialogHeader className="text-left gap-0.5">
                            <DialogTitle className="text-sm font-black uppercase tracking-wider text-gray-900">New Address</DialogTitle>
                            <DialogDescription className="text-xs text-slate-500">Add a delivery address for your order</DialogDescription>
                        </DialogHeader>
                        <button
                            type="button"
                            onClick={() => setIsAddModalOpen(false)}
                            aria-label="Close new address dialog"
                            className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-gray-500 hover:bg-slate-200 hover:text-gray-700 transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                    <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain">
                        <AddressForm
                            userId={profile.id}
                            defaultValues={{
                                full_name: profile?.full_name || savedAddresses[0]?.full_name,
                                phone: profile?.phone || savedAddresses[0]?.phone,
                                is_default: savedAddresses.length === 0,
                            }}
                            onSuccess={handleAddressAdded}
                        />
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={showCoinInfo} onOpenChange={setShowCoinInfo}>
                <DialogContent
                    showCloseButton={false}
                    className="top-auto bottom-[calc(0.75rem+env(safe-area-inset-bottom))] translate-y-0 sm:top-[50%] sm:bottom-auto sm:translate-y-[-50%] w-[calc(100%-1.5rem)] max-w-sm rounded-3xl border border-pink-100/80 bg-white p-6 shadow-2xl gap-0"
                >
                    <button
                        type="button"
                        onClick={() => setShowCoinInfo(false)}
                        aria-label="Close M Coins info"
                        className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-gray-500 hover:bg-slate-200 hover:text-gray-700 transition-colors"
                    >
                        <X className="w-4 h-4" />
                    </button>
                    <div className="w-12 h-12 rounded-2xl bg-pink-50 flex items-center justify-center mb-4">
                        <Coins className="w-6 h-6 text-[#fc2779]" />
                    </div>
                    <DialogHeader className="text-left gap-1 mb-4">
                        <DialogTitle className="text-lg font-black text-gray-900">What are M Coins?</DialogTitle>
                        <DialogDescription className="text-sm text-gray-500 leading-relaxed">
                            M Coins are reward points you earn with every purchase. For every ₹100 spent, you get <span className="font-bold text-gray-700">1 M Coin</span>.
                            Use them at checkout — <span className="font-bold text-pink-600">1 coin = ₹1 off</span>.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 mb-5">
                        <div className="flex items-center gap-2 mb-1">
                            <Coins className="w-3.5 h-3.5 text-slate-600" />
                            <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">Your Balance</span>
                        </div>
                        <p className="text-2xl font-black text-slate-900">{coinBalance} M Coins <span className="text-sm font-semibold text-slate-500">= ₹{coinBalance}</span></p>
                    </div>
                    <button
                        type="button"
                        onClick={() => { setShowCoinInfo(false); router.push("/rewards") }}
                        className="w-full h-11 rounded-xl bg-pink-600 text-white text-sm font-bold hover:bg-pink-700 transition-colors"
                    >
                        View Full Rewards
                    </button>
                </DialogContent>
            </Dialog>

            {/* First-Signup Welcome Coupon Pop-up */}
            {personalWelcomePromo && (
                <Dialog open={showWelcomePopup} onOpenChange={setShowWelcomePopup}>
                    <DialogContent
                        showCloseButton={false}
                        className="top-auto bottom-[calc(0.75rem+env(safe-area-inset-bottom))] translate-y-0 sm:top-[50%] sm:bottom-auto sm:translate-y-[-50%] w-[calc(100%-1.5rem)] max-w-sm rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl gap-0"
                    >
                        <button
                            type="button"
                            onClick={() => setShowWelcomePopup(false)}
                            aria-label="Close welcome coupon dialog"
                            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-stone-100 flex items-center justify-center text-gray-500 hover:bg-stone-200 hover:text-gray-700 transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                        <DialogHeader className="text-left gap-1.5 mb-4 pr-8">
                            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#fc2779]">
                                Welcome Gift Unlocked
                            </span>
                            <DialogTitle className="text-xl font-black tracking-tight text-slate-950">
                                Save ₹{Number(personalWelcomePromo.discount_value || 200)} on your first order
                            </DialogTitle>
                            <DialogDescription className="text-xs text-slate-500 leading-relaxed">
                                {checkPromoEligibility(personalWelcomePromo, items).isEligible
                                    ? `Apply your personal welcome coupon below for ₹${Number(personalWelcomePromo.discount_value || 200)} off this order.`
                                    : `Add ₹${Math.max(0, Math.round(Number(personalWelcomePromo.min_order_amount || 999) - currentSubtotal)).toLocaleString("en-IN")} more (min ₹${Number(personalWelcomePromo.min_order_amount || 999).toLocaleString("en-IN")}) to unlock ₹${Number(personalWelcomePromo.discount_value || 200)} off.`}
                            </DialogDescription>
                        </DialogHeader>

                        <div className="rounded-xl border border-stone-200 bg-[#FAF7F2] px-4 py-3 mb-5 flex items-center justify-between gap-3">
                            <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Personal Code</p>
                                <p className="font-mono text-base font-black tracking-wider text-slate-950">{personalWelcomePromo.code}</p>
                            </div>
                            <span className="rounded-lg bg-slate-950 px-2.5 py-1 text-xs font-bold text-white tabular-nums">
                                ₹{Number(personalWelcomePromo.discount_value || 200)} OFF
                            </span>
                        </div>

                        {checkPromoEligibility(personalWelcomePromo, items).isEligible ? (
                            <div className="space-y-2">
                                <button
                                    type="button"
                                    disabled={welcomePopupBusy || loading}
                                    onClick={() => {
                                        setWelcomePopupBusy(true)
                                        void Promise.resolve(handleApplyPromo(personalWelcomePromo))
                                            .finally(() => {
                                                setWelcomePopupBusy(false)
                                                setShowWelcomePopup(false)
                                            })
                                    }}
                                    className="w-full h-11 rounded-xl bg-[#fc2779] text-white text-sm font-bold hover:bg-[#e0226b] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                                >
                                    {welcomePopupBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : `Apply ₹${Number(personalWelcomePromo.discount_value || 200)} Off Now`}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowWelcomePopup(false)}
                                    className="w-full h-9 text-xs font-semibold text-gray-500 hover:text-gray-700"
                                >
                                    Maybe later
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowWelcomePopup(false)
                                        router.push("/shop")
                                    }}
                                    className="w-full h-11 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 transition-colors"
                                >
                                    Add Items to Unlock
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowWelcomePopup(false)}
                                    className="w-full h-9 text-xs font-semibold text-gray-500 hover:text-gray-700"
                                >
                                    Continue checkout
                                </button>
                            </div>
                        )}
                    </DialogContent>
                </Dialog>
            )}
        </div>
    )
}
