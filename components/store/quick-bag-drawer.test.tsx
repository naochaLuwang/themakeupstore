import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QuickBagDrawer } from './quick-bag-drawer'
import { useCart, type CartItem } from '@/components/store/use-cart'
import { GUEST_WISHLIST_STORAGE_KEY, GUEST_WISHLIST_VARIANTS_KEY } from '@/lib/guest-wishlist'

const mocks = vi.hoisted(() => ({
  pathname: '/',
  prefetch: vi.fn(),
  getUser: vi.fn(),
  wishlistLookup: vi.fn(),
  wishlistInsert: vi.fn(),
  invalidateCache: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname, useRouter: () => ({ prefetch: mocks.prefetch }) }))
// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image', () => ({ default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} /> }))
vi.mock('next/link', () => ({ default: ({ href, children, onClick }: { href: string; children: ReactNode; onClick?: () => void }) => <a href={href} onClick={onClick}>{children}</a> }))
vi.mock('@/components/ui/sheet', () => ({
  Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? <div role="dialog">{children}</div> : null),
  SheetContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SheetHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SheetTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
  SheetDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}))
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))
vi.mock('@/lib/product-card-batch', () => ({ invalidateWishlistBatchCache: mocks.invalidateCache }))
vi.mock('@/utils/supabase/client', () => ({
  createClient: () => ({
    auth: { getUser: mocks.getUser },
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.wishlistLookup }) }) }),
      insert: mocks.wishlistInsert,
    }),
  }),
}))

const sampleItem: CartItem = {
  id: '11111111-1111-4111-8111-111111111111',
  productId: '11111111-1111-4111-8111-111111111111',
  variantId: '22222222-2222-4222-8222-222222222222',
  categoryId: 'cat-1',
  name: 'Soft Matte Lip Cream',
  variantTitle: 'Velvet Rose',
  price: 1200,
  mrp: 1500,
  originalPrice: 1500,
  image: '/lip.jpg',
  quantity: 1,
  stock: 5,
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.clear()
  mocks.pathname = '/'
  mocks.prefetch.mockReset()
  mocks.getUser.mockReset().mockResolvedValue({ data: { user: null } })
  mocks.wishlistLookup.mockReset().mockResolvedValue({ data: null, error: null })
  mocks.wishlistInsert.mockReset().mockResolvedValue({ error: null })
  mocks.invalidateCache.mockReset()
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
  useCart.getState().clearCart()
  useCart.setState({ items: [{ ...sampleItem }], drawerOpen: false })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('QuickBagDrawer', () => {
  it('shows free delivery progress and updates quantity cleanly', async () => {
    await act(async () => root.render(<QuickBagDrawer />))
    expect(container.querySelector('[role="dialog"]')).toBeNull()

    await act(async () => {
      useCart.getState().openDrawer()
    })

    const dialog = container.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('Your Bag (1)')
    expect(dialog.textContent).toContain('Add ₹1,800 more for free delivery')

    const plusBtn = dialog.querySelector(`button[aria-label="Increase quantity for ${sampleItem.name}"]`) as HTMLButtonElement
    await act(async () => { plusBtn.click() })
    await act(async () => { plusBtn.click() })

    expect(useCart.getState().items[0].quantity).toBe(3)
    expect(dialog.textContent).toContain("You've unlocked FREE delivery!")
  })

  it('saves guest items to wishlist with their selected variant and removes them from the bag', async () => {
    await act(async () => root.render(<QuickBagDrawer />))
    await act(async () => {
      useCart.getState().openDrawer()
    })

    const saveBtn = container.querySelector(`button[aria-label="Save ${sampleItem.name} for later"]`) as HTMLButtonElement
    await act(async () => {
      saveBtn.click()
      await Promise.resolve()
    })

    expect(useCart.getState().items).toHaveLength(0)
    expect(JSON.parse(localStorage.getItem(GUEST_WISHLIST_STORAGE_KEY) || '[]')).toContain(sampleItem.productId)
    expect(JSON.parse(localStorage.getItem(GUEST_WISHLIST_VARIANTS_KEY) || '{}')[sampleItem.productId]).toBe(sampleItem.variantId)
  })

  it('suggests in-stock shipping-gap add-ons when below free delivery threshold', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        products: [
          {
            id: 'up-1',
            name: 'Hydrating Sheet Mask',
            brand: 'Garnier',
            category_id: 'cat-2',
            thumbnail_url: '/mask.jpg',
            effectivePrice: 199,
            product_variants: [{ id: 'uv-1', title: 'Default', price: 199, stock: 6 }],
          },
        ],
      }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    await act(async () => {
      root.render(<QuickBagDrawer />)
    })
    await act(async () => {
      useCart.getState().openDrawer()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(fetchMock).toHaveBeenCalledWith('/api/products/search?mode=browse&stock=in&sort=price_asc&limit=30')

    const upsell = container.querySelector('[data-shipping-upsells]')!
    expect(upsell).toBeTruthy()
    expect(upsell.textContent).toContain('Hydrating Sheet Mask')

    const addBtn = upsell.querySelector('button[aria-label="Add Hydrating Sheet Mask to bag"]') as HTMLButtonElement
    await act(async () => {
      addBtn.click()
    })

    expect(useCart.getState().items.some((i) => i.productId === 'up-1')).toBe(true)
  })

  it('shows active Free Gift and BXGY progress bars and unlocked callouts inside the bag drawer', async () => {
    await act(async () => root.render(<QuickBagDrawer />))
    await act(async () => {
      useCart.setState({
        drawerOpen: true,
        giftProgress: [
          {
            ruleId: 'gift-1',
            ruleName: 'Free Pouch',
            giftProductName: 'Silk Makeup Pouch',
            giftProductImage: '/pouch.jpg',
            qualifies: false,
            qualifyingVariantIds: [sampleItem.variantId],
            qualifyingLabel: 'Sitewide',
            currentQty: 1,
            neededQty: 0,
            currentSubtotal: 1200,
            neededAmount: 300,
            triggerType: 'min_spend',
          },
        ],
        bxgyProgress: [
          {
            ruleId: 'bxgy-1',
            ruleName: 'Buy 2 Get 1 Free',
            qualifies: false,
            qualifyingVariantIds: [sampleItem.variantId],
            qualifyingLabel: 'Lip Creams',
            getLabel: 'Lip Cream',
            getImage: '/lip.jpg',
            currentQty: 1,
            neededQty: 2,
            buyQuantity: 2,
            getType: 'free',
          },
        ],
      })
    })

    const offerBox = container.querySelector('[data-offer-progress]')!
    expect(offerBox).toBeTruthy()
    expect(offerBox.textContent).toContain('Add ₹300 more for your Free Gift (Silk Makeup Pouch)')
    expect(offerBox.textContent).toContain('Add 2 more to unlock Buy 2 Get 1 Free')
    expect(offerBox.textContent).toContain('1/3')

    await act(async () => {
      useCart.setState({
        giftProgress: [
          {
            ruleId: 'gift-1',
            ruleName: 'Free Pouch',
            giftProductName: 'Silk Makeup Pouch',
            giftProductImage: '/pouch.jpg',
            qualifies: true,
            qualifyingVariantIds: [sampleItem.variantId],
            qualifyingLabel: 'Sitewide',
            currentQty: 1,
            neededQty: 0,
            currentSubtotal: 1500,
            neededAmount: 0,
            triggerType: 'min_spend',
          },
        ],
        bxgyProgress: [
          {
            ruleId: 'bxgy-1',
            ruleName: 'Buy 2 Get 1 Free',
            qualifies: true,
            freeQtyApplied: 1,
            qualifyingVariantIds: [sampleItem.variantId],
            qualifyingLabel: 'Lip Creams',
            getLabel: 'Lip Cream',
            getImage: '/lip.jpg',
            currentQty: 3,
            neededQty: 0,
            buyQuantity: 2,
            getType: 'free',
          },
        ],
      })
    })

    expect(offerBox.textContent).toContain('Unlocked Free Gift: Silk Makeup Pouch')
    expect(offerBox.textContent).toContain('Buy 2 Get 1 Free: 1 free applied')
  })

  it('shows store pickup countdown when bag has items and routine builder CTA when empty', async () => {
    await act(async () => {
      root.render(<QuickBagDrawer />)
    })
    await act(async () => {
      useCart.getState().openDrawer()
    })

    const dialog = container.querySelector('[role="dialog"]')!
    expect(dialog.querySelector('[data-dispatch-cutoff="pickup"]')).toBeTruthy()

    await act(async () => {
      useCart.getState().clearCart()
    })

    const routineLink = dialog.querySelector('a[href="/routine-builder"]')
    expect(routineLink).toBeTruthy()
    expect(routineLink?.textContent).toContain('3-Step Routine')
  })

  it('prefetches /checkout when opened', async () => {
    await act(async () => {
      root.render(<QuickBagDrawer />)
    })
    expect(mocks.prefetch).not.toHaveBeenCalled()

    await act(async () => {
      useCart.getState().openDrawer()
    })
    expect(mocks.prefetch).toHaveBeenCalledWith('/checkout')
  })
})
