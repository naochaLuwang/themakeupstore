"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { safeReturnPath } from "@/lib/storefront-navigation"
import { SITE_URL, STORE_IDENTITY } from "@/lib/site-agent-metadata"

interface WebMcpToolDefinition {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: { readOnlyHint?: boolean }
  execute: (args: Record<string, unknown>) => Promise<unknown>
}

interface NavigatorModelContext {
  registerTool?: (tool: WebMcpToolDefinition, options?: { signal?: AbortSignal }) => void
  unregisterTool?: (name: string) => void
}

export function buildStorefrontWebMcpTools(
  navigate: (path: string) => void
): WebMcpToolDefinition[] {
  return [
    {
      name: "search_products",
      description:
        "Search THE MAKEUP STORE WANGKHEI catalog for makeup, skincare, and beauty products by name, brand, or shade.",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Search term, brand, or shade",
          },
          limit: {
            type: "number",
            description: "Maximum products to return (1-20, default 10)",
          },
        },
        required: ["query"],
      },
      annotations: { readOnlyHint: true },
      execute: async (args) => {
        const query = typeof args.query === "string" ? args.query.trim().slice(0, 150) : ""
        const rawLimit = Number(args.limit)
        const limit =
          Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(20, Math.round(rawLimit)) : 10
        const response = await fetch(
          `/api/products/search?${new URLSearchParams({ q: query, limit: String(limit) })}`
        )
        if (!response.ok) {
          return { content: [{ type: "text", text: "Product search is temporarily unavailable." }] }
        }
        const data = await response.json()
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                total: data.total,
                products: (data.products || []).slice(0, limit).map((p: Record<string, unknown>) => ({
                  id: p.id,
                  name: p.name,
                  brand: p.brand,
                  url: `${SITE_URL}/products/${String(p.id || "")}`,
                })),
              }),
            },
          ],
        }
      },
    },
    {
      name: "get_store_info",
      description:
        "Get official store address, opening hours, contact phone, email, and delivery details for THE MAKEUP STORE WANGKHEI.",
      inputSchema: {
        type: "object",
        properties: {},
      },
      annotations: { readOnlyHint: true },
      execute: async () => ({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              name: STORE_IDENTITY.name,
              address: STORE_IDENTITY.address,
              openingHours: STORE_IDENTITY.openingHoursHuman,
              telephone: STORE_IDENTITY.telephone,
              email: STORE_IDENTITY.email,
              freeShippingThresholdInr: STORE_IDENTITY.freeShippingThresholdInr,
            }),
          },
        ],
      }),
    },
    {
      name: "navigate_store",
      description:
        "Navigate the storefront to a specific category, brand, product, search, about-us, or contact page.",
      inputSchema: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Internal storefront path starting with / (e.g. '/shop', '/about-us', '/contact', '/search?q=lipstick')",
          },
        },
        required: ["path"],
      },
      annotations: { readOnlyHint: true },
      execute: async (args) => {
        const target = safeReturnPath(args.path, "/")
        navigate(target)
        return {
          content: [{ type: "text", text: `Navigated to ${target}` }],
        }
      },
    },
  ]
}

export function WebMcpProvider() {
  const router = useRouter()

  useEffect(() => {
    const modelContext = (navigator as Navigator & { modelContext?: NavigatorModelContext })
      ?.modelContext
    if (!modelContext?.registerTool) return

    const controller = new AbortController()
    const tools = buildStorefrontWebMcpTools((path) => router.push(path))
    const registered: string[] = []

    for (const tool of tools) {
      try {
        modelContext.registerTool(tool, { signal: controller.signal })
        registered.push(tool.name)
      } catch {
        // Ignore duplicate tool registrations across soft navigations
      }
    }

    return () => {
      controller.abort()
      for (const name of registered) {
        try {
          modelContext.unregisterTool?.(name)
        } catch {
          // Ignore browsers relying solely on AbortSignal cleanup
        }
      }
    }
  }, [router])

  return null
}
