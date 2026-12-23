import { describe, expect, it } from "vitest";
import { resolveComboAvailability } from "./combo-availability";

describe("resolveComboAvailability", () => {
  it("returns true when combo and all constituent items are available at the outlet", () => {
    expect(
      resolveComboAvailability({
        comboAvailable: true,
        items: [
          { baseAvailable: true, overrideAvailable: true },
          { baseAvailable: true },
        ],
      })
    ).toBe(true);
  });

  it("returns false when combo itself is unavailable", () => {
    expect(
      resolveComboAvailability({
        comboAvailable: false,
        items: [{ baseAvailable: true }],
      })
    ).toBe(false);
  });

  it("returns false when any constituent item is unavailable at base level", () => {
    expect(
      resolveComboAvailability({
        comboAvailable: true,
        items: [{ baseAvailable: true }, { baseAvailable: false }],
      })
    ).toBe(false);
  });

  it("returns false when any constituent item is unavailable via outlet override", () => {
    expect(
      resolveComboAvailability({
        comboAvailable: true,
        items: [
          { baseAvailable: true, overrideAvailable: true },
          { baseAvailable: true, overrideAvailable: false },
        ],
      })
    ).toBe(false);
  });

  it("returns false when combo has no items", () => {
    expect(
      resolveComboAvailability({ comboAvailable: true, items: [] })
    ).toBe(false);
  });
});
