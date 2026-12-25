import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { verifyTmsInboundSignature } from '@/lib/tms-inventory'

type StockUpdateItem = {
  externalVariantId?: unknown
  qty?: unknown
}

export async function POST(request: Request) {
  const rawBody = await request.text()
  if (!verifyTmsInboundSignature(request, rawBody)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let parsed: { items?: StockUpdateItem[] } | null = null
  try {
    parsed = JSON.parse(rawBody) as { items?: StockUpdateItem[] }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const items = Array.isArray(parsed?.items) ? parsed.items : []
  const db = await createAdminClient()
  let updated = 0

  for (const item of items) {
    const id = typeof item.externalVariantId === 'string' ? item.externalVariantId.trim() : ''
    const qty = Number(item.qty)
    if (!id || !Number.isInteger(qty) || qty < 0) continue

    const { error, count } = await db
      .from('product_variants')
      .update({ stock: qty }, { count: 'exact' })
      .eq('id', id)
      .eq('inventory_owner', 'tms')

    if (!error && (count ?? 0) > 0) {
      updated += 1
    }
  }

  return NextResponse.json({ data: { updated } })
}
