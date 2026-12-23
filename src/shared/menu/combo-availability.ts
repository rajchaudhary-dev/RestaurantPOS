import { resolveItemAvailability } from "./price-resolution";

export interface ComboItemAvailabilityInput {
  baseAvailable: boolean;
  overrideAvailable?: boolean;
}

/**
 * A combo is unavailable at an outlet if the combo itself is unavailable,
 * has no items, or any of its constituent items is unavailable at that outlet.
 */
export function resolveComboAvailability(input: {
  comboAvailable: boolean;
  items: readonly ComboItemAvailabilityInput[];
}): boolean {
  if (!input.comboAvailable || input.items.length === 0) {
    return false;
  }

  return input.items.every((item) => resolveItemAvailability(item));
}
