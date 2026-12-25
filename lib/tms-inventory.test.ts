import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  buildTmsHoldLines,
  isTmsIntegrationEnabled,
  signTmsRequest,
  verifyTmsInboundSignature,
} from './tms-inventory'

describe('tms-inventory adapter helpers', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env.TMS_INVENTORY_INTEGRATION_ENABLED = 'true'
    process.env.TMS_INVENTORY_URL = 'https://ops.themakeupstorewangkhei.com'
    process.env.TMS_INTEGRATION_SECRET = 'test-secret-key-12345'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('defaults to disabled when flag is not true', () => {
    process.env.TMS_INVENTORY_INTEGRATION_ENABLED = 'false'
    expect(isTmsIntegrationEnabled()).toBe(false)
    process.env.TMS_INVENTORY_INTEGRATION_ENABLED = 'true'
    expect(isTmsIntegrationEnabled()).toBe(true)
  })

  it('signs and verifies inbound HMAC requests and rejects tampered bodies', () => {
    const body = JSON.stringify({ items: [{ externalVariantId: 'v1', qty: 4 }] })
    const headers = signTmsRequest({
      secret: 'test-secret-key-12345',
      method: 'POST',
      pathname: '/api/internal/tms-stock',
      body,
    })

    const req = new Request('https://themakeupstore.in/api/internal/tms-stock', {
      method: 'POST',
      headers,
      body,
    })
    expect(verifyTmsInboundSignature(req, body)).toBe(true)
    expect(verifyTmsInboundSignature(req, '{"items":[]}')).toBe(false)
  })

  it('aggregates hold lines only for TMS-managed variants', () => {
    const tmsIds = new Set(['v-tms-1'])
    const lines = buildTmsHoldLines(
      [
        { variantId: 'v-tms-1', quantity: 2 },
        { variantId: 'v-web-1', quantity: 3 },
        { variantId: 'v-tms-1', quantity: 1 },
      ],
      tmsIds
    )
    expect(lines).toEqual([{ externalVariantId: 'v-tms-1', qty: 3 }])
  })
})
