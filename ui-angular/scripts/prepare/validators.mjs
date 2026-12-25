import fs from "node:fs";
import path from "node:path";
import { createImportGraph, mirrorOf, repoRoot } from "../import-graph.mjs";
import { runRepoScript } from "./bundle-script.mjs";

const PROTOCOL = path.join(repoRoot, "packages/gateway-protocol/src");
const GATEWAY_GENERATOR = path.join(repoRoot, "scripts/generate-gateway-validators.mts");

export function listProtocolSources() {
  return fs
    .readdirSync(PROTOCOL, { recursive: true })
    .filter((file) => /(?<!\.test|\.test-support)\.ts$/u.test(file) && !file.startsWith("compiled"))
    .map((file) => path.join(PROTOCOL, file))
    .toSorted();
}

/** Points a generator of the repo at the ui-angular mirror. */
function writeInto(output) {
  return {
    oxfmt: "export const format = async (_path, code) => ({ code, errors: [] });",
    "./lib/generated-output-utils.mts": `
      import fs from "node:fs";
      import path from "node:path";
      export function writeGeneratedOutput({ next, outputPath }) {
        const file = path.join(${JSON.stringify(mirrorOf(output))}, outputPath);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, next);
        return { changed: true, wrote: true, outputPath: file };
      }`,
  };
}

function replaceOnce(text, from, to) {
  if (text.split(from).length !== 2) {
    throw new Error(`${path.relative(repoRoot, GATEWAY_GENERATOR)} changed; expected one: ${from}`);
  }
  return text.replace(from, () => to);
}

/** The modules a validator may take its schema from. Those with checks of their own need this output. */
function listSchemaModules() {
  const graph = createImportGraph({ substitute: false });
  const sources = listProtocolSources();
  const compiled = ({ specifier }) => specifier.includes("/protocol.generated/");
  const imported = new Set(
    sources
      .filter((file) =>
        graph.edges(file).some(({ specifier }) => specifier.endsWith("/protocol-validator.js")),
      )
      .flatMap((file) => graph.edges(file).map(({ target }) => target)),
  );
  return sources.filter((file) => {
    let ready = imported.has(file);
    if (ready) {
      graph.walk([file], (edge) => {
        ready &&= edge.typeOnly || !compiled(edge);
        return edge.typeOnly || compiled(edge);
      });
    }
    return ready;
  });
}

/** The generator loads schemas by file path, which needs a repo install. Bundle them instead. */
function bundleSchemas(text) {
  const loaders = listSchemaModules().map((file) => {
    const specifier = path.relative(path.dirname(GATEWAY_GENERATOR), file);
    return `[${JSON.stringify(file)}, () => import(${JSON.stringify(specifier)})]`;
  });
  const bundled = replaceOnce(
    text,
    "loaded = import(pathToFileURL(module).href);",
    `const load = schemaModules.get(module);
    if (!load) throw new Error(\`\${module} is not a schema module\`);
    loaded = load();`,
  );
  // The clean-up would delete files in the repo, not in the mirror.
  const kept = replaceOnce(bundled, "if (existsSync(outputRoot)) {", "if (false) {");
  const quiet = replaceOnce(
    kept,
    "console.log(`[gateway:validators]",
    "void (`[gateway:validators]",
  );
  return replaceOnce(
    quiet,
    "const modules = new Map",
    `const schemaModules = new Map([${loaders.join(",\n")}]);\nconst modules = new Map`,
  );
}

/** Runs the repo's own generators: the checks of ui/src and those of the gateway protocol. */
export async function generateValidators(output) {
  await runRepoScript({
    entry: path.join(repoRoot, "scripts/generate-control-ui-validators.mts"),
    name: "generate-control-ui-validators",
    output,
    replace: writeInto(output),
  });
  await runRepoScript({
    entry: GATEWAY_GENERATOR,
    name: "generate-gateway-validators",
    output,
    replace: writeInto(output),
    editEntry: bundleSchemas,
    keepSourceUrls: true,
  });
}
