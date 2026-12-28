import { describe, expect, it } from "vitest";
import {
  buildComboOrderLine,
  buildItemOrderLine,
  computeOrderRequestHash,
} from "./order-builder";

describe("buildItemOrderLine", () => {
  it("snapshots item with variant + valid modifiers using GST-exclusive unit price", () => {
    const res = buildItemOrderLine({
      item: {
        id: "item-1",
        name: "Margherita",
        basePricePaise: 20000,
        gstRateBps: 500,
        isAvailable: true,
        overrideAvailable: true,
        hasVariants: true,
      },
      variant: {
        id: "var-1",
        name: "Large",
        pricePaise: 35000,
        overridePricePaise: 37000,
      },
      linkedGroups: [
        {
          id: "grp-1",
          name: "Toppings",
          minSelect: 0,
          maxSelect: 2,
          modifiers: [
            { id: "mod-1", name: "Cheese", priceDeltaPaise: 5000, isAvailable: true },
          ],
        },
      ],
      selectedModifierIds: ["mod-1"],
      quantity: 2,
      notes: "Extra crispy",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.line).toEqual({
        itemId: "item-1",
        variantId: "var-1",
        comboId: null,
        nameSnapshot: "Margherita",
        variantNameSnapshot: "Large",
        modifiersSnapshot: [
          { id: "mod-1", name: "Cheese", priceDeltaPaise: 5000 },
        ],
        unitPricePaise: 42000,
        quantity: 2,
        gstRateBps: 500,
        notes: "Extra crispy",
      });
    }
  });

  it("rejects ordering an item with variants when no variant is selected", () => {
    const res = buildItemOrderLine({
      item: {
        id: "item-1",
        name: "Margherita",
        basePricePaise: 20000,
        gstRateBps: 500,
        isAvailable: true,
        hasVariants: true,
      },
      linkedGroups: [],
      selectedModifierIds: [],
      quantity: 1,
    });
    expect(res.ok).toBe(false);
  });

  it("rejects unavailable items", () => {
    const res = buildItemOrderLine({
      item: {
        id: "item-1",
        name: "Paneer",
        basePricePaise: 20000,
        gstRateBps: 500,
        isAvailable: true,
        overrideAvailable: false,
        hasVariants: false,
      },
      linkedGroups: [],
      selectedModifierIds: [],
      quantity: 1,
    });
    expect(res.ok).toBe(false);
  });
});

describe("buildComboOrderLine", () => {
  it("rejects combo missing a required variant for an item that has variants", () => {
    const res = buildComboOrderLine({
      combo: {
        id: "combo-1",
        name: "Pizza Meal",
        pricePaise: 32000,
        gstRateBps: 500,
        isAvailable: true,
      },
      constituents: [
        {
          itemId: "item-1",
          variantId: null,
          itemHasVariants: true,
          baseAvailable: true,
        },
      ],
      quantity: 1,
    });
    expect(res.ok).toBe(false);
  });

  it("rejects combo when any constituent item is unavailable at outlet", () => {
    const res = buildComboOrderLine({
      combo: {
        id: "combo-1",
        name: "Pizza Meal",
        pricePaise: 32000,
        gstRateBps: 500,
        isAvailable: true,
      },
      constituents: [
        {
          itemId: "item-1",
          variantId: "var-1",
          itemHasVariants: true,
          baseAvailable: true,
          overrideAvailable: false,
        },
      ],
      quantity: 1,
    });
    expect(res.ok).toBe(false);
  });

  it("rejects combo when combo has no items", () => {
    const res = buildComboOrderLine({
      combo: {
        id: "combo-1",
        name: "Empty Combo",
        pricePaise: 32000,
        gstRateBps: 500,
        isAvailable: true,
      },
      constituents: [],
      quantity: 1,
    });
    expect(res.ok).toBe(false);
  });

  it("snapshots valid combo line", () => {
    const res = buildComboOrderLine({
      combo: {
        id: "combo-1",
        name: "Pizza Meal",
        pricePaise: 32000,
        gstRateBps: 500,
        isAvailable: true,
      },
      constituents: [
        {
          itemId: "item-1",
          variantId: "var-1",
          itemHasVariants: true,
          baseAvailable: true,
          overrideAvailable: true,
        },
      ],
      quantity: 2,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.line.unitPricePaise).toBe(32000);
      expect(res.line.comboId).toBe("combo-1");
    }
  });
});

describe("computeOrderRequestHash", () => {
  it("produces identical hashes for identical payloads and different hashes for different payloads", () => {
    const h1 = computeOrderRequestHash({
      tableId: "t1",
      notes: "",
      lines: [{ itemId: "i1", quantity: 1 }],
    });
    const h2 = computeOrderRequestHash({
      tableId: "t1",
      notes: "",
      lines: [{ itemId: "i1", quantity: 1 }],
    });
    const h3 = computeOrderRequestHash({
      tableId: "t1",
      notes: "",
      lines: [{ itemId: "i1", quantity: 2 }],
    });
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});
