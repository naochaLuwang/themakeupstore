
import { isAppOnlyWelcomePromo } from '@/lib/app-coupon'

export interface CartItem {
    productId: string;
    categoryId: string;
    categoryIds?: string[];
    price: number;
    quantity: number;
}

export interface PromoTargeting {
    apply_to: 'all' | 'specific_products' | 'specific_categories';
    promo_code_products?: { product_id: string }[];
    promo_code_categories?: { category_id: string }[];
}

export interface Promo extends PromoTargeting {
    code: string;
    description: string;
    discount_type: 'percentage' | 'fixed';
    discount_value: number;
    min_order_amount: number;
    max_discount_amount?: number | null;
}

export function couponDiscountForSubtotal(
    promo: Pick<Promo, 'discount_type' | 'discount_value' | 'max_discount_amount'>,
    eligibleSubtotal: number
) {
    const subtotal = Math.max(0, Number(eligibleSubtotal) || 0);
    const cap = Math.min(subtotal, promo.max_discount_amount == null ? Infinity : Number(promo.max_discount_amount));
    const raw = promo.discount_type === 'percentage'
        ? subtotal * Number(promo.discount_value) / 100
        : Number(promo.discount_value);
    return promo.discount_type === 'percentage'
        ? Math.round(Math.min(raw, cap))
        : Math.round((Math.min(raw, cap) + Number.EPSILON) * 100) / 100;
}

export function bestCouponForItem(
    promos: Promo[],
    product: { id: string; categoryIds: string[] },
    unitPrice: number
) {
    if (!(unitPrice > 0)) return null;
    let best: { promo: Promo; discount: number; price: number } | null = null;
    for (const promo of promos) {
        if ((promo as { is_eligible?: boolean }).is_eligible === false) continue;
        if (!checkProductPromoEligibility(promo, product).isEligible) continue;
        if (Number(promo.min_order_amount || 0) > unitPrice) continue;
        const discount = couponDiscountForSubtotal(promo, unitPrice);
        if (discount <= 0) continue;
        if (!best || discount > best.discount) {
            best = { promo, discount, price: Math.max(0, Math.round(unitPrice - discount)) };
        }
    }
    return best;
}

export function bestCouponOfferForItem(
    promos: Promo[],
    product: { id: string; categoryIds: string[] },
    unitPrice: number
) {
    if (!(unitPrice > 0)) return null;
    let best: { promo: Promo; discount: number; price: number; shortfall: number } | null = null;
    for (const promo of promos) {
        if ((promo as { is_eligible?: boolean }).is_eligible === false) continue;
        if (!checkProductPromoEligibility(promo, product).isEligible) continue;
        const min = Number(promo.min_order_amount || 0);
        if (min <= unitPrice) continue;
        const discount = couponDiscountForSubtotal(promo, unitPrice);
        if (discount <= 0) continue;
        if (
            !best ||
            discount > best.discount ||
            (discount === best.discount && min < Number(best.promo.min_order_amount || 0))
        ) {
            best = {
                promo,
                discount,
                price: Math.max(0, Math.round(unitPrice - discount)),
                shortfall: min - unitPrice,
            };
        }
    }
    return best;
}

export function checkPromoEligibility(promo: any, items: CartItem[]) {
    // 1. Identify eligible items based on targeting
    const eligibleItems = items.filter(item => {
        if (promo.apply_to === 'all') return true;
        if (promo.apply_to === 'specific_products') {
            const allowedIds = promo.promo_code_products?.map((p: any) => String(p.product_id)) || [];
            return allowedIds.includes(String(item.productId));
        }
        if (promo.apply_to === 'specific_categories') {
            const allowedIds = promo.promo_code_categories?.map((c: any) => String(c.category_id)) || [];
            const itemCategoryIds = [item.categoryId, ...(item.categoryIds || [])].filter(Boolean);
            return itemCategoryIds.some((cid) => allowedIds.includes(String(cid)));
        }
        return false;
    });

    const hasEligibleItems = eligibleItems.length > 0;
    const eligibleSubtotal = eligibleItems.reduce((acc, item) => acc + (item.price * item.quantity), 0);
    const minAmount = Number(promo.min_order_amount || 0);
    const isMinMet = eligibleSubtotal >= minAmount;

    const reasons: string[] = [];
    if (!hasEligibleItems) {
        if (promo.apply_to === 'specific_products') reasons.push("Not applicable to items in your bag");
        else if (promo.apply_to === 'specific_categories') reasons.push("Only for specific categories");
    } else if (!isMinMet) {
        reasons.push(`Add ₹${(minAmount - eligibleSubtotal).toLocaleString()} more to unlock`);
    }

    return {
        isEligible: hasEligibleItems && isMinMet,
        eligibleItems,
        eligibleSubtotal,
        reasons
    };
}

export function checkProductPromoEligibility(promo: any, product: { id: string, categoryIds: string[] }) {
    let isEligible = false;
    const reasons: string[] = [];

    if (promo.apply_to === 'all') {
        isEligible = true;
    } else if (promo.apply_to === 'specific_products') {
        const allowedIds = promo.promo_code_products?.map((p: any) => String(p.product_id)) || [];
        isEligible = allowedIds.includes(String(product.id));
        if (!isEligible) reasons.push("Valid for other specific products");
    } else if (promo.apply_to === 'specific_categories') {
        const allowedIds = promo.promo_code_categories?.map((c: any) => String(c.category_id)) || [];
        isEligible = product.categoryIds.some(cid => allowedIds.includes(String(cid)));
        if (!isEligible) reasons.push("Available for other categories");
    }

    return {
        isEligible,
        reasons
    };
}

export function recommendBagPromos(
    promos: any[],
    items: CartItem[],
    options: { isNativeApp?: boolean; hasAutomaticOffer?: boolean; nowMs?: number } = {}
) {
    if (options.hasAutomaticOffer || !Array.isArray(items) || items.length === 0 || !Array.isArray(promos) || promos.length === 0) {
        return { bestEligible: null as { promo: any; discount: number } | null, closestLocked: null as { promo: any; amountNeeded: number; potentialDiscount: number } | null };
    }
    const nowMs = options.nowMs ?? Date.now();
    let bestEligible: { promo: any; discount: number } | null = null;
    let closestLocked: { promo: any; amountNeeded: number; potentialDiscount: number } | null = null;

    for (const promo of promos) {
        if (!promo || promo.is_active === false) continue;
        if (promo.starts_at && Date.parse(promo.starts_at) > nowMs) continue;
        if (promo.expires_at && Date.parse(promo.expires_at) <= nowMs) continue;
        if (promo.usage_limit != null && Number(promo.used_count || 0) >= Number(promo.usage_limit)) continue;
        if (isAppOnlyWelcomePromo(promo) && !options.isNativeApp) continue;

        const check = checkPromoEligibility(promo, items);
        if (check.isEligible) {
            const discount = couponDiscountForSubtotal(promo, check.eligibleSubtotal);
            if (discount > 0 && (!bestEligible || discount > bestEligible.discount || (discount === bestEligible.discount && Number(promo.min_order_amount || 0) < Number(bestEligible.promo.min_order_amount || 0)))) {
                bestEligible = { promo, discount };
            }
        } else if (check.eligibleItems.length > 0) {
            const minAmount = Number(promo.min_order_amount || 0);
            if (minAmount > check.eligibleSubtotal) {
                const amountNeeded = Math.max(1, Math.ceil(minAmount - check.eligibleSubtotal));
                const potentialDiscount = couponDiscountForSubtotal(promo, minAmount);
                if (potentialDiscount > 0 && (!closestLocked || amountNeeded < closestLocked.amountNeeded || (amountNeeded === closestLocked.amountNeeded && potentialDiscount > closestLocked.potentialDiscount))) {
                    closestLocked = { promo, amountNeeded, potentialDiscount };
                }
            }
        }
    }

    return { bestEligible, closestLocked };
}
