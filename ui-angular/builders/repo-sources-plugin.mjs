import fs from "node:fs";
import path from "node:path";
import {
  createImportGraph,
  isForbiddenPackage,
  projectRoot,
  repoRoot,
} from "../scripts/import-graph.mjs";
import { createDiagramBundles } from "./diagram-scripts.mjs";
import { createWorkerBundles } from "./worker-bundles.mjs";

const NAMESPACE = "openclaw-repo";
const EMPTY_NAMESPACE = "openclaw-node-builtin";
// Angular's compiler plugin claims every path that ends in a script extension, whatever its
// namespace. The marker keeps repo files out of its reach.
const MARKER = "#repo";
const RESOLVING = Symbol("openclaw-repo-resolving");
const appRoot = path.join(projectRoot, "src") + path.sep;
const LOADERS = {
  ".ts": "ts",
  ".mts": "ts",
  ".js": "js",
  ".mjs": "js",
  ".json": "json",
  ".css": "text",
};

// The tsconfig.json of the repository says so too, and its classes depend on it: a field may read
// a parameter property, and a subclass may redeclare a field. esbuild applies no tsconfig to files
// of a plugin, and Angular already sets the one option that would change that for the whole build.
const COMPILER_OPTIONS = { useDefineForClassFields: false };

/** Whether the package of a file declares, as Vite reads it too, that unused files may be left out. */
function createSideEffects() {
  const known = new Map();
  const declared = (directory) => {
    if (directory.length <= repoRoot.length) return undefined;
    if (!known.has(directory)) {
      const manifest = path.join(directory, "package.json");
      known.set(
        directory,
        fs.existsSync(manifest)
          ? JSON.parse(fs.readFileSync(manifest, "utf8")).sideEffects
          : declared(path.dirname(directory)),
      );
    }
    return known.get(directory);
  };
  // A list names the files that have some. No package of the repository uses one.
  return (file) => declared(path.dirname(file)) !== false;
}

const NAMES = "?names=";

/**
 * esbuild gives a page every file that `export * from` names, once the page uses one name of
 * another export of the same index file. With each `export { a } from "./b.js"` in a module of its
 * own, the page gets only the files of the names that it uses.
 */
const separateNames = (text) =>
  /^export \* from /mu.test(text)
    ? text.replace(
        /^export \{([^{}]*)\} from "([^"?]+)";/gmu,
        (_, names, from) => `export * from "${from}${NAMES}${encodeURIComponent(names.trim())}";`,
      )
    : text;

const unmark = (file) => (file.endsWith(MARKER) ? file.slice(0, -MARKER.length) : file);

/**
 * Bundles repo TypeScript from its original location. tsconfig `paths` stay the only alias list;
 * this adds what they cannot express: third-party packages of files outside ui-angular come
 * from ui-angular/node_modules, and generated or substituted modules replace relative imports.
 * `entry` is a repo file to load as the entry point, which worker bundles need. `diagrams`, from
 * createDiagramScripts(), learns which scripts the diagram renderer has; see index-html.mjs.
 * `modules` has the text of repo files that this build writes itself; see plugin-settings.mjs.
 */
export function repoSourcesPlugin({ entry, diagrams, modules = new Map() } = {}) {
  return {
    name: NAMESPACE,
    setup(build) {
      const graph = createImportGraph();
      const hasSideEffects = createSideEffects();
      const entryPlugin = (file) => repoSourcesPlugin({ entry: file });
      const bundleWorkers = createWorkerBundles(build, { resolve: graph.resolve, entryPlugin });
      const loadDiagramScript = createDiagramBundles(build, { entryPlugin, registry: diagrams });

      build.onResolve({ filter: /.*/ }, async (request) => {
        if (request.kind === "entry-point" && entry !== undefined && request.path === entry) {
          return { path: `${entry}${MARKER}`, namespace: NAMESPACE };
        }
        const args = { ...request, importer: unmark(request.importer) };
        const fromRepo = args.namespace === NAMESPACE;
        const fromApp = args.namespace === "file" && args.importer.startsWith(appRoot);
        if (args.pluginData?.[RESOLVING] || !(fromRepo || fromApp)) {
          return undefined;
        }
        if (isForbiddenPackage(args.path)) {
          return forbidden(args);
        }
        const [specifier, query] = args.path.split("?", 2);
        const target =
          fromRepo || !specifier.startsWith(".")
            ? graph.resolve(specifier, args.importer)
            : undefined;
        if (target?.endsWith(".tsx")) {
          return forbidden(args);
        }
        if (target) {
          return target.startsWith(appRoot)
            ? { path: target }
            : {
                path: `${target}${MARKER}`,
                namespace: NAMESPACE,
                suffix: query ? `?${query}` : undefined,
                sideEffects: hasSideEffects(target),
              };
        }
        if (!fromRepo) {
          return undefined;
        }
        if (args.path.startsWith("node:")) {
          return { path: args.path, namespace: EMPTY_NAMESPACE };
        }
        return build.resolve(args.path, {
          kind: args.kind,
          importer: args.importer,
          resolveDir: specifier.startsWith(".") ? path.dirname(args.importer) : projectRoot,
          pluginData: { [RESOLVING]: true },
        });
      });

      // As in Vite: server helpers may import Node built-ins, but must not call them here.
      build.onLoad({ filter: /.*/, namespace: EMPTY_NAMESPACE }, () => ({
        contents: "module.exports = {};",
        loader: "js",
      }));

      build.onLoad({ filter: /.*/, namespace: NAMESPACE }, async (args) => {
        const file = unmark(args.path);
        if (args.suffix.startsWith(NAMES)) {
          const names = decodeURIComponent(args.suffix.slice(NAMES.length));
          return { contents: `export { ${names} } from "./${path.basename(file)}";`, loader: "ts" };
        }
        if (modules.has(file)) {
          return { contents: modules.get(file), loader: "js", resolveDir: projectRoot };
        }
        const script = await loadDiagramScript(file, args.suffix);
        if (script) {
          return { resolveDir: projectRoot, ...script };
        }
        const loader = LOADERS[path.extname(file)];
        if (!loader) {
          return { errors: [{ text: `No loader for ${path.relative(repoRoot, file)}` }] };
        }
        const text = await fs.promises.readFile(file, "utf8");
        const contents = loader === "ts" && !hasSideEffects(file) ? separateNames(text) : text;
        const source = { contents, loader, resolveDir: projectRoot, watchFiles: [file] };
        return loader === "ts" ? { ...source, ...(await compile(file, contents)) } : source;
      });

      async function compile(file, text) {
        const { contents, errors, warnings } = await bundleWorkers(file, text);
        try {
          const { code, warnings: found } = await build.esbuild.transform(contents, {
            loader: "ts",
            sourcefile: file,
            sourcemap: build.initialOptions.sourcemap ? "inline" : false,
            target: build.initialOptions.target,
            supported: build.initialOptions.supported,
            tsconfigRaw: { compilerOptions: COMPILER_OPTIONS },
            logLevel: "silent",
          });
          return { contents: code, loader: "js", errors, warnings: [...warnings, ...found] };
        } catch (error) {
          if (error && Array.isArray(error.errors)) {
            return { errors: [...errors, ...error.errors], warnings };
          }
          throw error;
        }
      }
    },
  };
}

function forbidden(args) {
  return {
    errors: [
      {
        text: `${path.relative(repoRoot, args.importer)} imports ${args.path}, which belongs to the Solid UI. Run "pnpm check:imports" for the import chain.`,
      },
    ],
  };
}
