import { describe, expect, it } from "vitest";
import {
  resolveEffectivePricePaise,
  resolveItemAvailability,
  resolveItemPricePaise,
} from "./price-resolution";

describe("resolveItemPricePaise (GST-exclusive)", () => {
  it("returns basePricePaise when there is no outlet override", () => {
    expect(resolveItemPricePaise({ basePricePaise: 25000 })).toBe(25000);
  });

  it("returns basePricePaise when outlet override price is null", () => {
    expect(
      resolveItemPricePaise({ basePricePaise: 25000, overridePricePaise: null })
    ).toBe(25000);
  });

  it("returns overridePricePaise when outlet override price is set", () => {
    expect(
      resolveItemPricePaise({ basePricePaise: 25000, overridePricePaise: 29900 })
    ).toBe(29900);
  });
});

describe("resolveEffectivePricePaise (items with and without variants)", () => {
  it("uses variant price over item base price and item override", () => {
    expect(
      resolveEffectivePricePaise({
        itemBasePricePaise: 25000,
        itemOverridePricePaise: 30000,
        variantPricePaise: 18000,
      })
    ).toBe(18000);
  });

  it("uses variant outlet override over variant price when set", () => {
    expect(
      resolveEffectivePricePaise({
        itemBasePricePaise: 25000,
        itemOverridePricePaise: 30000,
        variantPricePaise: 18000,
        variantOverridePricePaise: 21000,
      })
    ).toBe(21000);
  });

  it("falls back to variant price when variant override is null", () => {
    expect(
      resolveEffectivePricePaise({
        itemBasePricePaise: 25000,
        variantPricePaise: 18000,
        variantOverridePricePaise: null,
      })
    ).toBe(18000);
  });

  it("uses item override when item has no variants", () => {
    expect(
      resolveEffectivePricePaise({
        itemBasePricePaise: 25000,
        itemOverridePricePaise: 27500,
      })
    ).toBe(27500);
  });
});

describe("resolveItemAvailability", () => {
  it("returns true when base and outlet override are both available", () => {
    expect(
      resolveItemAvailability({ baseAvailable: true, overrideAvailable: true })
    ).toBe(true);
  });

  it("returns false when base item is unavailable even if override is true", () => {
    expect(
      resolveItemAvailability({ baseAvailable: false, overrideAvailable: true })
    ).toBe(false);
  });

  it("returns false when outlet override marks item unavailable", () => {
    expect(
      resolveItemAvailability({ baseAvailable: true, overrideAvailable: false })
    ).toBe(false);
  });

  it("falls back to baseAvailable when no override exists", () => {
    expect(resolveItemAvailability({ baseAvailable: true })).toBe(true);
    expect(resolveItemAvailability({ baseAvailable: false })).toBe(false);
  });
});
