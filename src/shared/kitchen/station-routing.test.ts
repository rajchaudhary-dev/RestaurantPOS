import { describe, expect, it } from "vitest";
import { routeOrderLineToStations } from "./station-routing";

describe("routeOrderLineToStations", () => {
  const stations = {
    defaultStationId: "st-main",
    itemToStationId: new Map<string, string>([
      ["item-pizza", "st-oven"],
      ["item-coke", "st-bar"],
    ]),
  };

  it("routes a regular item to its assigned station", () => {
    const routed = routeOrderLineToStations(
      {
        orderLineId: "ol-1",
        itemId: "item-pizza",
        comboId: null,
        nameSnapshot: "Margherita",
        variantNameSnapshot: "Large",
        modifiersSnapshot: [{ name: "Cheese" }],
        comboComponentsSnapshot: [],
        quantity: 2,
        notes: "Well done",
      },
      stations
    );

    expect(routed).toEqual([
      {
        stationId: "st-oven",
        orderLineId: "ol-1",
        nameSnapshot: "Margherita",
        variantNameSnapshot: "Large",
        modifiersSnapshot: [{ name: "Cheese" }],
        quantity: 2,
        notes: "Well done",
      },
    ]);
  });

  it("falls back to the outlet default station when item has no assignment", () => {
    const routed = routeOrderLineToStations(
      {
        orderLineId: "ol-2",
        itemId: "item-unassigned",
        comboId: null,
        nameSnapshot: "Brownie",
        variantNameSnapshot: null,
        modifiersSnapshot: [],
        comboComponentsSnapshot: [],
        quantity: 1,
        notes: "",
      },
      stations
    );

    expect(routed[0]?.stationId).toBe("st-main");
  });

  it("splits a combo line into its snapshotted components across stations", () => {
    const routed = routeOrderLineToStations(
      {
        orderLineId: "ol-3",
        itemId: null,
        comboId: "combo-1",
        nameSnapshot: "Pizza + Coke Combo",
        variantNameSnapshot: null,
        modifiersSnapshot: [],
        comboComponentsSnapshot: [
          {
            itemId: "item-pizza",
            name: "Margherita",
            variantName: "Medium",
            quantity: 1,
          },
          {
            itemId: "item-coke",
            name: "Coke",
            variantName: null,
            quantity: 2,
          },
        ],
        quantity: 2,
        notes: "No ice",
      },
      stations
    );

    expect(routed).toEqual([
      {
        stationId: "st-oven",
        orderLineId: "ol-3",
        nameSnapshot: "Margherita (Pizza + Coke Combo)",
        variantNameSnapshot: "Medium",
        modifiersSnapshot: [],
        quantity: 2,
        notes: "No ice",
      },
      {
        stationId: "st-bar",
        orderLineId: "ol-3",
        nameSnapshot: "Coke (Pizza + Coke Combo)",
        variantNameSnapshot: null,
        modifiersSnapshot: [],
        quantity: 4,
        notes: "No ice",
      },
    ]);
  });
});
