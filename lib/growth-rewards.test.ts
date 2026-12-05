// @vitest-environment node
import { expect, it } from 'vitest'
import {
  detectStorePlatform,
  generatePersonalWelcomeCode,
  isEligibleNewSignup,
  normalizeReferralCode,
  summarizeReferrals,
} from './growth-rewards'

it('normalizes referral codes and generates unambiguous personal welcome codes', () => {
  expect(normalizeReferralCode('  tmw-9a2k ')).toBe('TMW9A2K')
  expect(normalizeReferralCode('ab')).toBeNull()
  expect(normalizeReferralCode('')).toBeNull()

  const code = generatePersonalWelcomeCode(new Uint8Array([0, 1, 2, 3, 4, 5]))
  expect(code).toMatch(/^WELCOME[A-Z2-9]{6}$/)
})

it('only treats fresh accounts with zero prior orders as eligible for signup rewards', () => {
  const now = Date.parse('2026-12-05T12:00:00Z')
  expect(isEligibleNewSignup('2026-12-05T10:00:00Z', 0, now)).toBe(true)
  expect(isEligibleNewSignup('2026-12-05T10:00:00Z', 1, now)).toBe(false)
  expect(isEligibleNewSignup('2026-12-01T00:00:00Z', 0, now)).toBe(false)
  expect(isEligibleNewSignup(null, 0, now)).toBe(false)
})

it('detects iOS including iPadOS desktop UA and summarizes referral rewards', () => {
  expect(detectStorePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'iPhone', 0)).toBe('ios')
  expect(detectStorePlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe('ios')
  expect(detectStorePlatform('Mozilla/5.0 (Linux; Android 15)', 'Linux armv8l', 0)).toBe('android')

  expect(
    summarizeReferrals([
      { status: 'pending', referrer_coins: 100 },
      { status: 'rewarded', referrer_coins: 100 },
      { status: 'rewarded', referrer_coins: 150 },
      { status: 'cancelled', referrer_coins: 100 },
    ])
  ).toEqual({
    invitedCount: 4,
    pendingCount: 1,
    rewardedCount: 2,
    coinsEarned: 250,
  })
})
