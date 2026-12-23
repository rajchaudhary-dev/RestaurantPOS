export interface TaxableLine {
  unitPricePaise: number;
  quantity: number;
  gstRateBps: number;
}

export interface BillTotals {
  subtotalPaise: number;
  discountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
}

/**
 * Allocates discountPaise across line subtotals using the largest-remainder method
 * with integer arithmetic so shares always sum to discountPaise.
 */
export function allocateDiscountLargestRemainder(
  lineSubtotals: readonly number[],
  discountPaise: number
): number[] {
  if (lineSubtotals.length === 0 || discountPaise === 0) {
    return lineSubtotals.map(() => 0);
  }

  const subtotal = lineSubtotals.reduce((acc, v) => acc + v, 0);
  if (discountPaise < 0 || discountPaise > subtotal) {
    throw new Error("Discount must be between 0 and subtotal");
  }
  if (subtotal === 0) {
    return lineSubtotals.map(() => 0);
  }

  const bigSub = BigInt(subtotal);
  const bigDisc = BigInt(discountPaise);

  const items = lineSubtotals.map((s, idx) => {
    const prod = bigDisc * BigInt(s);
    return {
      idx,
      floorShare: Number(prod / bigSub),
      remainder: prod % bigSub,
    };
  });

  const allocated = items.reduce((acc, it) => acc + it.floorShare, 0);
  let remaining = discountPaise - allocated;

  const sortedByRem = [...items].sort((a, b) => {
    if (b.remainder !== a.remainder) {
      return b.remainder > a.remainder ? 1 : -1;
    }
    return a.idx - b.idx;
  });

  const shares = items.map((it) => it.floorShare);
  for (let i = 0; i < sortedByRem.length && remaining > 0; i++) {
    shares[sortedByRem[i]!.idx]! += 1;
    remaining -= 1;
  }

  return shares;
}

/**
 * Computes bill subtotal, pre-tax discount, CGST, SGST, and total in integer paise.
 * For each GST-rate group: CGST = half-up(taxable * rate / 2), SGST = CGST.
 */
export function calculateBillTotals(
  lines: readonly TaxableLine[],
  discountPaise: number
): BillTotals {
  const lineSubtotals = lines.map((l) => l.unitPricePaise * l.quantity);
  const subtotalPaise = lineSubtotals.reduce((acc, v) => acc + v, 0);
  const discountShares = allocateDiscountLargestRemainder(
    lineSubtotals,
    discountPaise
  );

  const taxableByRate = new Map<number, bigint>();
  for (let i = 0; i < lines.length; i++) {
    const rate = lines[i]!.gstRateBps;
    const taxable = BigInt(lineSubtotals[i]! - discountShares[i]!);
    taxableByRate.set(rate, (taxableByRate.get(rate) ?? 0n) + taxable);
  }

  let cgstPaise = 0;
  let sgstPaise = 0;
  for (const [rateBps, taxable] of taxableByRate.entries()) {
    const cgst = Number((taxable * BigInt(rateBps) + 10000n) / 20000n);
    cgstPaise += cgst;
    sgstPaise += cgst;
  }

  const totalPaise = subtotalPaise - discountPaise + cgstPaise + sgstPaise;
  return {
    subtotalPaise,
    discountPaise,
    cgstPaise,
    sgstPaise,
    totalPaise,
  };
}
