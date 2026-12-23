export interface ModifierOption {
  id: string;
  name: string;
  priceDeltaPaise: number;
  isAvailable: boolean;
}

export interface LinkedModifierGroup {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  modifiers: ModifierOption[];
}

export type ModifierValidationResult =
  | { ok: true; totalDeltaPaise: number }
  | { ok: false; error: string };

/**
 * Validates selected modifier IDs against an item's linked modifier groups.
 * Rejects duplicates, unlinked modifiers, unavailable modifiers, and min/max violations.
 */
export function validateModifierSelections(
  linkedGroups: readonly LinkedModifierGroup[],
  selectedModifierIds: readonly string[]
): ModifierValidationResult {
  const seen = new Set<string>();
  const modifierToGroup = new Map<
    string,
    { groupId: string; modifier: ModifierOption }
  >();

  for (const group of linkedGroups) {
    for (const mod of group.modifiers) {
      modifierToGroup.set(mod.id, { groupId: group.id, modifier: mod });
    }
  }

  const countByGroup = new Map<string, number>();
  let totalDeltaPaise = 0;

  for (const modId of selectedModifierIds) {
    if (seen.has(modId)) {
      return { ok: false, error: `Duplicate modifier selection: ${modId}` };
    }
    seen.add(modId);

    const entry = modifierToGroup.get(modId);
    if (!entry) {
      return {
        ok: false,
        error: `Modifier ${modId} does not belong to a linked group`,
      };
    }

    if (!entry.modifier.isAvailable) {
      return {
        ok: false,
        error: `Modifier ${entry.modifier.name} is unavailable`,
      };
    }

    countByGroup.set(
      entry.groupId,
      (countByGroup.get(entry.groupId) ?? 0) + 1
    );
    totalDeltaPaise += entry.modifier.priceDeltaPaise;
  }

  for (const group of linkedGroups) {
    const count = countByGroup.get(group.id) ?? 0;
    if (count < group.minSelect) {
      return {
        ok: false,
        error: `${group.name} requires at least ${group.minSelect} selection(s)`,
      };
    }
    if (count > group.maxSelect) {
      return {
        ok: false,
        error: `${group.name} allows at most ${group.maxSelect} selection(s)`,
      };
    }
  }

  return { ok: true, totalDeltaPaise };
}
