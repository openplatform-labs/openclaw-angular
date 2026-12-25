import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  createImportGraph,
  generatedDirectory,
  listAppImports,
  listUiModules,
  listUiTestHelpers,
  projectRoot,
  repoRoot,
} from "./import-graph.mjs";
import {
  collectDeclarationSources,
  copyManifests,
  generateDeclarations,
  listManifests,
} from "./prepare/declarations.mjs";
import { generateLocales } from "./prepare/locales.mjs";
import { withLock } from "./prepare/lock.mjs";
import { copyPublicAssets, listPublicAssets } from "./prepare/public-assets.mjs";
import { copyThemeBackgrounds, listThemeBackgrounds } from "./prepare/theme-backgrounds.mjs";
import { replaceDirectory } from "./prepare/replace-directory.mjs";
import { SUBSTITUTE_TYPES, writeSubstituteTypes } from "./prepare/substitute-types.mjs";
import { generateValidators, listProtocolSources } from "./prepare/validators.mjs";

const STAMP = "stamp.json";
// Inside ui-angular, so that bundled repo scripts find node_modules and files can be renamed.
const work = path.join(projectRoot, "tmp");
const staged = path.join(work, "generated");
// The repo scripts that run in this process parse process.argv themselves.
const force = process.argv.splice(2).includes("--force");

function listFiles(directory, filter) {
  return fs
    .readdirSync(directory, { recursive: true })
    .filter(filter)
    .map((file) => path.join(directory, file));
}

function digest(files, names) {
  const hash = createHash("sha256").update(names.join("\n"));
  for (const file of [...new Set(files)].toSorted()) {
    hash
      .update(path.relative(repoRoot, file))
      .update("\0")
      .update(fs.readFileSync(file))
      .update("\0");
  }
  return hash.digest("hex");
}

function inputs() {
  const graph = createImportGraph();
  const { neutral } = graph.partition([...listUiModules(), ...listUiTestHelpers()]);
  const covered = collectDeclarationSources(neutral);
  // Only Solid components of ui/src import some server modules that Angular code needs too.
  const reached = new Set(covered);
  const roots = [...neutral, ...listAppImports(graph).filter((file) => !reached.has(file))];
  // substitutes.json matters only through the list of neutral modules, which is hashed itself.
  const own = [
    ...listFiles(path.join(projectRoot, "scripts/prepare"), (file) =>
      /(?<!\.test)\.(?:mjs|ts)$/u.test(file),
    ),
    path.join(projectRoot, "scripts/import-graph.mjs"),
    path.join(projectRoot, "scripts/prepare-ui.mjs"),
    path.join(projectRoot, "pnpm-lock.yaml"),
    path.join(projectRoot, "tsconfig.json"),
  ];
  return {
    neutral,
    roots,
    digest: digest(
      [
        ...own,
        ...(roots.length > neutral.length ? collectDeclarationSources(roots) : covered),
        ...listProtocolSources(),
        ...listManifests(),
        ...listPublicAssets(),
        ...listThemeBackgrounds(),
        ...listFiles(path.join(repoRoot, "ui/src/i18n/.i18n"), (file) =>
          file.endsWith(".tm.jsonl"),
        ),
        path.join(repoRoot, "scripts/generate-control-ui-validators.mts"),
        path.join(repoRoot, "scripts/generate-gateway-validators.mts"),
        ...listFiles(path.join(repoRoot, "scripts/lib"), (file) =>
          /^(?:control-ui-i18n-.*|typebox-standalone)\.m?ts$/u.test(file),
        ),
      ].filter((file) => !file.startsWith(generatedDirectory)),
      roots.map((file) => path.relative(repoRoot, file)),
    ),
  };
}

function readStamp() {
  try {
    return JSON.parse(fs.readFileSync(path.join(generatedDirectory, STAMP), "utf8")).digest;
  } catch {
    return undefined;
  }
}

// The CLI only accepts schemas inside the package that declares the builder.
function copyBuilderSchemas() {
  const target = path.join(projectRoot, "builders/schemas");
  fs.mkdirSync(target, { recursive: true });
  for (const name of ["application", "dev-server", "unit-test"]) {
    fs.copyFileSync(
      path.join(projectRoot, `node_modules/@angular/build/src/builders/${name}/schema.json`),
      path.join(target, `${name}.json`),
    );
  }
}

/** Builds next to the live directory, which other type-checks and tests may be reading. */
async function prepare() {
  const current = inputs();
  if (!force && readStamp() === current.digest) {
    console.log("[prepare:ui] up to date");
    return;
  }
  fs.rmSync(staged, { recursive: true, force: true });
  fs.mkdirSync(staged, { recursive: true });
  try {
    await generateValidators(staged);
    await generateLocales(staged);
    copyManifests(staged);
    copyPublicAssets(staged);
    copyThemeBackgrounds(staged);
    const { sources, written } = generateDeclarations(current.roots, staged);
    fs.rmSync(path.join(staged, ".scripts"), { recursive: true, force: true });
    const { changed, removed } = replaceDirectory(staged, generatedDirectory, {
      // The stamp is written last.
      keep: [STAMP, SUBSTITUTE_TYPES],
    });
    fs.writeFileSync(
      path.join(generatedDirectory, STAMP),
      `${JSON.stringify({ digest: current.digest })}\n`,
    );
    console.log(
      `[prepare:ui] ${current.neutral.length} neutral ui/src modules, ${written} of ${sources} declarations; ${changed} files changed, ${removed} removed in generated/`,
    );
  } finally {
    fs.rmSync(staged, { recursive: true, force: true });
  }
}

copyBuilderSchemas();
await withLock(path.join(work, "prepare-ui.lock"), prepare);
writeSubstituteTypes();
