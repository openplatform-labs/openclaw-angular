import path from "node:path";
import { localesOf, projectRoot, repoRoot } from "../import-graph.mjs";
import { runRepoScript } from "./bundle-script.mjs";

export async function generateLocales(output) {
  const script = await runRepoScript({
    entry: path.join(projectRoot, "scripts/prepare/locales.ts"),
    name: "generate-locales",
    output,
    keepSourceUrls: true,
  });
  script.generateLocales(path.join(repoRoot, "ui/src/i18n/.i18n"), localesOf(output));
}
