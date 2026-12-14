import { SITE_URL, STORE_IDENTITY } from "@/lib/site-agent-metadata"
import { readStoreCategories } from "@/lib/storefront-catalog-server"

export const revalidate = 3600

export async function GET() {
  let categoryLines: string[] = [
    `- [Lips](${SITE_URL}/categories/lips): Lipsticks, glosses, lip liners, and tints`,
    `- [Face](${SITE_URL}/categories/face): Foundations, concealers, primers, blushes, and powders`,
    `- [Eyes](${SITE_URL}/categories/eyes): Eyeliners, mascaras, eyeshadows, and brow products`,
    `- [Skincare](${SITE_URL}/categories/skincare): Cleansers, serums, moisturizers, and sunscreens`,
    `- [Accessories](${SITE_URL}/categories/accessories): Brushes, sponges, and beauty tools`,
  ]

  try {
    const categories = await readStoreCategories()
    const parents = categories.filter(
      (c) => c.is_active && !c.parent_id && c.slug !== "exclusive" && c.slug !== "essentials"
    )
    if (parents.length > 0) {
      categoryLines = parents.map((c) => {
        const path = c.slug === "fun-size" ? "/fun-size" : `/category/${c.slug}`
        return `- [${c.name}](${SITE_URL}${path}): Browse ${c.name} products`
      })
    }
  } catch {
    // Keep curated fallback category links if catalog reader is unavailable
  }

  const content = [
    `# ${STORE_IDENTITY.name}`,
    "",
    `> ${STORE_IDENTITY.description}`,
    "",
    "## Store Details",
    "",
    `- Address: ${STORE_IDENTITY.address.streetAddress}, ${STORE_IDENTITY.address.addressLocality}, ${STORE_IDENTITY.address.addressRegion} ${STORE_IDENTITY.address.postalCode}, India`,
    `- Hours: ${STORE_IDENTITY.openingHoursHuman}`,
    `- Phone: ${STORE_IDENTITY.telephone}`,
    `- Email: ${STORE_IDENTITY.email}`,
    `- Free Delivery: Orders above ₹${STORE_IDENTITY.freeShippingThresholdInr.toLocaleString("en-IN")} across serviceable PIN codes; free store pickup available at Michael Plaza, Wangkhei`,
    "",
    "## Shop & Collections",
    "",
    `- [All Products](${SITE_URL}/shop): Browse the full makeup and skincare catalog with prices in INR`,
    `- [New Arrivals](${SITE_URL}/new-arrivals): Latest makeup and beauty additions`,
    `- [Brands](${SITE_URL}/brands): Exclusive and essential beauty brands directory`,
    `- [Categories](${SITE_URL}/categories): Complete category and subcategory directory`,
    `- [Current Offers](${SITE_URL}/offers): Active discounts, flash deals, and bundles`,
    `- [Fun Size Minis](${SITE_URL}/fun-size): Travel-size and mini beauty favorites`,
    `- [Skincare & Accessories](${SITE_URL}/skincare-accessories): Curated skincare and beauty tools`,
    `- [Routine Builder](${SITE_URL}/routine-builder): Build a personalized skincare and makeup routine`,
    "",
    "## Categories",
    "",
    ...categoryLines,
    "",
    "## About, Contact & Policies",
    "",
    `- [About Us](${SITE_URL}/about-us): Store story, Imphal boutique details, and authenticity guarantee`,
    `- [Contact Us](${SITE_URL}/contact): Store address, phone, email, and hours`,
    `- [Return Policy](${SITE_URL}/legal/return_policy): Return and exchange eligibility guidelines`,
    `- [Privacy Policy](${SITE_URL}/legal/privacy_policy): Customer privacy and data handling policy`,
    `- [Terms & Conditions](${SITE_URL}/legal/terms_and_conditions): Store terms of service`,
    "",
    "## Agent & Machine Discovery",
    "",
    `- [MCP Server Card](${SITE_URL}/.well-known/mcp/server-card.json): Model Context Protocol server capabilities and endpoint`,
    `- [Sitemap](${SITE_URL}/sitemap.xml): XML sitemap of active products, categories, and pages`,
    `- Markdown Representation: Send \`Accept: text/markdown\` to \`${SITE_URL}/\` or key storefront routes for token-efficient Markdown`,
    "",
  ].join("\n")

  return new Response(content, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
