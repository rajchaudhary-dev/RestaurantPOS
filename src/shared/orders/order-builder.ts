import { createHash } from "node:crypto";
import { resolveComboAvailability } from "@/shared/menu/combo-availability";
import {
  validateModifierSelections,
  type LinkedModifierGroup,
} from "@/shared/menu/modifier-validation";
import {
  resolveEffectivePricePaise,
  resolveItemAvailability,
} from "@/shared/menu/price-resolution";

export interface ModifierSnapshot {
  id: string;
  name: string;
  priceDeltaPaise: number;
}

export interface ComboComponentSnapshot {
  itemId: string;
  name: string;
  variantName: string | null;
  quantity: number;
}

export interface OrderLineSnapshot {
  itemId: string | null;
  variantId: string | null;
  comboId: string | null;
  nameSnapshot: string;
  variantNameSnapshot: string | null;
  modifiersSnapshot: ModifierSnapshot[];
  comboComponentsSnapshot?: ComboComponentSnapshot[];
  unitPricePaise: number;
  quantity: number;
  gstRateBps: number;
  notes: string;
}

export type BuildOrderLineResult =
  | { ok: true; line: OrderLineSnapshot }
  | { ok: false; error: string };

export function buildItemOrderLine(input: {
  item: {
    id: string;
    name: string;
    basePricePaise: number;
    overridePricePaise?: number | null;
    gstRateBps: number;
    isAvailable: boolean;
    overrideAvailable?: boolean;
    hasVariants: boolean;
  };
  variant?: {
    id: string;
    name: string;
    pricePaise: number;
    overridePricePaise?: number | null;
  };
  linkedGroups: readonly LinkedModifierGroup[];
  selectedModifierIds: readonly string[];
  quantity: number;
  notes?: string;
}): BuildOrderLineResult {
  if (input.quantity <= 0 || !Number.isInteger(input.quantity)) {
    return { ok: false, error: "Quantity must be a positive integer" };
  }

  const available = resolveItemAvailability({
    baseAvailable: input.item.isAvailable,
    overrideAvailable: input.item.overrideAvailable,
  });
  if (!available) {
    return { ok: false, error: `${input.item.name} is unavailable` };
  }

  if (input.item.hasVariants && !input.variant) {
    return { ok: false, error: `${input.item.name} requires a variant` };
  }

  const modResult = validateModifierSelections(
    input.linkedGroups,
    input.selectedModifierIds
  );
  if (!modResult.ok) {
    return modResult;
  }

  const modMap = new Map<string, ModifierSnapshot>();
  for (const g of input.linkedGroups) {
    for (const m of g.modifiers) {
      modMap.set(m.id, {
        id: m.id,
        name: m.name,
        priceDeltaPaise: m.priceDeltaPaise,
      });
    }
  }

  const baseUnitPricePaise = resolveEffectivePricePaise({
    itemBasePricePaise: input.item.basePricePaise,
    itemOverridePricePaise: input.item.overridePricePaise,
    variantPricePaise: input.variant?.pricePaise,
    variantOverridePricePaise: input.variant?.overridePricePaise,
  });

  return {
    ok: true,
    line: {
      itemId: input.item.id,
      variantId: input.variant?.id ?? null,
      comboId: null,
      nameSnapshot: input.item.name,
      variantNameSnapshot: input.variant?.name ?? null,
      modifiersSnapshot: input.selectedModifierIds.map((id) => modMap.get(id)!),
      unitPricePaise: baseUnitPricePaise + modResult.totalDeltaPaise,
      quantity: input.quantity,
      gstRateBps: input.item.gstRateBps,
      notes: input.notes ?? "",
    },
  };
}

export function buildComboOrderLine(input: {
  combo: {
    id: string;
    name: string;
    pricePaise: number;
    gstRateBps: number;
    isAvailable: boolean;
  };
  constituents: readonly {
    itemId: string;
    name?: string;
    variantId: string | null;
    variantName?: string | null;
    itemHasVariants: boolean;
    quantity?: number;
    baseAvailable: boolean;
    overrideAvailable?: boolean;
  }[];
  quantity: number;
  notes?: string;
}): BuildOrderLineResult {
  if (input.quantity <= 0 || !Number.isInteger(input.quantity)) {
    return { ok: false, error: "Quantity must be a positive integer" };
  }

  const missingVariant = input.constituents.find(
    (c) => c.itemHasVariants && !c.variantId
  );
  if (missingVariant) {
    return {
      ok: false,
      error: `Combo ${input.combo.name} is missing a required variant`,
    };
  }

  const available = resolveComboAvailability({
    comboAvailable: input.combo.isAvailable,
    items: input.constituents.map((c) => ({
      baseAvailable: c.baseAvailable,
      overrideAvailable: c.overrideAvailable,
    })),
  });
  if (!available) {
    return { ok: false, error: `Combo ${input.combo.name} is unavailable` };
  }

  return {
    ok: true,
    line: {
      itemId: null,
      variantId: null,
      comboId: input.combo.id,
      nameSnapshot: input.combo.name,
      variantNameSnapshot: null,
      modifiersSnapshot: [],
      comboComponentsSnapshot: input.constituents.map((c) => ({
        itemId: c.itemId,
        name: c.name ?? c.itemId,
        variantName: c.variantName ?? null,
        quantity: c.quantity ?? 1,
      })),
      unitPricePaise: input.combo.pricePaise,
      quantity: input.quantity,
      gstRateBps: input.combo.gstRateBps,
      notes: input.notes ?? "",
    },
  };
}

export function computeOrderRequestHash(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}
