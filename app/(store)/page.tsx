import type { Metadata } from "next"
import { HomeShell, type HomeShellData } from "./home-shell"
import { ChristmasPromoPopup } from "@/components/store/christmas-promo-popup"
import { getCachedHomeData, type HomeProduct } from "@/lib/home-catalog-cache"
import { SITE_URL, STORE_IDENTITY, resolveEffectiveProductPrice } from "@/lib/site-agent-metadata"

export const metadata: Metadata = {
  title: "Home",
  description:
    "Shop authentic makeup and beauty products at THE MAKEUP STORE WANGKHEI in Imphal.",
}

function buildHomepageJsonLd(products: HomeProduct[]) {
  const offerItems = products
    .slice(0, 10)
    .map((product) => {
      const price = resolveEffectiveProductPrice(product)
      if (!price || price <= 0) return null
      const productUrl = `${SITE_URL}/products/${product.id}`
      const image =
        product.thumbnail_url ||
        product.product_variants.find((v) => v.image_url)?.image_url ||
        undefined

      return {
        "@type": "Product",
        name: product.name,
        url: productUrl,
        ...(image ? { image } : {}),
        ...(product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {}),
        offers: {
          "@type": "Offer",
          url: productUrl,
          price: String(price),
          priceCurrency: "INR",
          availability: "https://schema.org/InStock",
          seller: { "@id": `${SITE_URL}/#organization` },
        },
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["Organization", "LocalBusiness", "HealthAndBeautyBusiness", "Store"],
        "@id": `${SITE_URL}/#organization`,
        name: STORE_IDENTITY.name,
        alternateName: STORE_IDENTITY.shortName,
        url: SITE_URL,
        logo: STORE_IDENTITY.logoUrl,
        image: STORE_IDENTITY.heroImageUrl,
        description: STORE_IDENTITY.description,
        email: STORE_IDENTITY.email,
        telephone: STORE_IDENTITY.telephone,
        priceRange: "₹₹",
        address: {
          "@type": "PostalAddress",
          ...STORE_IDENTITY.address,
        },
        openingHoursSpecification: {
          "@type": "OpeningHoursSpecification",
          ...STORE_IDENTITY.openingHoursSpec,
        },
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer service",
          telephone: STORE_IDENTITY.telephone,
          email: STORE_IDENTITY.email,
          areaServed: "IN",
        },
        sameAs: [...STORE_IDENTITY.sameAs],
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: STORE_IDENTITY.name,
        publisher: { "@id": `${SITE_URL}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${SITE_URL}/search?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "WebPage",
        "@id": `${SITE_URL}/#webpage`,
        url: `${SITE_URL}/`,
        name: `${STORE_IDENTITY.name} | Authentic Makeup & Beauty Imphal`,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        about: { "@id": `${SITE_URL}/#organization` },
      },
      ...(offerItems.length > 0
        ? [
            {
              "@type": "ItemList",
              "@id": `${SITE_URL}/#featured-products`,
              name: "Featured Beauty Products",
              itemListElement: offerItems.map((item, idx) => ({
                "@type": "ListItem",
                position: idx + 1,
                item,
              })),
            },
          ]
        : []),
    ],
  }
}

export default async function GatewayPage() {
  const {
    banner,
    categories,
    inStockProducts,
    kikoProducts,
    parentCategories,
    shelfProducts,
    funSizeProducts,
    promoSections,
  } = await getCachedHomeData()

  const shellData: HomeShellData = {
    banner,
    categories: categories.slice(0, 14),
    inStockProducts: inStockProducts.slice(0, 12),
    kikoProducts: kikoProducts.slice(0, 10),
    parentCategories,
    shelfProducts,
    funSizeProducts: funSizeProducts.slice(0, 10),
    promoSections,
  }

  const structuredData = buildHomepageJsonLd([
    ...shellData.inStockProducts,
    ...shellData.kikoProducts,
    ...shellData.funSizeProducts,
  ])

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <HomeShell data={shellData} />
      <ChristmasPromoPopup />
    </>
  )
}
