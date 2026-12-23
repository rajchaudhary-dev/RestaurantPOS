/**
 * Resolves the effective GST-exclusive price in integer paise for an item without variants.
 */
export function resolveItemPricePaise(input: {
  basePricePaise: number;
  overridePricePaise?: number | null;
}): number {
  return input.overridePricePaise ?? input.basePricePaise;
}

/**
 * Resolves the effective GST-exclusive price in integer paise.
 * If a variant is selected, variant price (and variant outlet override) wins over item base/override price.
 */
export function resolveEffectivePricePaise(input: {
  itemBasePricePaise: number;
  itemOverridePricePaise?: number | null;
  variantPricePaise?: number;
  variantOverridePricePaise?: number | null;
}): number {
  if (input.variantPricePaise !== undefined) {
    return input.variantOverridePricePaise ?? input.variantPricePaise;
  }
  return input.itemOverridePricePaise ?? input.itemBasePricePaise;
}

/**
 * Resolves item availability at an outlet (item-level base availability AND outlet override).
 */
export function resolveItemAvailability(input: {
  baseAvailable: boolean;
  overrideAvailable?: boolean;
}): boolean {
  if (!input.baseAvailable) {
    return false;
  }
  return input.overrideAvailable ?? true;
}
