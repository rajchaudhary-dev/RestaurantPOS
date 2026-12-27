import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildSetupSql } from "../scripts/bundle-db";

describe("supabase/setup.sql", () => {
  it("matches the bundled output of supabase/migrations/*.sql", () => {
    const setupPath = path.join(process.cwd(), "supabase", "setup.sql");
    expect(existsSync(setupPath)).toBe(true);

    const actual = readFileSync(setupPath, "utf8").replace(/\r\n/g, "\n");
    const expected = buildSetupSql(process.cwd());
    expect(actual).toBe(expected);
  });
});
