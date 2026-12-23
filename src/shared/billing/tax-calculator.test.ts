import { describe, expect, it } from "vitest";
import { allocateDiscountLargestRemainder, calculateBillTotals } from "./tax-calculator";

describe("allocateDiscountLargestRemainder", () => {
  it("spreads discount across lines using largest-remainder so shares sum exactly", () => {
    // 3 equal lines of 10000 each (subtotal 30000), discount = 1000
    // Exact share = 333.333... -> [334, 333, 333]
    const shares = allocateDiscountLargestRemainder([10000, 10000, 10000], 1000);
    expect(shares).toEqual([334, 333, 333]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(1000);
  });

  it("handles zero discount and full discount", () => {
    expect(allocateDiscountLargestRemainder([10000, 20000], 0)).toEqual([0, 0]);
    expect(allocateDiscountLargestRemainder([10000, 20000], 30000)).toEqual([10000, 20000]);
  });
});

describe("calculateBillTotals (GST-exclusive, integer half-up per group)", () => {
  it("computes CGST = half-up(taxable * rate / 2) and SGST = CGST per GST group", () => {
    // 10100 paise @ 500 bps (5%): 10100 * 500 / 20000 = 252.5 -> half-up = 253 paise each
    const bill = calculateBillTotals(
      [{ unitPricePaise: 10100, quantity: 1, gstRateBps: 500 }],
      0
    );
    expect(bill).toEqual({
      subtotalPaise: 10100,
      discountPaise: 0,
      cgstPaise: 253,
      sgstPaise: 253,
      totalPaise: 10606,
    });
  });

  it("groups lines by GST rate before rounding and sums groups", () => {
    // Two 5% lines of 5050 each -> grouped taxable = 10100 -> CGST 253, SGST 253
    // One 18% line of 10000 -> CGST 900, SGST 900
    // Total CGST = 1153, SGST = 1153
    const bill = calculateBillTotals(
      [
        { unitPricePaise: 5050, quantity: 1, gstRateBps: 500 },
        { unitPricePaise: 5050, quantity: 1, gstRateBps: 500 },
        { unitPricePaise: 10000, quantity: 1, gstRateBps: 1800 },
      ],
      0
    );
    expect(bill).toEqual({
      subtotalPaise: 20100,
      discountPaise: 0,
      cgstPaise: 1153,
      sgstPaise: 1153,
      totalPaise: 22406,
    });
  });

  it("applies pre-tax discount with largest-remainder before computing GST", () => {
    const bill = calculateBillTotals(
      [
        { unitPricePaise: 10000, quantity: 1, gstRateBps: 500 },
        { unitPricePaise: 20000, quantity: 1, gstRateBps: 1800 },
      ],
      3000
    );
    // Shares: 1000 on 10000 (taxable 9000 @ 5% -> 225), 2000 on 20000 (taxable 18000 @ 18% -> 1620)
    expect(bill).toEqual({
      subtotalPaise: 30000,
      discountPaise: 3000,
      cgstPaise: 1845,
      sgstPaise: 1845,
      totalPaise: 30690,
    });
  });

  it("produces zero tax and zero total for a 100% discounted bill", () => {
    const bill = calculateBillTotals(
      [{ unitPricePaise: 10000, quantity: 1, gstRateBps: 500 }],
      10000
    );
    expect(bill).toEqual({
      subtotalPaise: 10000,
      discountPaise: 10000,
      cgstPaise: 0,
      sgstPaise: 0,
      totalPaise: 0,
    });
  });
});
