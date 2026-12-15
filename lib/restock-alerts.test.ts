import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('@/app/actions/back-in-stock-notify', () => ({
  notifyBackInStock: vi.fn().mockResolvedValue({ notified: 1, pushSent: 1, emailSent: 1 }),
}))

import {
  getZeroStockVariantIds,
  notifyNewlyRestockedVariants,
  notifyRestockedAfterIncrements,
} from './restock-alerts'

function makeMockDb(rowsByCall: Array<Array<{ id: string; stock: number | null }>>) {
  let callIndex = 0
  return {
    from: () => ({
      select: () => ({
        in: async () => ({
          data: rowsByCall[callIndex++] ?? [],
        }),
      }),
    }),
  } as unknown as SupabaseClient
}

describe('restock-alerts helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('captures only out-of-stock variant IDs and notifies those now positive', async () => {
    const db = makeMockDb([
      [
        { id: 'v1', stock: 0 },
        { id: 'v2', stock: 4 },
        { id: 'v3', stock: -1 },
      ],
      [
        { id: 'v1', stock: 8 },
        { id: 'v3', stock: 0 },
      ],
    ])
    const notifier = vi.fn().mockResolvedValue(undefined)

    const zeroIds = await getZeroStockVariantIds(db, ['v1', 'v2', 'v3', 'v1', ''])
    expect(zeroIds).toEqual(['v1', 'v3'])

    const notified = await notifyNewlyRestockedVariants(db, zeroIds, notifier)
    expect(notified).toEqual(['v1'])
    expect(notifier).toHaveBeenCalledExactlyOnceWith('v1')
  })

  it('detects 0 -> positive transitions after additive increments (e.g., PO receive)', async () => {
    const db = makeMockDb([
      [
        { id: 'v-was-empty', stock: 5 },
        { id: 'v-already-stocked', stock: 12 },
      ],
    ])
    const notifier = vi.fn().mockResolvedValue(undefined)

    const increments = new Map<string, number>([
      ['v-was-empty', 5],
      ['v-already-stocked', 4],
    ])
    const notified = await notifyRestockedAfterIncrements(db, increments, notifier)
    expect(notified).toEqual(['v-was-empty'])
    expect(notifier).toHaveBeenCalledExactlyOnceWith('v-was-empty')
  })
})
