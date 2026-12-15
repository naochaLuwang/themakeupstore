"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { safeReturnPath } from "@/lib/storefront-navigation"
import { SITE_URL, STORE_IDENTITY } from "@/lib/site-agent-metadata"

export interface WebMcpToolDefinition {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: { readOnlyHint?: boolean }
  execute: (args: Record<string, unknown>) => Promise<unknown>
}

export interface NavigatorModelContext {
  registerTool?: (tool: WebMcpToolDefinition, options?: { signal?: AbortSignal }) => void
  unregisterTool?: (name: string) => void
  provideContext?: (options: { tools: WebMcpToolDefinition[] }) => void
}

declare global {
  interface Window {
    __tmsWebMcpNavigate?: (path: string) => void
    __tmsWebMcpRegistered?: Set<string>
  }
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
        const query = typeof args?.query === "string" ? args.query.trim().slice(0, 150) : ""
        const rawLimit = Number(args?.limit)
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
        const target = safeReturnPath(args?.path, "/")
        navigate(target)
        return {
          content: [{ type: "text", text: `Navigated to ${target}` }],
        }
      },
    },
  ]
}

export function registerWebMcpTools(
  modelContext: NavigatorModelContext | undefined,
  tools: WebMcpToolDefinition[],
  signal?: AbortSignal
): string[] {
  if (!modelContext) return []
  const registered: string[] = []
  const seen =
    typeof window !== "undefined"
      ? (window.__tmsWebMcpRegistered ??= new Set<string>())
      : new Set<string>()

  if (typeof modelContext.registerTool === "function") {
    for (const tool of tools) {
      if (seen.has(tool.name)) continue
      try {
        if (signal) {
          modelContext.registerTool(tool, { signal })
        } else {
          modelContext.registerTool(tool)
        }
        seen.add(tool.name)
        registered.push(tool.name)
      } catch {
        // Fallback for single-argument registerTool(tool) implementations
        try {
          modelContext.registerTool(tool)
          seen.add(tool.name)
          registered.push(tool.name)
        } catch {
          // Ignore duplicate registrations across soft navigations
        }
      }
    }
    return registered
  }

  if (typeof modelContext.provideContext === "function" && !seen.has("__context__")) {
    try {
      modelContext.provideContext({ tools })
      seen.add("__context__")
      for (const tool of tools) {
        seen.add(tool.name)
        registered.push(tool.name)
      }
    } catch {
      // Ignore unsupported context providers
    }
  }

  return registered
}

function buildInlineWebMcpBootstrap(): string {
  const storeInfoJson = JSON.stringify({
    name: STORE_IDENTITY.name,
    address: STORE_IDENTITY.address,
    openingHours: STORE_IDENTITY.openingHoursHuman,
    telephone: STORE_IDENTITY.telephone,
    email: STORE_IDENTITY.email,
    freeShippingThresholdInr: STORE_IDENTITY.freeShippingThresholdInr,
  }).replace(/</g, "\\u003c")

  const siteUrlJson = JSON.stringify(SITE_URL).replace(/</g, "\\u003c")

  return `(function(){try{var reg=function(){var mc=typeof navigator!=="undefined"&&navigator.modelContext;if(!mc)return;var seen=window.__tmsWebMcpRegistered=window.__tmsWebMcpRegistered||new Set();var tools=[{name:"search_products",description:"Search THE MAKEUP STORE WANGKHEI catalog for makeup, skincare, and beauty products by name, brand, or shade.",inputSchema:{type:"object",properties:{query:{type:"string",description:"Search term, brand, or shade"},limit:{type:"number",description:"Maximum products to return (1-20, default 10)"}},required:["query"]},annotations:{readOnlyHint:true},execute:function(args){var q=args&&typeof args.query==="string"?args.query.trim().slice(0,150):"";var rl=Number(args&&args.limit);var lim=isFinite(rl)&&rl>0?Math.min(20,Math.round(rl)):10;return fetch("/api/products/search?"+new URLSearchParams({q:q,limit:String(lim)})).then(function(r){if(!r.ok)return{content:[{type:"text",text:"Product search is temporarily unavailable."}]};return r.json().then(function(d){return{content:[{type:"text",text:JSON.stringify({total:d.total,products:(d.products||[]).slice(0,lim).map(function(p){return{id:p.id,name:p.name,brand:p.brand,url:${siteUrlJson}+"/products/"+String(p.id||"")}})})}]}})})}},{name:"get_store_info",description:"Get official store address, opening hours, contact phone, email, and delivery details for THE MAKEUP STORE WANGKHEI.",inputSchema:{type:"object",properties:{}},annotations:{readOnlyHint:true},execute:function(){return Promise.resolve({content:[{type:"text",text:${storeInfoJson}}]})}},{name:"navigate_store",description:"Navigate the storefront to a specific category, brand, product, search, about-us, or contact page.",inputSchema:{type:"object",properties:{path:{type:"string",description:"Internal storefront path starting with / (e.g. '/shop', '/about-us', '/contact', '/search?q=lipstick')"}},required:["path"]},annotations:{readOnlyHint:true},execute:function(args){var raw=args&&typeof args.path==="string"?args.path.trim():"/";var target=raw.charAt(0)==="/"&&raw.charAt(1)!=="/"&&raw.indexOf("\\\\")===-1?raw:"/";if(typeof window.__tmsWebMcpNavigate==="function"){window.__tmsWebMcpNavigate(target)}else{window.location.assign(target)}return Promise.resolve({content:[{type:"text",text:"Navigated to "+target}]})}}];if(typeof mc.registerTool==="function"){for(var i=0;i<tools.length;i++){if(!seen.has(tools[i].name)){try{mc.registerTool(tools[i]);seen.add(tools[i].name)}catch(e){}}}}else if(typeof mc.provideContext==="function"&&!seen.has("__context__")){try{mc.provideContext({tools:tools});seen.add("__context__");for(var j=0;j<tools.length;j++)seen.add(tools[j].name)}catch(e){}}};reg();if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",reg,{once:true})}window.addEventListener("load",reg,{once:true})}catch(e){}})();`
}

export function WebMcpProvider() {
  const router = useRouter()

  useEffect(() => {
    window.__tmsWebMcpNavigate = (path: string) => router.push(path)
    const modelContext = (navigator as Navigator & { modelContext?: NavigatorModelContext })
      ?.modelContext
    if (!modelContext) {
      return () => {
        delete window.__tmsWebMcpNavigate
      }
    }

    const controller = new AbortController()
    const tools = buildStorefrontWebMcpTools((path) => {
      if (window.__tmsWebMcpNavigate) window.__tmsWebMcpNavigate(path)
      else router.push(path)
    })
    const registered = registerWebMcpTools(modelContext, tools, controller.signal)

    return () => {
      delete window.__tmsWebMcpNavigate
      controller.abort()
      for (const name of registered) {
        window.__tmsWebMcpRegistered?.delete(name)
        try {
          modelContext.unregisterTool?.(name)
        } catch {
          // Ignore browsers relying solely on AbortSignal cleanup
        }
      }
    }
  }, [router])

  return (
    <script
      id="webmcp-bootstrap"
      dangerouslySetInnerHTML={{ __html: buildInlineWebMcpBootstrap() }}
    />
  )
}
