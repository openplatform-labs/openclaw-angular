import path from "node:path";
import ts from "typescript";
import { parseModule, workerUrlLiteral } from "../scripts/import-graph.mjs";

function findWorkerUrls(file, text) {
  if (!text.includes("import.meta.url") || !text.includes("Worker(")) {
    return [];
  }
  const source = parseModule(file, text);
  const found = [];
  const visit = (node) => {
    const literal = workerUrlLiteral(node);
    if (literal) {
      found.push({ specifier: literal.text, start: literal.getStart(source), end: literal.end });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/**
 * Bundles `new Worker(new URL("./x.worker.ts", import.meta.url))` as Angular does for app code,
 * which it cannot do for repo files: its worker build runs without plugins. Every worker becomes
 * its own output file next to the chunk that starts it, so `import.meta.url` still resolves it.
 *
 * `entryPlugin(file)` returns the plugin that loads `file` as the only entry point.
 */
export function createWorkerBundles(build, { resolve, entryPlugin }) {
  const results = new Map();

  async function bundle(file) {
    try {
      const result = await build.esbuild.build({
        ...build.initialOptions,
        platform: "browser",
        format: "esm",
        bundle: true,
        packages: "bundle",
        external: undefined,
        splitting: false,
        write: false,
        metafile: true,
        entryPoints: [file],
        entryNames: "worker-[hash]",
        // Set for zone.js, which workers do not load.
        supported: undefined,
        plugins: [entryPlugin(file)],
      });
      results.set(file, result);
      return result;
    } catch (error) {
      if (error && Array.isArray(error.errors)) {
        return { errors: error.errors, warnings: error.warnings };
      }
      throw error;
    }
  }

  build.onStart(() => results.clear());

  build.onEnd((result) => {
    for (const { outputFiles, metafile } of results.values()) {
      result.outputFiles?.push(...outputFiles);
      if (result.metafile) {
        Object.assign(result.metafile.inputs, metafile.inputs);
        Object.assign(result.metafile.outputs, metafile.outputs);
      }
    }
  });

  /** Returns the module text with every worker URL pointing at its bundle. */
  return async function bundleWorkers(file, text) {
    const errors = [];
    const warnings = [];
    let contents = text;
    for (const { specifier, start, end } of findWorkerUrls(file, text).toReversed()) {
      const target = resolve(specifier, file);
      if (!target) {
        errors.push({ text: `${file} starts the worker ${specifier}, which does not exist` });
        continue;
      }
      const result = await bundle(target);
      errors.push(...result.errors);
      warnings.push(...result.warnings);
      const script = result.outputFiles?.find(({ path: name }) => /\.[cm]?js$/u.test(name));
      if (script) {
        const url = `./${path.basename(script.path)}`;
        contents = `${contents.slice(0, start)}${JSON.stringify(url)}${contents.slice(end)}`;
      }
    }
    return { contents, errors, warnings };
  };
}
