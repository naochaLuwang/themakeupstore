"use client"

import { useMemo, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { Capacitor } from "@capacitor/core"
import { Share } from "@capacitor/share"
import {
  Check,
  RefreshCw,
  Share2,
  ShoppingBag,
  Sparkles,
  Store,
  Truck,
} from "lucide-react"
import { toast } from "sonner"
import { useCart } from "@/components/store/use-cart"
import { DispatchCutoffNotice } from "@/components/store/dispatch-cutoff-notice"
import type { FlashSaleRow } from "@/lib/flash-sale-helper"
import type { LoyaltyTier } from "@/lib/loyalty-tiers"
import type { CatalogCategory, CatalogProduct } from "@/lib/storefront-catalog"
import {
  BEAUTY_CONCERNS,
  ROUTINE_BUDGETS,
  SKIN_TYPES,
  buildRoutinePlan,
  type RoutineBudgetKey,
  type RoutineStepKey,
  type RoutineStepOption,
} from "@/lib/routine-builder"
import type { BeautyConcernOption, SkinTypeOption } from "@/lib/beauty-profile"
import { FREE_SHIPPING_THRESHOLD } from "@/lib/cart-constants"
import { encodeSharedBagParam } from "@/lib/shared-bag"

interface RoutineBuilderClientProps {
  products: CatalogProduct[]
  categories: CatalogCategory[]
  flashSales: FlashSaleRow[]
  userTier?: LoyaltyTier | null
  initialSkinType?: SkinTypeOption | null
  initialConcern?: BeautyConcernOption | null
  savedProfileActive?: boolean
}

export function RoutineBuilderClient({
  products,
  categories,
  flashSales,
  userTier = null,
  initialSkinType = null,
  initialConcern = null,
  savedProfileActive = false,
}: RoutineBuilderClientProps) {
  const [skinType, setSkinType] = useState<SkinTypeOption>(initialSkinType || SKIN_TYPES[2])
  const [concern, setConcern] = useState<BeautyConcernOption>(initialConcern || BEAUTY_CONCERNS[1])
  const [budget, setBudget] = useState<RoutineBudgetKey>("under-2500")
  const [swapIndex, setSwapIndex] = useState<Record<RoutineStepKey, number>>({
    cleanse: 0,
    treat: 0,
    protect: 0,
  })
  const [copiedLink, setCopiedLink] = useState(false)

  const plan = useMemo(
    () =>
      buildRoutinePlan(
        products,
        categories,
        flashSales,
        { skinType, concern, budget },
        { userTier }
      ),
    [products, categories, flashSales, skinType, concern, budget, userTier]
  )

  const selectedItems = useMemo(() => {
    return plan
      .map((step) => {
        if (step.options.length === 0) return null
        const idx = (swapIndex[step.step] || 0) % step.options.length
        return { step, picked: step.options[idx] }
      })
      .filter(
        (entry): entry is { step: (typeof plan)[number]; picked: RoutineStepOption } =>
          entry !== null
      )
  }, [plan, swapIndex])

  const bundleSaleTotal = selectedItems.reduce((sum, s) => sum + s.picked.salePrice, 0)
  const bundleMrpTotal = selectedItems.reduce((sum, s) => sum + s.picked.mrp, 0)
  const bundleSavings = Math.max(0, bundleMrpTotal - bundleSaleTotal)
  const remainingForFreeShip = Math.max(0, FREE_SHIPPING_THRESHOLD - bundleSaleTotal)

  const resetSwaps = () => setSwapIndex({ cleanse: 0, treat: 0, protect: 0 })

  const handleSwapStep = (step: RoutineStepKey, count: number) => {
    if (count <= 1) return
    setSwapIndex((prev) => ({ ...prev, [step]: (prev[step] + 1) % count }))
  }

  const handleAddBundleToBag = () => {
    if (selectedItems.length === 0) return
    const cart = useCart.getState()
    for (const { picked } of selectedItems) {
      cart.addItem({
        id: picked.variantId,
        productId: picked.productId,
        variantId: picked.variantId,
        name: picked.name,
        variantTitle: picked.variantTitle,
        price: picked.salePrice,
        mrp: picked.mrp,
        originalPrice: picked.mrp,
        image: picked.image,
        quantity: 1,
        stock: picked.stock,
        brand: picked.brand,
        categoryId: picked.categoryId,
        categoryIds: picked.categoryIds,
      })
    }
    toast.success(`Added ${selectedItems.length}-step routine to your bag`)
    cart.openDrawer()
  }

  const handleShareBundle = async () => {
    if (selectedItems.length === 0 || typeof window === "undefined") return
    const param = encodeSharedBagParam(
      selectedItems.map(({ picked }) => ({ variantId: picked.variantId, quantity: 1 }))
    )
    if (!param) return
    const url = `${window.location.origin}/cart?bag=${encodeURIComponent(param)}`

    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({
          title: `My ${skinType} 3-Step Routine`,
          text: `Custom ${concern} routine from The Makeup Store Wangkhei`,
          url,
          dialogTitle: "Share Routine",
        })
        return
      }
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({
          title: `My ${skinType} 3-Step Routine`,
          text: `Custom ${concern} routine from The Makeup Store Wangkhei`,
          url,
        })
        return
      }
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
        setCopiedLink(true)
        toast.success("Routine link copied! Recipients get live store stock & pricing.")
        setTimeout(() => setCopiedLink(false), 2500)
        return
      }
    } catch {
      // User dismissed share sheet
    }
    toast.info("Copy the share link from your browser to send this routine.")
  }

  return (
    <div className="min-h-screen bg-[#faf9f8] pb-20">
      <section className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 rounded-full bg-pink-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#fc2779]">
                <Sparkles className="w-3.5 h-3.5" />
                3-Step Routine Builder
              </p>
              <h1 className="mt-3 text-2xl sm:text-4xl font-black tracking-tight text-slate-950">
                Build your personal skincare routine
              </h1>
              <p className="mt-2 text-sm text-slate-600 max-w-2xl">
                Pick your skin type, top concern, and budget to pair three in-stock essentials matched to our live Wangkhei store catalog.
              </p>
              {savedProfileActive && (
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <Check className="w-3.5 h-3.5" />
                  Pre-filled from your saved Beauty Profile
                </p>
              )}
            </div>
            <DispatchCutoffNotice variant="pickup" className="max-w-sm" />
          </div>

          <div className="mt-7 grid gap-5 lg:grid-cols-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                1. Skin Type
              </p>
              <div className="flex flex-wrap gap-2">
                {SKIN_TYPES.map((item) => {
                  const active = skinType === item
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        setSkinType(item)
                        resetSwaps()
                      }}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "bg-slate-950 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {item}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                2. Primary Goal
              </p>
              <div className="flex flex-wrap gap-2">
                {BEAUTY_CONCERNS.map((item) => {
                  const active = concern === item
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        setConcern(item)
                        resetSwaps()
                      }}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "bg-[#fc2779] text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {item}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                3. Budget Target
              </p>
              <div className="flex flex-wrap gap-2">
                {ROUTINE_BUDGETS.map((tier) => {
                  const active = budget === tier.id
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => {
                        setBudget(tier.id)
                        resetSwaps()
                      }}
                      className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                        active
                          ? "border-[#fc2779] bg-pink-50/80 text-slate-950"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      <span className="block text-xs font-bold">{tier.label}</span>
                      <span className="block text-[10px] text-slate-500">{tier.sublabel}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 space-y-4">
          {plan.map((step) => {
            const idx = step.options.length > 0 ? (swapIndex[step.step] || 0) % step.options.length : 0
            const activeOption = step.options[idx]

            return (
              <div
                key={step.step}
                data-routine-step={step.step}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#fc2779]">
                      Step {step.stepNumber}
                    </span>
                    <h2 className="text-lg font-bold text-slate-950">{step.title}</h2>
                    <p className="text-xs text-slate-500">{step.subtitle}</p>
                  </div>

                  {step.options.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleSwapStep(step.step, step.options.length)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#fc2779] hover:text-[#fc2779] transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Swap ({idx + 1}/{step.options.length})
                    </button>
                  )}
                </div>

                {activeOption ? (
                  <div className="flex items-start gap-4">
                    <Link
                      href={`/products/${activeOption.slug}`}
                      className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-xl border border-slate-100 bg-slate-50 overflow-hidden"
                    >
                      <Image
                        src={activeOption.image}
                        alt={activeOption.name}
                        fill
                        sizes="96px"
                        className="object-cover"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {activeOption.brand}
                      </p>
                      <Link
                        href={`/products/${activeOption.slug}`}
                        className="text-sm sm:text-base font-bold text-slate-950 hover:text-[#fc2779] transition-colors line-clamp-2"
                      >
                        {activeOption.name}
                      </Link>
                      {activeOption.variantTitle && activeOption.variantTitle !== "Standard" && (
                        <p className="text-xs text-slate-500 mt-0.5">{activeOption.variantTitle}</p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {activeOption.reasons.map((reason) => (
                          <span
                            key={reason}
                            className="inline-flex rounded-full bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800"
                          >
                            {reason}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-base font-black text-slate-950">
                        ₹{activeOption.salePrice.toLocaleString("en-IN")}
                      </p>
                      {activeOption.mrp > activeOption.salePrice && (
                        <p className="text-xs text-slate-400 line-through">
                          ₹{activeOption.mrp.toLocaleString("en-IN")}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                    All matches for this step are currently restocking. Explore{" "}
                    <Link href="/shop" className="font-semibold text-[#fc2779] underline">
                      Shop all products
                    </Link>
                    .
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <aside className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:sticky lg:top-24">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Your Custom Bundle
          </p>
          <h2 className="mt-1 text-xl font-black text-slate-950">
            {selectedItems.length} Essential{selectedItems.length === 1 ? "" : "s"} Selected
          </h2>

          <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Routine MRP</span>
              <span>₹{bundleMrpTotal.toLocaleString("en-IN")}</span>
            </div>
            {bundleSavings > 0 && (
              <div className="flex justify-between text-emerald-700 font-semibold">
                <span>Catalog Savings</span>
                <span>−₹{bundleSavings.toLocaleString("en-IN")}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-black text-slate-950 pt-2 border-t border-slate-100">
              <span>Bundle Total</span>
              <span>₹{bundleSaleTotal.toLocaleString("en-IN")}</span>
            </div>
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 space-y-1.5">
            <div className="flex items-center gap-2 font-medium text-slate-800">
              <Truck className="w-4 h-4 text-[#fc2779] shrink-0" />
              {remainingForFreeShip === 0 ? (
                <span className="text-emerald-700 font-semibold">
                  Qualifies for FREE delivery across serviceable PINs
                </span>
              ) : (
                <span>
                  Add ₹{remainingForFreeShip.toLocaleString("en-IN")} more for free delivery
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Store className="w-4 h-4 text-slate-500 shrink-0" />
              <span>Always FREE pickup at Wangkhei Store (~2 hrs)</span>
            </div>
          </div>

          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              onClick={handleAddBundleToBag}
              disabled={selectedItems.length === 0}
              className="w-full h-12 rounded-xl bg-slate-950 text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              <ShoppingBag className="w-4 h-4" />
              Add All {selectedItems.length} to Bag
            </button>
            <button
              type="button"
              onClick={handleShareBundle}
              disabled={selectedItems.length === 0}
              className="w-full h-10 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
              {copiedLink ? "Bundle Link Copied" : "Share This Routine"}
            </button>
          </div>
        </aside>
      </section>
    </div>
  )
}
