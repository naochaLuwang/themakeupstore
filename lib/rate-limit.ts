import { createAdminClient } from "@/utils/supabase/admin"
import { NextResponse } from "next/server"

interface RateLimitConfig {
  windowMs: number
  max: number
}

export interface RateLimitResult {
  success: boolean
  remaining: number
  retryAfterSeconds: number
}

const MAX_KEYS_PER_STORE = 5000
const stores = new Map<string, Map<string, number[]>>()

function getStore(name: string): Map<string, number[]> {
  let store = stores.get(name)
  if (!store) {
    store = new Map()
    stores.set(name, store)
  }
  return store
}

function pruneStore(store: Map<string, number[]>, windowStart: number) {
  for (const [k, timestamps] of store) {
    const valid = timestamps.filter((t) => t > windowStart)
    if (valid.length === 0) store.delete(k)
    else store.set(k, valid)
    if (store.size <= MAX_KEYS_PER_STORE / 2) break
  }
}

export function rateLimit(name: string, config: RateLimitConfig) {
  const store = getStore(name)

  return {
    check(key: string): RateLimitResult {
      const now = Date.now()
      const windowStart = now - config.windowMs

      if (store.size >= MAX_KEYS_PER_STORE) {
        pruneStore(store, windowStart)
      }

      const timestamps = store.get(key) || []
      const valid = timestamps.filter((t) => t > windowStart)

      if (valid.length >= config.max) {
        store.set(key, valid)
        const oldest = valid[0] ?? now
        const retryAfterSeconds = Math.max(1, Math.ceil((oldest + config.windowMs - now) / 1000))
        return { success: false, remaining: 0, retryAfterSeconds }
      }

      valid.push(now)
      store.set(key, valid)
      const remaining = Math.max(0, config.max - valid.length)
      return { success: true, remaining, retryAfterSeconds: 0 }
    },
    reset(key: string) {
      store.delete(key)
    },
  }
}

export function rateLimitDistributed(name: string, config: RateLimitConfig) {
  const local = rateLimit(name, config)
  const windowSeconds = Math.max(1, Math.ceil(config.windowMs / 1000))

  return {
    async check(key: string): Promise<RateLimitResult> {
      const localResult = local.check(key)
      if (!localResult.success) return localResult

      try {
        const db = await createAdminClient()
        const { data, error } = await db.rpc("check_rate_limit", {
          p_key: `${name}:${key}`,
          p_window_seconds: windowSeconds,
          p_max: config.max,
        })
        if (error || !data || typeof data !== "object") {
          return localResult
        }
        const raw = data as {
          allowed?: boolean
          remaining?: number
          retry_after_seconds?: number
        }
        if (typeof raw.allowed !== "boolean") return localResult
        return {
          success: raw.allowed,
          remaining: Number(raw.remaining ?? localResult.remaining),
          retryAfterSeconds: Number(raw.retry_after_seconds ?? 0),
        }
      } catch {
        return localResult
      }
    },
  }
}

export function getTrustedClientIp(source: Request | Headers): string {
  const headers = source instanceof Headers ? source : source.headers
  const candidates = [
    headers.get("x-vercel-forwarded-for"),
    headers.get("cf-connecting-ip"),
    headers.get("x-real-ip"),
    headers.get("x-forwarded-for"),
  ]

  for (const header of candidates) {
    if (!header) continue
    const first = header.split(",")[0]?.trim()
    if (first && /^[0-9a-fA-F:.]{3,64}$/.test(first)) {
      return first
    }
  }
  return "anon"
}

export function tooManyRequestsResponse(
  retryAfterSeconds = 60,
  message = "Too many requests. Please try again shortly."
) {
  const retry = Math.max(1, Math.ceil(retryAfterSeconds))
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: {
        "Retry-After": String(retry),
        "Cache-Control": "no-store",
      },
    }
  )
}
