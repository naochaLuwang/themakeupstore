import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

export function isTmsIntegrationEnabled(): boolean {
  const flag =
    process.env.TMS_INVENTORY_INTEGRATION_ENABLED ??
    process.env.TMS_INTEGRATION_ENABLED;
  return (
    flag === 'true' &&
    Boolean(process.env.TMS_INVENTORY_URL?.trim()) &&
    Boolean(process.env.TMS_INTEGRATION_SECRET?.trim())
  )
}

function signaturePayload(input: {
  timestamp: string
  nonce: string
  method: string
  pathname: string
  body: string
}): string {
  const bodyHash = createHash('sha256').update(input.body).digest('hex')
  return [
    input.timestamp,
    input.nonce,
    input.method.toUpperCase(),
    input.pathname,
    bodyHash,
  ].join('\n')
}

export function signTmsRequest(input: {
  secret: string
  method: string
  pathname: string
  body: string
}) {
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const nonce = randomUUID()
  const payload = signaturePayload({
    timestamp,
    nonce,
    method: input.method,
    pathname: input.pathname,
    body: input.body,
  })
  const signature = createHmac('sha256', input.secret).update(payload).digest('hex')
  return {
    'content-type': 'application/json',
    'x-tms-timestamp': timestamp,
    'x-tms-nonce': nonce,
    'x-tms-signature': signature,
  }
}

export function verifyTmsInboundSignature(
  request: Request,
  rawBody: string,
  maxSkewSeconds = 300
): boolean {
  const secret = process.env.TMS_INTEGRATION_SECRET?.trim()
  if (!secret) return false

  const timestamp = request.headers.get('x-tms-timestamp') ?? ''
  const nonce = request.headers.get('x-tms-nonce') ?? ''
  const providedSig = request.headers.get('x-tms-signature') ?? ''
  if (!timestamp || !nonce || !providedSig) return false

  const tsNum = Number(timestamp)
  const nowSec = Math.floor(Date.now() / 1000)
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > maxSkewSeconds) {
    return false
  }

  const pathname = new URL(request.url).pathname
  const expectedPayload = signaturePayload({
    timestamp,
    nonce,
    method: request.method,
    pathname,
    body: rawBody,
  })
  const expectedSig = createHmac('sha256', secret).update(expectedPayload).digest('hex')

  const a = Buffer.from(providedSig)
  const b = Buffer.from(expectedSig)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function getTmsManagedVariantIds(
  supabase: SupabaseClient,
  variantIds: string[]
): Promise<Set<string>> {
  if (!isTmsIntegrationEnabled() || variantIds.length === 0) {
    return new Set()
  }
  const uniqueIds = [...new Set(variantIds.filter(Boolean))]
  if (uniqueIds.length === 0) return new Set()

  const { data, error } = await supabase
    .from('product_variants')
    .select('id, inventory_owner')
    .in('id', uniqueIds)
    .eq('inventory_owner', 'tms')

  if (error) {
    throw new Error(`Could not verify TMS inventory ownership: ${error.message}`)
  }
  return new Set((data ?? []).map((row: { id: string }) => row.id))
}

export type TmsHoldLine = {
  externalVariantId: string
  qty: number
}

export function buildTmsHoldLines(
  items: { variantId?: string | null; quantity?: number }[],
  tmsVariantIds: Set<string>
): TmsHoldLine[] {
  const byVariant = new Map<string, number>()
  for (const item of items) {
    const id = item.variantId ?? ''
    if (!id || !tmsVariantIds.has(id)) continue
    const qty = Math.max(0, Math.floor(Number(item.quantity ?? 0)))
    if (qty <= 0) continue
    byVariant.set(id, (byVariant.get(id) ?? 0) + qty)
  }
  return Array.from(byVariant.entries()).map(([externalVariantId, qty]) => ({
    externalVariantId,
    qty,
  }))
}

async function callTmsEndpoint<T>(pathname: string, payload: unknown): Promise<T> {
  const base = process.env.TMS_INVENTORY_URL?.replace(/\/+$/, '')
  const secret = process.env.TMS_INTEGRATION_SECRET?.trim()
  if (!base || !secret) {
    throw new Error('TMS inventory integration is not configured.')
  }
  const body = JSON.stringify(payload)
  const response = await fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: signTmsRequest({
      secret,
      method: 'POST',
      pathname,
      body,
    }),
    body,
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  })
  const json = (await response.json().catch(() => null)) as {
    data?: T
    error?: { message?: string } | string
    message?: string
  } | null
  if (!response.ok) {
    const errMsg =
      (typeof json?.error === 'object' ? json?.error?.message : json?.error) ||
      json?.message ||
      `TMS request failed (${response.status})`
    throw new Error(errMsg)
  }
  return (json?.data ?? json) as T
}

export async function reserveOnlineHold(input: {
  externalOrderId: string
  lines: TmsHoldLine[]
  ttlMinutes?: number
  idempotencyKey?: string
}) {
  return callTmsEndpoint('/api/v1/integrations/online-orders/reserve', input)
}

export async function commitOnlineHold(input: {
  externalOrderId: string
  paymentReference?: string
  idempotencyKey?: string
}) {
  return callTmsEndpoint('/api/v1/integrations/online-orders/commit', input)
}

export async function bindOnlineHold(input: {
  externalOrderId: string
  websiteOrderId: string
  idempotencyKey?: string
}) {
  return callTmsEndpoint('/api/v1/integrations/online-orders/bind', input)
}

export async function consumeOnlineHold(input: {
  externalOrderId: string
  reason?: string
  idempotencyKey?: string
}) {
  return callTmsEndpoint('/api/v1/integrations/online-orders/consume', input)
}

export async function releaseOnlineHold(input: {
  externalOrderId: string
  idempotencyKey?: string
}): Promise<{ status?: string; hold_id?: string }> {
  return callTmsEndpoint('/api/v1/integrations/online-orders/release', input)
}

export async function returnOnlineHold(input: {
  externalOrderId: string
  lines: TmsHoldLine[]
  idempotencyKey: string
}) {
  return callTmsEndpoint('/api/v1/integrations/online-orders/return', input)
}
