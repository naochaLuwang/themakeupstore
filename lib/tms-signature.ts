import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export function tmsSignaturePayload(input: {
    timestamp: string
    nonce: string
    method: string
    pathname: string
    body: string
}) {
    const bodyHash = createHash('sha256').update(input.body).digest('hex')
    return [input.timestamp, input.nonce, input.method.toUpperCase(), input.pathname, bodyHash].join('\n')
}

export function signTmsRequestHeaders(input: {
    secret: string
    method: string
    pathname: string
    body: string
    nowMs?: number
    nonce: string
}) {
    const timestamp = Math.floor((input.nowMs ?? Date.now()) / 1000).toString()
    const signature = createHmac('sha256', input.secret)
        .update(tmsSignaturePayload({ timestamp, nonce: input.nonce, method: input.method, pathname: input.pathname, body: input.body }))
        .digest('hex')
    return {
        'content-type': 'application/json',
        'x-tms-timestamp': timestamp,
        'x-tms-nonce': input.nonce,
        'x-tms-signature': signature,
    }
}

export function verifyTmsRequestSignature(input: {
    secret: string
    method: string
    pathname: string
    body: string
    timestamp: string
    nonce: string
    signature: string
    nowMs?: number
}) {
    if (!/^\d{10}$/.test(input.timestamp) || !/^[A-Za-z0-9_-]{16,128}$/.test(input.nonce)) return false
    const nowSeconds = Math.floor((input.nowMs ?? Date.now()) / 1000)
    if (Math.abs(nowSeconds - Number(input.timestamp)) > 300) return false
    if (!/^[0-9a-f]{64}$/i.test(input.signature)) return false
    const expected = createHmac('sha256', input.secret)
        .update(tmsSignaturePayload(input))
        .digest('hex')
    const providedBuf = Buffer.from(input.signature, 'hex')
    const expectedBuf = Buffer.from(expected, 'hex')
    return providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf)
}
