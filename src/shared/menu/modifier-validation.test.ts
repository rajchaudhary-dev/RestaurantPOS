import { describe, expect, it } from "vitest";
import {
  validateModifierSelections,
  type LinkedModifierGroup,
} from "./modifier-validation";

const linkedGroups: LinkedModifierGroup[] = [
  {
    id: "grp-crust",
    name: "Crust",
    minSelect: 1,
    maxSelect: 1,
    modifiers: [
      { id: "mod-thin", name: "Thin", priceDeltaPaise: 0, isAvailable: true },
      { id: "mod-pan", name: "Pan", priceDeltaPaise: 4000, isAvailable: true },
      { id: "mod-stuffed", name: "Stuffed", priceDeltaPaise: 7000, isAvailable: false },
    ],
  },
  {
    id: "grp-toppings",
    name: "Extra Toppings",
    minSelect: 0,
    maxSelect: 2,
    modifiers: [
      { id: "mod-cheese", name: "Extra Cheese", priceDeltaPaise: 5000, isAvailable: true },
      { id: "mod-olive", name: "Olives", priceDeltaPaise: 3000, isAvailable: true },
      { id: "mod-corn", name: "Sweet Corn", priceDeltaPaise: 3000, isAvailable: true },
    ],
  },
];

describe("validateModifierSelections", () => {
  it("accepts valid selections within min/max and sums priceDeltaPaise", () => {
    const result = validateModifierSelections(linkedGroups, [
      "mod-pan",
      "mod-cheese",
      "mod-olive",
    ]);
    expect(result).toEqual({ ok: true, totalDeltaPaise: 12000 });
  });

  it("rejects fewer selections than minSelect", () => {
    const result = validateModifierSelections(linkedGroups, ["mod-cheese"]);
    expect(result.ok).toBe(false);
  });

  it("rejects more selections than maxSelect", () => {
    const result = validateModifierSelections(linkedGroups, [
      "mod-thin",
      "mod-cheese",
      "mod-olive",
      "mod-corn",
    ]);
    expect(result.ok).toBe(false);
  });

  it("rejects unavailable modifiers", () => {
    const result = validateModifierSelections(linkedGroups, ["mod-stuffed"]);
    expect(result.ok).toBe(false);
  });

  it("rejects modifiers from groups not linked to the item", () => {
    const result = validateModifierSelections(linkedGroups, [
      "mod-thin",
      "mod-unlinked-group",
    ]);
    expect(result.ok).toBe(false);
  });

  it("rejects duplicate modifier selections", () => {
    const result = validateModifierSelections(linkedGroups, [
      "mod-thin",
      "mod-cheese",
      "mod-cheese",
    ]);
    expect(result.ok).toBe(false);
  });
});
