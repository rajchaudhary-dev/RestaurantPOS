import { z } from "zod";

const MAX_PG_INT = 2147483647;
const MAX_PG_INT_BIGINT = BigInt(MAX_PG_INT);

export type ParseResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

export type OptionalParseResult =
  | { ok: true; value: number | null }
  | { ok: false; error: string };

function parseTwoDecimalFixed(
  raw: unknown,
  label: string,
  maxBigInt: bigint,
  maxMessage: string
): ParseResult {
  if (typeof raw !== "string") {
    return { ok: false, error: `${label} is required` };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: `${label} is required` };
  }
  if (trimmed.startsWith(".")) {
    return { ok: false, error: `Invalid ${label.toLowerCase()}: use format "0.50"` };
  }
  if (trimmed.startsWith("-")) {
    return { ok: false, error: `${label} cannot be negative` };
  }
  if (trimmed.includes(",")) {
    return { ok: false, error: `${label} must not contain commas` };
  }
  if (/^\d+\.\d{3,}$/.test(trimmed)) {
    return { ok: false, error: `${label} supports at most 2 decimal places` };
  }
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    return { ok: false, error: `Enter a valid ${label.toLowerCase()} (e.g. 220 or 0.50)` };
  }

  const wholePart = BigInt(match[1] ?? "0");
  const fracPart = BigInt((match[2] ?? "").padEnd(2, "0"));
  const minorUnits = wholePart * 100n + fracPart;

  if (minorUnits > maxBigInt) {
    return { ok: false, error: maxMessage };
  }

  return { ok: true, value: Number(minorUnits) };
}

export function parseRupeesToPaise(raw: unknown, label = "Amount"): ParseResult {
  return parseTwoDecimalFixed(
    raw,
    label,
    MAX_PG_INT_BIGINT,
    `${label} exceeds the maximum supported amount`
  );
}

export function parseOptionalRupeesToPaise(
  raw: unknown,
  label = "Override price"
): OptionalParseResult {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }
  if (typeof raw === "string" && raw.trim() === "") {
    return { ok: true, value: null };
  }
  return parseRupeesToPaise(raw, label);
}

export function parseGstPercentToBps(raw: unknown): ParseResult {
  return parseTwoDecimalFixed(
    raw,
    "GST %",
    10000n,
    "GST % must be between 0 and 100"
  );
}

function formatMinorUnitsToInput(minorUnits: number): string {
  const whole = Math.trunc(minorUnits / 100);
  const rem = Math.abs(minorUnits % 100);
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(2, "0")}`;
}

export function formatPaiseToRupeesInput(paise: number): string {
  return formatMinorUnitsToInput(paise);
}

export function formatBpsToPercentInput(bps: number): string {
  return formatMinorUnitsToInput(bps);
}

export function formatPaise(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const whole = Math.trunc(abs / 100);
  const rem = String(abs % 100).padStart(2, "0");
  return `${sign}₹${whole}.${rem}`;
}

export function formatGstBps(bps: number): string {
  const whole = Math.trunc(bps / 100);
  const rem = bps % 100;
  return rem === 0 ? `${whole}%` : `${whole}.${String(rem).padStart(2, "0")}%`;
}

export function rupeesSchema(label = "Amount") {
  return z.unknown().transform((val, ctx) => {
    const res = parseRupeesToPaise(val, label);
    if (!res.ok) {
      ctx.addIssue({ code: "custom", message: res.error });
      return z.NEVER;
    }
    return res.value;
  });
}

export function optionalRupeesSchema(label = "Override price") {
  return z.unknown().transform((val, ctx) => {
    const res = parseOptionalRupeesToPaise(val, label);
    if (!res.ok) {
      ctx.addIssue({ code: "custom", message: res.error });
      return z.NEVER;
    }
    return res.value;
  });
}

export const gstPercentSchema = z.unknown().transform((val, ctx) => {
  const res = parseGstPercentToBps(val);
  if (!res.ok) {
    ctx.addIssue({ code: "custom", message: res.error });
    return z.NEVER;
  }
  return res.value;
});
