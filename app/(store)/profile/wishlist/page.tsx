"use client"

import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Trash2, ShoppingBag, Heart, Share2, Tag, Sparkles } from "lucide-react"
import { createClient } from "@/utils/supabase/client"
import { ProductCard } from "@/components/store/product-card"
import { useCart } from "@/components/store/use-cart"
import { useFlashSales } from "@/components/store/flash-sales-provider"
import Link from "next/link"
import { Capacitor } from "@capacitor/core"
import { Share } from "@capacitor/share"
import { toast } from "sonner"
import { outOfStockLast, productInStock } from "@/lib/product-stock"
import { productFlashPricing } from "@/lib/flash-sale-helper"
import { getGuestWishlistIds, removeGuestWishlistItem, syncGuestWishlistToAccount } from "@/lib/guest-wishlist"

export default function WishlistPage() {
    const [items, setItems] = React.useState<any[]>([])
    const [loading, setLoading] = React.useState(true)
    const [user, setUser] = React.useState<any>(null)
    const supabase = createClient()
    const cartItems = useCart((s) => s.items)
    const addItem = useCart((s) => s.addItem)
    const { sales, now, userTier } = useFlashSales()

    const fetchWishlist = React.useCallback(async () => {
        const { data: { user: authUser } } = await supabase.auth.getUser()
        setUser(authUser)

        if (!authUser) {
            const guestIds = getGuestWishlistIds()
            if (guestIds.length === 0) {
                setItems([])
                setLoading(false)
                return
            }
            const { data: guestProducts } = await supabase
                .from('products')
                .select('*, product_categories(category_id), product_variants (*)')
                .eq('status', 'active')
                .in('id', guestIds)
            const orderMap = new Map(guestIds.map((id, idx) => [id, idx]))
            const sortedGuest = (guestProducts || [])
                .sort((a: any, b: any) => (orderMap.get(a.id) ?? 999) - (orderMap.get(b.id) ?? 999))
                .map((p: any) => ({ ...p, wishlist_id: p.id }))
            setItems(outOfStockLast(sortedGuest))
            setLoading(false)
            return
        }

        await syncGuestWishlistToAccount(supabase, authUser.id).catch(() => 0)

        const { data } = await supabase
            .from('wishlist')
            .select(`id, product:products (*, product_categories(category_id), product_variants (*))`)
            .eq('user_id', authUser.id)

        if (data) {
            setItems(outOfStockLast(data.filter((item: { product: unknown }) => item.product).map((item: any) => ({
                ...item.product,
                wishlist_id: item.id
            }))))
        }

        setLoading(false)
    }, [supabase])

    React.useEffect(() => { fetchWishlist() }, [fetchWishlist])

    React.useEffect(() => {
        const handler = () => fetchWishlist()
        window.addEventListener("wishlist-updated", handler)
        return () => window.removeEventListener("wishlist-updated", handler)
    }, [fetchWishlist])

    const handleRemove = async (wishlistId: string, productId: string) => {
        setItems(prev => prev.filter(item => item.wishlist_id !== wishlistId))
        if (!user) {
            removeGuestWishlistItem(productId)
            window.dispatchEvent(new CustomEvent("wishlist-updated"))
            return
        }
        await supabase
            .from('wishlist')
            .delete()
            .eq('id', wishlistId)
            .eq('user_id', user.id)
        window.dispatchEvent(new CustomEvent("wishlist-updated"))
    }

    const isInCart = (productId: string) => cartItems.some(i => i.productId === productId)

    const inStockToAdd = React.useMemo(
        () => items.filter((p) => productInStock(p) && !isInCart(p.id)),
        [items, cartItems]
    )

    const onSaleCount = React.useMemo(
        () => items.filter((p) => productFlashPricing(p, sales, now, userTier).hasDiscount).length,
        [items, sales, now, userTier]
    )

    const handleAddAllToBag = () => {
        if (inStockToAdd.length === 0) return
        let added = 0
        for (const product of inStockToAdd) {
            const pricing = productFlashPricing(product, sales, now, userTier)
            const variants = product.product_variants || []
            const availableVariant = variants.find((v: any) => Number(v.stock || 0) > 0) || pricing.variant || variants[0]
            if (!availableVariant || Number(availableVariant.stock || 0) <= 0) continue

            const productCategoryIds = Array.isArray(product.product_categories)
                ? [...(product.category_id ? [product.category_id] : []), ...product.product_categories.map((pc: any) => pc.category_id).filter(Boolean)]
                : (product.category_id ? [product.category_id] : [])

            addItem({
                id: availableVariant.id || product.id,
                productId: product.id,
                variantId: availableVariant.id || product.id,
                name: product.name,
                price: pricing.salePrice,
                regularPrice: pricing.regularPrice,
                mrp: pricing.mrp,
                originalPrice: pricing.mrp,
                image: availableVariant.image_url || product.thumbnail_url,
                quantity: 1,
                variantTitle: availableVariant.title || "Standard",
                categoryId: product.category_id,
                categoryIds: productCategoryIds,
                brand: product.brand || '',
                stock: Number(availableVariant.stock || 0),
            })
            added += 1
        }
        if (added > 0) {
            toast.success(`Added ${added} in-stock item${added !== 1 ? "s" : ""} to your bag`)
        }
    }

    const handleShare = async () => {
        const text = items
            .map((item, i) => `${i + 1}. ${item.name}${item.brand ? ` by ${item.brand}` : ''} — ₹${Math.round(Number(item.base_price || item.product_variants?.[0]?.price || 0))}`)
            .join('\n')

        if (Capacitor.isNativePlatform()) {
            await Share.share({ title: 'My Makeup Store Wishlist', text })
        } else if (navigator.share) {
            navigator.share({ title: 'My Makeup Store Wishlist', text }).catch(() => { })
        } else {
            navigator.clipboard.writeText(text).then(() => toast.success("Wishlist copied!")).catch(() => { })
        }
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-white">
                <div className="max-w-7xl mx-auto px-4 pt-6 pb-8">
                    <div className="flex items-center gap-3 mb-8">
                        <div className="w-10 h-10 rounded-full bg-gray-100 animate-pulse" />
                        <div className="h-6 w-28 bg-gray-100 rounded animate-pulse" />
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="aspect-[3/4] bg-gray-50 rounded-xl animate-pulse" />
                        ))}
                    </div>
                </div>
            </div>
        )
    }

    if (items.length === 0) {
        return (
            <div className="min-h-screen bg-white flex flex-col items-center justify-center px-8 pb-24">
                <div className="w-16 h-16 rounded-full bg-rose-50 flex items-center justify-center mb-6">
                    <Heart className="w-7 h-7 text-rose-400" />
                </div>
                <h1 className="text-xl font-bold text-gray-900 mb-2">Nothing saved yet</h1>
                <p className="text-sm text-gray-400 text-center max-w-[260px] mb-8 leading-relaxed">
                    Tap the heart on any product to save it here{!user ? ' on this device' : ''}.
                </p>
                <Link
                    href="/shop"
                    className="bg-gray-900 text-white px-10 py-3.5 rounded-full text-[11px] font-bold uppercase tracking-widest hover:bg-gray-800 transition-all"
                >
                    DISCOVER BEAUTY
                </Link>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-white pb-12">
            <div className="max-w-7xl mx-auto px-4 pt-4 pb-8">
                {!user && (
                    <div className="mb-4 rounded-xl border border-pink-100 bg-pink-50/70 px-4 py-3 flex items-center justify-between gap-3">
                        <p className="text-xs text-slate-700 font-medium">
                            Saved on this device. Sign in to sync your favorites across devices.
                        </p>
                        <Link
                            href="/login?next=/profile/wishlist"
                            className="shrink-0 rounded-full bg-[#fc2779] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#e0226b] transition-colors"
                        >
                            Sign In
                        </Link>
                    </div>
                )}

                {/* HEADER */}
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-lg font-bold text-gray-900">Wishlist</h1>
                            {onSaleCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-pink-50 px-2.5 py-0.5 text-[10px] font-bold text-[#fc2779]">
                                    <Tag className="w-2.5 h-2.5" />
                                    {onSaleCount} On Sale
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-gray-400">{items.length} item{items.length !== 1 ? 's' : ''}</p>
                    </div>
                    <div className="flex items-center gap-2">
                        {inStockToAdd.length > 0 && (
                            <button
                                onClick={handleAddAllToBag}
                                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gray-900 text-white hover:bg-gray-800 transition-colors"
                            >
                                <Sparkles className="w-3.5 h-3.5 text-[#fc2779]" />
                                <span className="text-xs font-semibold">Add {inStockToAdd.length} to Bag</span>
                            </button>
                        )}
                        <button
                            onClick={handleShare}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-gray-200 hover:bg-gray-50 transition-colors"
                        >
                            <Share2 className="w-3.5 h-3.5 text-gray-500" />
                            <span className="text-xs font-medium text-gray-600">Share</span>
                        </button>
                    </div>
                </div>

                {/* GRID */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <AnimatePresence mode="popLayout">
                        {items.map((product) => {
                            const inBag = isInCart(product.id)
                            return (
                                <motion.div
                                    key={product.wishlist_id}
                                    layout
                                    initial={{ opacity: 0, y: 16 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.95 }}
                                    className="relative group"
                                >
                                    <ProductCard product={product} />
                                    <button
                                        onClick={(e) => {
                                            e.preventDefault()
                                            e.stopPropagation()
                                            handleRemove(product.wishlist_id, product.id)
                                        }}
                                        aria-label={`Remove ${product.name} from wishlist`}
                                        className="absolute top-2 right-2 z-30 w-7 h-7 rounded-full bg-white/80 backdrop-blur-sm flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all hover:bg-white shadow-sm border border-gray-200"
                                    >
                                        <Trash2 className="w-3.5 h-3.5 text-gray-500" />
                                    </button>
                                    {inBag && (
                                        <div className="absolute top-2 left-2 z-20 flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500">
                                            <ShoppingBag className="w-2.5 h-2.5 text-white" />
                                            <span className="text-[7px] font-bold text-white uppercase tracking-wider">IN BAG</span>
                                        </div>
                                    )}
                                </motion.div>
                            )
                        })}
                    </AnimatePresence>
                </div>
            </div>
        </div>
    )
}
