import { NextResponse } from "next/server"
import { getTrustedClientIp, rateLimitDistributed } from "@/lib/rate-limit"
import { MCP_TOOLS } from "@/app/.well-known/mcp/server-card.json/route"

const mcpLimiter = rateLimitDistributed("mcp", { windowMs: 60_000, max: 40 })
import {
  SITE_URL,
  STORE_IDENTITY,
  resolveEffectiveProductPrice,
} from "@/lib/site-agent-metadata"
import { readStoreCategories, searchStoreCatalog } from "@/lib/storefront-catalog-server"
import { catalogInStock } from "@/lib/storefront-catalog"

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Mcp-Session-Id",
}

function jsonRpcResult(id: unknown, result: unknown) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: id ?? null, result },
    { headers: CORS_HEADERS }
  )
}

function jsonRpcError(id: unknown, code: number, message: string, status = 400) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: id ?? null, error: { code, message } },
    { status, headers: CORS_HEADERS }
  )
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}

export function GET() {
  return NextResponse.json(
    {
      name: "themakeupstore-wangkhei",
      version: "1.0.0",
      protocolVersion: "2025-03-26",
      transport: "streamable-http",
      endpoint: `${SITE_URL}/api/mcp`,
      serverCard: `${SITE_URL}/.well-known/mcp/server-card.json`,
      tools: MCP_TOOLS,
    },
    { headers: CORS_HEADERS }
  )
}

export async function POST(request: Request) {
  const limit = await mcpLimiter.check(getTrustedClientIp(request))
  if (!limit.success) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32029, message: "Rate limit exceeded" } },
      { status: 429, headers: { ...CORS_HEADERS, "Retry-After": String(Math.max(1, limit.retryAfterSeconds)) } }
    )
  }

  let payload: { id?: unknown; method?: unknown; params?: Record<string, unknown> }
  try {
    payload = await request.json()
  } catch {
    return jsonRpcError(null, -32700, "Parse error: invalid JSON")
  }

  const { id, method, params } = payload
  if (typeof method !== "string") {
    return jsonRpcError(id, -32600, "Invalid Request: missing method")
  }

  if (method === "notifications/initialized") {
    return new Response(null, { status: 202, headers: CORS_HEADERS })
  }

  if (method === "ping") {
    return jsonRpcResult(id, {})
  }

  if (method === "initialize") {
    return jsonRpcResult(id, {
      protocolVersion: "2025-03-26",
      capabilities: {
        tools: { listChanged: false },
        resources: { subscribe: false, listChanged: false },
      },
      serverInfo: {
        name: "themakeupstore-wangkhei",
        title: STORE_IDENTITY.name,
        version: "1.0.0",
      },
    })
  }

  if (method === "tools/list") {
    return jsonRpcResult(id, { tools: MCP_TOOLS })
  }

  if (method === "resources/list") {
    return jsonRpcResult(id, {
      resources: [
        {
          uri: `${SITE_URL}/llms.txt`,
          name: "Storefront Agent Guide (llms.txt)",
          mimeType: "text/plain",
        },
      ],
    })
  }

  if (method === "tools/call") {
    const toolName = typeof params?.name === "string" ? params.name : ""
    const args = (params?.arguments && typeof params.arguments === "object"
      ? params.arguments
      : {}) as Record<string, unknown>

    if (toolName === "get_store_info") {
      const info = {
        name: STORE_IDENTITY.name,
        url: SITE_URL,
        address: STORE_IDENTITY.address,
        openingHours: STORE_IDENTITY.openingHoursHuman,
        telephone: STORE_IDENTITY.telephone,
        email: STORE_IDENTITY.email,
        whatsapp: STORE_IDENTITY.whatsappUrl,
        freeShippingThresholdInr: STORE_IDENTITY.freeShippingThresholdInr,
        sameAs: STORE_IDENTITY.sameAs,
      }
      return jsonRpcResult(id, {
        content: [{ type: "text", text: JSON.stringify(info, null, 2) }],
        structuredContent: info,
      })
    }

    if (toolName === "list_categories") {
      try {
        const categories = await readStoreCategories()
        const active = categories
          .filter((c) => c.is_active)
          .map((c) => ({
            id: c.id,
            name: c.name,
            slug: c.slug,
            parentId: c.parent_id,
            url: `${SITE_URL}/categories/${c.slug}`,
          }))
        return jsonRpcResult(id, {
          content: [{ type: "text", text: JSON.stringify({ categories: active }, null, 2) }],
          structuredContent: { categories: active },
        })
      } catch {
        return jsonRpcError(id, -32603, "Failed to load categories", 503)
      }
    }

    if (toolName === "search_products") {
      const query = typeof args.query === "string" ? args.query.trim().slice(0, 150) : ""
      const rawLimit = Number(args.limit)
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(20, Math.round(rawLimit)) : 10
      try {
        const result = await searchStoreCatalog(
          {
            q: query,
            categories: [],
            brands: [],
            ingredients: [],
            price: "",
            inStock: false,
            onSale: false,
            sort: query ? "relevance" : "newest",
          },
          {},
          limit
        )
        const products = (result.products || []).slice(0, limit).map((p) => ({
          id: p.id,
          name: p.name,
          brand: p.brand || null,
          priceInr: resolveEffectiveProductPrice(p),
          inStock: catalogInStock(p),
          url: `${SITE_URL}/products/${p.id}`,
        }))
        return jsonRpcResult(id, {
          content: [{ type: "text", text: JSON.stringify({ total: result.total, products }, null, 2) }],
          structuredContent: { total: result.total, products },
        })
      } catch {
        return jsonRpcError(id, -32603, "Failed to search products", 503)
      }
    }

    return jsonRpcError(id, -32602, `Unknown tool: ${toolName}`)
  }

  return jsonRpcError(id, -32601, `Method not found: ${method}`, 404)
}
