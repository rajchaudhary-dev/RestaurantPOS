import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HEADER = `-- ============================================================================
-- Restaurant POS — Single-File Database Setup
-- ============================================================================
-- FOR A FRESH / EMPTY SUPABASE PROJECT ONLY.
-- Do NOT run this file against an already-migrated database; apply incremental
-- files from supabase/migrations/ instead.
--
-- Generated from supabase/migrations/*.sql via: npm run db:bundle
-- ============================================================================
`;

export function buildSetupSql(rootDir = process.cwd()): string {
  const migrationsDir = path.join(rootDir, "supabase", "migrations");
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const sections = files.map((file) => {
    const sql = readFileSync(path.join(migrationsDir, file), "utf8")
      .replace(/\r\n/g, "\n")
      .trimEnd();
    return `-- --- ${file} ---\n${sql}`;
  });

  return `${HEADER}\n${sections.join("\n\n")}\n`;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const outPath = path.join(process.cwd(), "supabase", "setup.sql");
  writeFileSync(outPath, buildSetupSql(), "utf8");
  console.log(`Generated ${outPath}`);
}
