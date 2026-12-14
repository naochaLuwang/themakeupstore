export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://themakeupstorewangkhei.com"
).replace(/\/$/, "")

export const STORE_IDENTITY = {
  name: "THE MAKEUP STORE WANGKHEI",
  shortName: "The Makeup Store",
  tagline: "Authentic Makeup & Beauty Essentials in Imphal",
  description:
    "Authentic international and luxury makeup, skincare, and beauty essentials in Imphal, Manipur. Shop online with fast local delivery or visit us at Michael Plaza, Wangkhei.",
  email: "themakeupstorewangkhei@gmail.com",
  telephone: "+91-6009098096",
  telephoneHref: "tel:+916009098096",
  whatsappUrl: "https://wa.me/8794833630",
  logoUrl: `${SITE_URL}/icon-512x512.png`,
  heroImageUrl: `${SITE_URL}/web-home.webp`,
  openingHoursHuman: "Mon – Sat, 10:00 AM – 8:00 PM",
  openingHoursSpec: {
    dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    opens: "10:00",
    closes: "20:00",
  },
  address: {
    streetAddress: "Michael Plaza 1st Floor, Wangkhei Angom Leikai",
    addressLocality: "Imphal",
    addressRegion: "Manipur",
    postalCode: "795005",
    addressCountry: "IN",
  },
  sameAs: [
    "https://www.instagram.com/the_makeup_store.wangkhei/",
    "https://maps.app.goo.gl/yUYME1e7Qs7Y2rss9",
    "https://play.google.com/store/apps/details?id=com.themakeupstorewangkhei.twa",
    "https://apps.apple.com/in/app/the-makeup-store/id6807716530",
  ],
  freeShippingThresholdInr: 3000,
} as const

export interface MinimalPriceProduct {
  base_price?: number | null
  discount_type?: string | null
  discount_value?: number | null
  product_variants?: Array<{
    price?: number | null
    stock?: number | null
    discount_type?: string | null
    discount_value?: number | null
  }>
}

function applyDiscount(price: number, discountType?: string | null, discountValue?: number | null) {
  if (!Number.isFinite(price) || price <= 0) return 0
  const dv = Number(discountValue || 0)
  if (discountType === "percentage" && dv > 0) {
    return Math.max(1, Math.round(price * (1 - dv / 100)))
  }
  if ((discountType === "fixed" || discountType === "amount") && dv > 0) {
    return Math.max(1, Math.round(price - dv))
  }
  return Math.round(price)
}

export function resolveEffectiveProductPrice(product: MinimalPriceProduct): number | null {
  const variants = product.product_variants || []
  const inStockVariants = variants.filter((v) => Number(v.stock || 0) > 0 && Number(v.price || 0) > 0)
  const pricedVariants = inStockVariants.length > 0 ? inStockVariants : variants.filter((v) => Number(v.price || 0) > 0)

  if (pricedVariants.length > 0) {
    const prices = pricedVariants.map((v) =>
      applyDiscount(
        Number(v.price || 0),
        v.discount_type && v.discount_type !== "none" ? v.discount_type : product.discount_type,
        v.discount_value && Number(v.discount_value) > 0 ? v.discount_value : product.discount_value
      )
    )
    const min = Math.min(...prices.filter((p) => p > 0))
    return Number.isFinite(min) && min > 0 ? min : null
  }

  const base = Number(product.base_price || 0)
  if (base > 0) {
    return applyDiscount(base, product.discount_type, product.discount_value)
  }
  return null
}

export function wantsMarkdownResponse(acceptHeader: string | null): boolean {
  if (!acceptHeader) return false
  const lower = acceptHeader.toLowerCase()
  if (!lower.includes("text/markdown")) return false

  let mdQ = 0
  let htmlQ = 0
  for (const part of lower.split(",")) {
    const [rawType, ...params] = part.trim().split(";")
    const mime = rawType.trim()
    let q = 1
    for (const p of params) {
      const m = /^q=([0-9.]+)$/.exec(p.trim())
      if (m) q = Number(m[1]) || 0
    }
    if (mime === "text/markdown") mdQ = Math.max(mdQ, q)
    if (mime === "text/html") htmlQ = Math.max(htmlQ, q)
  }
  return mdQ > 0 && mdQ >= htmlQ
}
