import { NextResponse } from "next/server"
import { SITE_URL, STORE_IDENTITY } from "@/lib/site-agent-metadata"

export const MCP_TOOLS = [
  {
    name: "search_products",
    description:
      "Search authentic makeup, skincare, and beauty products at THE MAKEUP STORE WANGKHEI by keyword, brand, category, or shade.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Product name, brand, or shade keyword (e.g. 'lipstick', 'serum', 'Rare Beauty')",
        },
        limit: {
          type: "integer",
          description: "Maximum number of products to return (1-20, default 10)",
          minimum: 1,
          maximum: 20,
        },
      },
      required: ["query"],
    },
  },
  {
    name: "list_categories",
    description: "List active beauty categories and collections available in the store.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "get_store_info",
    description:
      "Get official store address, opening hours, contact phone, email, WhatsApp, store pickup, and free-shipping threshold.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
] as const

export function GET() {
  const endpoint = `${SITE_URL}/api/mcp`
  const card = {
    $schema: "https://static.modelcontextprotocol.io/schemas/server-card/1.0.json",
    name: "themakeupstore-wangkhei",
    version: "1.0.0",
    endpoint,
    serverInfo: {
      name: "themakeupstore-wangkhei",
      title: STORE_IDENTITY.name,
      version: "1.0.0",
    },
    description: STORE_IDENTITY.description,
    protocolVersion: "2025-03-26",
    transport: {
      type: "streamable-http",
      endpoint,
    },
    documentationUrl: `${SITE_URL}/llms.txt`,
    authentication: {
      required: false,
      schemes: [],
    },
    capabilities: {
      tools: {
        listChanged: false,
      },
      resources: {
        subscribe: false,
        listChanged: false,
      },
    },
    tools: MCP_TOOLS,
    resources: [
      {
        uri: `${SITE_URL}/llms.txt`,
        name: "Storefront Agent Guide (llms.txt)",
        mimeType: "text/plain",
      },
    ],
  }

  return NextResponse.json(card, {
    headers: {
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
