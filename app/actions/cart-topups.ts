'use server'

import { createClient } from '@/utils/supabase/server'

export async function getCartTopUpCandidates() {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('products')
      .select('id, name, slug, base_price, thumbnail_url, brand, category_id, tag, discount_type, discount_value, has_variants, status, product_categories(category_id), product_variants(id, price, stock, discount_type, discount_value, hex_code, title, image_url)')
      .eq('status', 'active')
      .lte('base_price', 1499)
      .order('base_price', { ascending: true })
      .limit(80)

    if (error) return []
    return data || []
  } catch {
    return []
  }
}
