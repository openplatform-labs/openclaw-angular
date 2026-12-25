import fs from "node:fs";
import path from "node:path";
import { projectRoot, substituteFiles } from "../import-graph.mjs";

export const SUBSTITUTE_TYPES = "substitute-types.ts";

/**
 * Test builds type-check only what specs import, and nothing imports the substitutes by name.
 * Type-only imports from a setup file add them without running anything.
 */
export function writeSubstituteTypes() {
  const file = path.join(projectRoot, "generated", SUBSTITUTE_TYPES);
  const lines = substituteFiles.map(
    (target) =>
      `import type {} from "${path.relative(path.dirname(file), target).replace(/\.ts$/u, "")}";`,
  );
  const text = `${lines.join("\n")}\n`;
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) {
    fs.writeFileSync(file, text);
  }
  return path.relative(projectRoot, file);
}
