import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  adminAnswerProductQuestion,
  adminDeleteProductQuestion,
  adminToggleQuestionPublish,
} from './actions'

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  updateEqSelectMaybeSingle: vi.fn(),
  lookupEqMaybeSingle: vi.fn(),
  deleteEq: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock('@/lib/admin', () => ({ requireAdmin: mocks.requireAdmin }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: async () => ({
    from: () => ({
      update: () => ({
        eq: () => ({
          select: () => ({
            maybeSingle: mocks.updateEqSelectMaybeSingle,
          }),
        }),
      }),
      select: () => ({
        eq: () => ({
          maybeSingle: mocks.lookupEqMaybeSingle,
        }),
      }),
      delete: () => ({
        eq: mocks.deleteEq,
      }),
    }),
  }),
}))

const Q_ID = '11111111-1111-4111-8111-111111111111'
const P_ID = '22222222-2222-4222-8222-222222222222'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAdmin.mockResolvedValue({ user: { id: 'admin-1' } })
})

describe('admin/qa actions', () => {
  it('saves an official staff reply and revalidates admin + product routes', async () => {
    mocks.updateEqSelectMaybeSingle.mockResolvedValue({
      data: {
        id: Q_ID,
        product_id: P_ID,
        answer: 'Yes, suitable for humid weather and matte finish.',
        answered_by: 'The Makeup Store Specialist',
        answered_at: '2026-12-06T12:00:00.000Z',
        is_official: true,
        is_published: true,
      },
      error: null,
    })

    const res = await adminAnswerProductQuestion({
      questionId: Q_ID,
      answer: '   Yes, suitable for humid weather and matte finish.   ',
    })

    expect(res.ok).toBe(true)
    expect(mocks.requireAdmin).toHaveBeenCalledOnce()
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/qa')
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/products/${P_ID}`)
  })

  it('rejects short answers without touching the database', async () => {
    const res = await adminAnswerProductQuestion({
      questionId: Q_ID,
      answer: 'Yes',
    })
    expect(res.ok).toBe(false)
    expect(mocks.updateEqSelectMaybeSingle).not.toHaveBeenCalled()
  })

  it('toggles question publish state cleanly', async () => {
    mocks.updateEqSelectMaybeSingle.mockResolvedValue({
      data: { id: Q_ID, product_id: P_ID, is_published: false },
      error: null,
    })

    const res = await adminToggleQuestionPublish({ questionId: Q_ID, isPublished: false })
    expect(res).toEqual({ ok: true, isPublished: false })
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/products/${P_ID}`)
  })

  it('deletes a question and revalidates the product page', async () => {
    mocks.lookupEqMaybeSingle.mockResolvedValue({ data: { product_id: P_ID }, error: null })
    mocks.deleteEq.mockResolvedValue({ error: null })

    const res = await adminDeleteProductQuestion(Q_ID)
    expect(res).toEqual({ ok: true })
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/qa')
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/products/${P_ID}`)
  })
})
