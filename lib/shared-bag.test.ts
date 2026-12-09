import { describe, expect, it } from "vitest"
import {
  encodeSharedBagParam,
  MAX_SHARED_BAG_ITEMS,
  MAX_SHARED_BAG_QTY,
  parseSharedBagParam,
} from "./shared-bag"

const ID_A = "11111111-1111-4111-8111-111111111111"
const ID_B = "22222222-2222-4222-8222-222222222222"

describe("shared-bag helpers", () => {
  it("encodes valid variant IDs, merges duplicates, and clamps quantities", () => {
    const encoded = encodeSharedBagParam([
      { variantId: ID_A, quantity: 2 },
      { variantId: "not-a-uuid", quantity: 5 },
      { variantId: ID_A, quantity: 4 },
      { variantId: ID_B, quantity: 99 },
    ])

    expect(encoded).toBe(`${ID_A}:6,${ID_B}:${MAX_SHARED_BAG_QTY}`)
  })

  it("parses valid entries, drops bad UUIDs, and respects item/qty caps", () => {
    const raw = `${ID_A}:2,bad-id:9,${ID_B}:0,${ID_B}:3`
    expect(parseSharedBagParam(raw)).toEqual([
      { variantId: ID_A, quantity: 2 },
      { variantId: ID_B, quantity: 4 },
    ])

    const tooMany = Array.from({ length: MAX_SHARED_BAG_ITEMS + 3 }, (_, idx) => {
      const hex = idx.toString(16).padStart(12, "0")
      return `11111111-1111-4111-8111-${hex}:1`
    }).join(",")

    expect(parseSharedBagParam(tooMany)).toHaveLength(MAX_SHARED_BAG_ITEMS)
  })
})
