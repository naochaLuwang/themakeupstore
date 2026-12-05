import { expect, it } from 'vitest'
import { pickTopUpMinis, topUpShelfSubtitle } from './cart-topups'

it('selects in-stock products priced at or below ₹299 excluding items already in cart', () => {
  const products = [
    { id: 'in-cart', name: 'In Cart Mask', base_price: 99, status: 'active', product_variants: [{ id: 'v0', price: 99, stock: 5 }] },
    { id: 'oos', name: 'Sold Out Mini', base_price: 150, status: 'active', product_variants: [{ id: 'v1', price: 150, stock: 0 }] },
    { id: 'expensive', name: 'Full Serum', base_price: 599, status: 'active', product_variants: [{ id: 'v2', price: 599, stock: 4 }] },
    { id: 'lip', name: 'Lip Balm', base_price: 199, status: 'active', product_variants: [{ id: 'v3', price: 199, stock: 3 }] },
    { id: 'mask', name: 'Sheet Mask Mini', base_price: 149, status: 'active', product_variants: [{ id: 'v4', price: 149, stock: 10 }] },
  ]

  const picked = pickTopUpMinis(products, new Set(['in-cart']))
  expect(picked.map((p) => p.product.id)).toEqual(['mask', 'lip'])
  expect(picked[0].salePrice).toBe(149)
})

it('generates threshold-aware subtitles for welcome offer and free shipping gaps', () => {
  expect(topUpShelfSubtitle(800, 999)).toContain('₹199 more to unlock ₹200 Welcome Off')
  expect(topUpShelfSubtitle(1800, null)).toContain('₹1,200 more for FREE Delivery')
  expect(topUpShelfSubtitle(3200, null)).toBe('Travel-size minis & everyday picks')
})
