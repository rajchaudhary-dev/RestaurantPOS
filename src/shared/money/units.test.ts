import { describe, expect, it } from "vitest";
import {
  formatBpsToPercentInput,
  formatGstBps,
  formatPaise,
  formatPaiseToRupeesInput,
  parseGstPercentToBps,
  parseOptionalRupeesToPaise,
  parseRupeesToPaise,
} from "./units";

describe("parseRupeesToPaise", () => {
  it("parses valid rupee strings without float math", () => {
    expect(parseRupeesToPaise("0")).toEqual({ ok: true, value: 0 });
    expect(parseRupeesToPaise("0.05")).toEqual({ ok: true, value: 5 });
    expect(parseRupeesToPaise("0.50")).toEqual({ ok: true, value: 50 });
    expect(parseRupeesToPaise("100.10")).toEqual({ ok: true, value: 10010 });
    expect(parseRupeesToPaise("105.10")).toEqual({ ok: true, value: 10510 });
    expect(parseRupeesToPaise("220")).toEqual({ ok: true, value: 22000 });
    expect(parseRupeesToPaise("220.5")).toEqual({ ok: true, value: 22050 });
    expect(parseRupeesToPaise("  220.50  ")).toEqual({ ok: true, value: 22050 });
  });

  it("rejects leading dot like .50 with format hint 0.50", () => {
    const res = parseRupeesToPaise(".50");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("0.50");
    }
  });

  it("rejects 3 decimals, negatives, blank, commas, and non-numbers", () => {
    for (const bad of ["10.123", "-5", "-0.01", "", "   ", "1,000", "abc", "12.3.4", "1e2"]) {
      const res = parseRupeesToPaise(bad);
      expect(res.ok, `Expected "${bad}" to fail`).toBe(false);
    }
  });

  it("rejects amounts exceeding Postgres integer max (2147483647 paise)", () => {
    expect(parseRupeesToPaise("21474836.47")).toEqual({ ok: true, value: 2147483647 });
    const over = parseRupeesToPaise("21474836.48");
    expect(over.ok).toBe(false);
    const huge = parseRupeesToPaise("999999999999");
    expect(huge.ok).toBe(false);
  });
});

describe("parseOptionalRupeesToPaise", () => {
  it("returns null for blank strings (use base price)", () => {
    expect(parseOptionalRupeesToPaise("")).toEqual({ ok: true, value: null });
    expect(parseOptionalRupeesToPaise("   ")).toEqual({ ok: true, value: null });
    expect(parseOptionalRupeesToPaise(null)).toEqual({ ok: true, value: null });
    expect(parseOptionalRupeesToPaise(undefined)).toEqual({ ok: true, value: null });
  });

  it("parses non-blank values and rejects invalid ones", () => {
    expect(parseOptionalRupeesToPaise("220.50")).toEqual({ ok: true, value: 22050 });
    expect(parseOptionalRupeesToPaise("10.123").ok).toBe(false);
  });
});

describe("parseGstPercentToBps", () => {
  it("parses valid GST percentages to bps", () => {
    expect(parseGstPercentToBps("0")).toEqual({ ok: true, value: 0 });
    expect(parseGstPercentToBps("5")).toEqual({ ok: true, value: 500 });
    expect(parseGstPercentToBps("18")).toEqual({ ok: true, value: 1800 });
    expect(parseGstPercentToBps("2.5")).toEqual({ ok: true, value: 250 });
    expect(parseGstPercentToBps("100")).toEqual({ ok: true, value: 10000 });
  });

  it("rejects >100%, negatives, 3 decimals, commas, blank, and non-numbers", () => {
    for (const bad of ["100.01", "-5", "5.123", "5,0", "", "abc", ".5"]) {
      expect(parseGstPercentToBps(bad).ok, `Expected "${bad}" to fail`).toBe(false);
    }
  });
});

describe("round-trip formatting and parsing", () => {
  it("round-trips 0, 5, 50, 10010, 10510, and 22050 paise", () => {
    for (const paise of [0, 5, 50, 10010, 10510, 22050]) {
      const formatted = formatPaiseToRupeesInput(paise);
      const parsed = parseRupeesToPaise(formatted);
      expect(parsed).toEqual({ ok: true, value: paise });
    }
  });

  it("formats 10510 as 105.10 and 22000 as 220", () => {
    expect(formatPaiseToRupeesInput(10510)).toBe("105.10");
    expect(formatPaiseToRupeesInput(22000)).toBe("220");
    expect(formatPaiseToRupeesInput(5)).toBe("0.05");
  });

  it("round-trips bps to percent input and back", () => {
    for (const bps of [0, 250, 500, 1200, 1800, 10000]) {
      const formatted = formatBpsToPercentInput(bps);
      expect(parseGstPercentToBps(formatted)).toEqual({ ok: true, value: bps });
    }
  });

  it("formats display strings", () => {
    expect(formatPaise(22000)).toBe("₹220.00");
    expect(formatPaise(10510)).toBe("₹105.10");
    expect(formatGstBps(500)).toBe("5%");
    expect(formatGstBps(250)).toBe("2.50%");
  });
});
