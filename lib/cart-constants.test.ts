import { describe, expect, it } from "vitest"
import { COD_MAX_MRP_LIMIT, isCodDisabledByMrp } from "./cart-constants"

describe("COD MRP threshold", () => {
  it("allows home delivery COD up to ₹19,999 MRP and disables it above ₹19,999 MRP", () => {
    expect(COD_MAX_MRP_LIMIT).toBe(19999)
    expect(isCodDisabledByMrp({ mrpTotal: 19999, fulfillmentType: "delivery", payableTotal: 19999 })).toBe(false)
    expect(isCodDisabledByMrp({ mrpTotal: 20000, fulfillmentType: "delivery", payableTotal: 12000 })).toBe(true)
  })

  it("keeps Store Pickup Pay at Store and ₹0 fully covered orders enabled above ₹19,999 MRP", () => {
    expect(isCodDisabledByMrp({ mrpTotal: 35000, fulfillmentType: "pickup", payableTotal: 35000 })).toBe(false)
    expect(isCodDisabledByMrp({ mrpTotal: 25000, fulfillmentType: "delivery", payableTotal: 0 })).toBe(false)
  })
})
