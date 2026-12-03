import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AddressForm } from './address-form'

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  zonesByPin: vi.fn(),
  allZones: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  single: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))
vi.mock('@/utils/supabase/client', () => ({
  createClient: () => ({
    from: (table: string) => {
      if (table === 'shipping_zones') {
        return {
          select: () => ({
            eq: (_col: string, pin: string) => mocks.zonesByPin(pin),
            order: () => mocks.allZones(),
          }),
        }
      }
      if (table === 'user_addresses') {
        return {
          update: (payload: unknown) => ({
            eq: () => ({
              eq: () => mocks.update(payload),
            }),
          }),
          insert: (payload: unknown) => mocks.insert(payload),
          select: () => ({
            eq: () => ({
              single: mocks.single,
            }),
          }),
        }
      }
      return {}
    },
  }),
}))

let root: Root
let container: HTMLDivElement

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', mocks.fetch)
  mocks.fetch.mockResolvedValue({
    json: async () => [{ Status: 'Success', PostOffice: [{ District: 'Imphal East', State: 'Manipur' }] }],
  })
  mocks.zonesByPin.mockImplementation(async (pin: string) => {
    if (pin === '795001') {
      return { data: [{ pincode: '795001', area_name: 'Thangal Bazar', shipping_methods: [{ id: 'm1', name: 'Standard', price: 50 }] }] }
    }
    if (pin === '795005') {
      return { data: [{ pincode: '795005', area_name: 'Wangkhei', shipping_methods: [{ id: 'm2', name: 'Express', price: 0 }] }] }
    }
    return { data: [] }
  })
  mocks.allZones.mockResolvedValue({
    data: [
      { pincode: '795001', area_name: 'Thangal Bazar', name: 'Imphal West' },
      { pincode: '795005', area_name: 'Wangkhei', name: 'Wangkhei' },
    ],
  })
  mocks.update.mockResolvedValue({ error: null })
  mocks.insert.mockResolvedValue({ error: null })
  mocks.single.mockResolvedValue({
    data: {
      id: 'addr-1',
      full_name: 'Bina Devi',
      phone: '9876543210',
      pincode: '795005',
      street: '12 Wangkhei Road',
      landmark: 'Near Puja Lampak',
      city: 'Imphal East',
      state: 'Manipur',
      is_default: true,
    },
    error: null,
  })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

function setInput(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
  setter.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

function findButton(label: string) {
  return [...container.querySelectorAll('button')].find(b => b.textContent?.includes(label))!
}

it('pre-fills contact details, lets shoppers browse areas without typing pincode, resets shipping on switch, and saves trimmed default address', async () => {
  const onSuccess = vi.fn()
  await act(async () => {
    root.render(
      <AddressForm
        userId="u1"
        defaultValues={{ full_name: '  Bina Devi  ', phone: '+91 9876543210', is_default: true }}
        onSuccess={onSuccess}
      />
    )
  })

  const nameInput = container.querySelector('input[placeholder="Full Name *"]') as HTMLInputElement
  const phoneInput = container.querySelector('input[placeholder="10-digit mobile number *"]') as HTMLInputElement
  expect(nameInput.value).toBe('  Bina Devi  ')
  expect(phoneInput.value).toBe('9876543210')

  await act(async () => setInput(phoneInput, '12345'))
  expect(findButton('Continue')).toBeDisabled()
  expect(container.textContent).toContain('Enter a valid 10-digit mobile number')

  await act(async () => setInput(phoneInput, '9876543210'))
  expect(findButton('Continue')).toBeEnabled()
  await act(async () => findButton('Continue').click())

  expect(container.querySelector('#address-pincode')).toBeNull()
  expect(container.textContent).toContain('Imphal West')
  expect(container.textContent).toContain('795001')
  expect(container.textContent).toContain('Wangkhei')
  expect(container.textContent).toContain('795005')

  await act(async () => findButton('Imphal West').click())
  expect(container.textContent).toContain('Standard')

  await act(async () => findButton('Change').click())
  const searchInput = container.querySelector('input[placeholder="Search pincode or area..."]') as HTMLInputElement
  await act(async () => setInput(searchInput, 'Wangkhei'))
  expect(container.textContent).not.toContain('Imphal West')
  await act(async () => findButton('Wangkhei').click())

  expect(container.textContent).toContain('Express')
  expect(container.textContent).toContain('FREE')
  expect(findButton('Continue')).toBeEnabled()
  await act(async () => findButton('Continue').click())

  const streetInput = container.querySelector('textarea') as HTMLTextAreaElement
  const landmarkInput = container.querySelector('input[placeholder*="Nearby Landmark"]') as HTMLInputElement
  const cityInput = container.querySelector('input[placeholder="City *"]') as HTMLInputElement
  const stateInput = container.querySelector('input[placeholder="State *"]') as HTMLInputElement
  expect(cityInput.value).toBe('Imphal East')
  expect(stateInput.value).toBe('Manipur')
  await act(async () => {
    setInput(streetInput, '  12 Wangkhei Road  ')
    setInput(landmarkInput, '  Near Puja Lampak  ')
  })

  await act(async () => findButton('Save Address').click())

  expect(mocks.update).toHaveBeenCalledWith({ is_default: false })
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({
    user_id: 'u1',
    full_name: 'Bina Devi',
    phone: '9876543210',
    pincode: '795005',
    shipping_method_id: 'm2',
    street: '12 Wangkhei Road',
    landmark: 'Near Puja Lampak',
    city: 'Imphal East',
    state: 'Manipur',
    is_default: true,
  }))
  expect(onSuccess).toHaveBeenCalledOnce()
})
it('keeps Imphal and Manipur prefilled when postal lookup returns no district or fails', async () => {
  mocks.fetch.mockRejectedValueOnce(new Error('offline'))
  await act(async () => {
    root.render(<AddressForm userId="u1" defaultValues={{ full_name: 'Bina Devi', phone: '9876543210' }} />)
  })
  await act(async () => findButton('Continue').click())
  await act(async () => findButton('Wangkhei').click())
  await act(async () => findButton('Continue').click())

  const cityInput = container.querySelector('input[placeholder="City *"]') as HTMLInputElement
  const stateInput = container.querySelector('input[placeholder="State *"]') as HTMLInputElement
  expect(cityInput.value).toBe('Imphal')
  expect(stateInput.value).toBe('Manipur')
})
