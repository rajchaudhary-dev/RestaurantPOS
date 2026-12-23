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
