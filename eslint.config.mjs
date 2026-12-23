import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readdirSync } from "node:fs";
import path from "node:path";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const __dirname = dirname(fileURLToPath(import.meta.url));
const featuresDir = path.join(__dirname, "src", "features");

const services = readdirSync(featuresDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const crossServiceRules = services.map((service) => {
  const otherServices = services.filter((s) => s !== service);
  const restrictedPatterns = otherServices.flatMap((other) => [
    `@/features/${other}`,
    `@/features/${other}/**`,
    `../${other}`,
    `../${other}/**`,
    `**/features/${other}`,
    `**/features/${other}/**`,
  ]);

  return {
    files: [`src/features/${service}/**/*.{ts,tsx}`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: restrictedPatterns,
              message:
                "Cross-service imports are forbidden. Move shared code to src/shared/.",
            },
          ],
        },
      ],
    },
  };
});

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  ...crossServiceRules,
  {
    ignores: [".next/**", "out/**", "build/**", "next-env.d.ts"],
  },
];

export default eslintConfig;
