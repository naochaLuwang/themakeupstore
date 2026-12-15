import type { SupabaseClient } from '@supabase/supabase-js'
import { notifyBackInStock } from '@/app/actions/back-in-stock-notify'

export type RestockNotifier = (variantId: string) => Promise<unknown>

function uniqueValidIds(ids: Iterable<string | null | undefined>): string[] {
  const seen = new Set<string>()
  for (const raw of ids) {
    const id = typeof raw === 'string' ? raw.trim() : ''
    if (id) seen.add(id)
  }
  return [...seen]
}

async function readVariantStocks(
  db: SupabaseClient,
  variantIds: string[]
): Promise<Array<{ id: string; stock: number | null }>> {
  if (variantIds.length === 0 || typeof db?.from !== 'function') return []
  try {
    const query = db.from('product_variants') as unknown as {
      select?: (cols: string) => {
        in: (col: string, vals: string[]) => PromiseLike<{ data: Array<{ id: string; stock: number | null }> | null }>
      }
    }
    if (typeof query?.select !== 'function') return []
    const { data } = await query.select('id, stock').in('id', variantIds)
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

/** Captures variant IDs whose stock is currently 0 or negative before an inventory update. */
export async function getZeroStockVariantIds(
  db: SupabaseClient,
  variantIds: Iterable<string | null | undefined>
): Promise<string[]> {
  const uniqueIds = uniqueValidIds(variantIds)
  const rows = await readVariantStocks(db, uniqueIds)
  return rows.filter((v) => Number(v.stock ?? 0) <= 0).map((v) => v.id)
}

/** Notifies back-in-stock subscribers for any previously out-of-stock variants that now have stock > 0. */
export async function notifyNewlyRestockedVariants(
  db: SupabaseClient,
  previouslyOutOfStockIds: Iterable<string | null | undefined>,
  notifier: RestockNotifier = notifyBackInStock
): Promise<string[]> {
  const uniqueIds = uniqueValidIds(previouslyOutOfStockIds)
  if (uniqueIds.length === 0) return []

  const rows = await readVariantStocks(db, uniqueIds)
  const restockedIds = rows.filter((v) => Number(v.stock ?? 0) > 0).map((v) => v.id)
  if (restockedIds.length === 0) return []

  await Promise.allSettled(
    restockedIds.map((variantId) =>
      Promise.resolve(notifier(variantId)).catch((error) => {
        console.warn('[BackInStock] Auto-notify failed:', { variantId, error })
      })
    )
  )
  return restockedIds
}

/** Detects 0 -> positive transitions immediately after an additive stock delta (e.g., PO receive). */
export async function notifyRestockedAfterIncrements(
  db: SupabaseClient,
  incrementsByVariant: Map<string, number>,
  notifier: RestockNotifier = notifyBackInStock
): Promise<string[]> {
  const positiveIds = [...incrementsByVariant.entries()]
    .filter(([id, added]) => Boolean(id) && Number.isFinite(added) && added > 0)
    .map(([id]) => id)
  if (positiveIds.length === 0) return []

  const rows = await readVariantStocks(db, positiveIds)
  const restockedIds = rows
    .filter((v) => {
      const stockAfter = Number(v.stock ?? 0)
      const added = Number(incrementsByVariant.get(v.id) ?? 0)
      return stockAfter > 0 && stockAfter - added <= 0
    })
    .map((v) => v.id)

  if (restockedIds.length === 0) return []

  await Promise.allSettled(
    restockedIds.map((variantId) =>
      Promise.resolve(notifier(variantId)).catch((error) => {
        console.warn('[BackInStock] Auto-notify failed:', { variantId, error })
      })
    )
  )
  return restockedIds
}
