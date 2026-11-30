// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { GET } from './route'

const mocks = vi.hoisted(() => ({ verifyOtp: vi.fn(), exchange: vi.fn() }))

vi.mock('@/utils/supabase/server', () => ({
    createClient: async () => ({ auth: { verifyOtp: mocks.verifyOtp, exchangeCodeForSession: mocks.exchange } }),
}))

beforeEach(() => {
    vi.clearAllMocks()
    mocks.verifyOtp.mockResolvedValue({ error: null })
    mocks.exchange.mockResolvedValue({ error: null })
})

it('verifies a recovery token and redirects to the password form', async () => {
    const response = await GET(new Request('https://store.test/auth/confirm?token_hash=secret&type=recovery&next=%2Freset-password'))

    expect(response.headers.get('location')).toBe('https://store.test/reset-password')
    expect(mocks.verifyOtp).toHaveBeenCalledWith({ type: 'recovery', token_hash: 'secret' })
})

it('supports code-based recovery links and rejects external destinations', async () => {
    const response = await GET(new Request('https://store.test/auth/confirm?code=secret&next=https%3A%2F%2Fevil.test'))

    expect(response.headers.get('location')).toBe('https://store.test/reset-password')
    expect(mocks.exchange).toHaveBeenCalledWith('secret')
})

it('returns to login when the recovery token is invalid', async () => {
    mocks.verifyOtp.mockResolvedValue({ error: { message: 'expired' } })

    const response = await GET(new Request('https://store.test/auth/confirm?token_hash=expired&type=recovery'))

    expect(response.headers.get('location')).toBe('https://store.test/login?error=auth-recovery-failed')
})
