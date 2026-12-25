import fs from "node:fs";
import path from "node:path";
import { isBuiltin } from "node:module";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { createImportGraph, isInstalled } from "../import-graph.mjs";

/**
 * Bundles a repo TypeScript script so it runs without a repo install. The output lives in
 * ui-angular, so third-party imports resolve from ui-angular/node_modules.
 * `replace` maps an import specifier to substitute module source, `editEntry` changes the text of
 * the script itself, and `output` is the directory being prepared.
 */
export async function runRepoScript({
  entry,
  name,
  output,
  replace = {},
  editEntry = (text) => text,
  keepSourceUrls = false,
}) {
  const graph = createImportGraph({ generated: output });
  const directory = path.join(output, ".scripts");
  const outfile = path.join(directory, `${name}.mjs`);
  fs.mkdirSync(directory, { recursive: true });
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node24",
    logLevel: "error",
    plugins: [
      {
        name: "repo-script",
        setup(context) {
          context.onResolve({ filter: /.*/ }, (args) => {
            if (args.kind === "entry-point") {
              return undefined;
            }
            if (Object.hasOwn(replace, args.path)) {
              return { path: args.path, namespace: "replacement" };
            }
            const target = graph.resolve(args.path, args.importer);
            if (target) {
              return { path: target };
            }
            if (args.path.startsWith(".")) {
              return undefined;
            }
            return isBuiltin(args.path) || isInstalled(args.path)
              ? { path: args.path, external: true }
              : { path: args.path, namespace: "not-installed" };
          });
          // Scripts import server modules whose packages they never call. Fail only on use.
          context.onLoad({ filter: /.*/, namespace: "not-installed" }, (args) => ({
            contents: `module.exports = new Proxy({}, {
              get(_target, key) {
                if (key === "__esModule" || typeof key === "symbol") return undefined;
                throw new Error(${JSON.stringify(`${args.path} is not installed in ui-angular`)});
              },
            });`,
            loader: "js",
          }));
          context.onLoad({ filter: /.*/, namespace: "replacement" }, (args) => ({
            contents: replace[args.path],
            loader: "js",
          }));
          if (keepSourceUrls) {
            context.onLoad({ filter: /\.m?ts$/ }, (args) => {
              const text = fs.readFileSync(args.path, "utf8");
              return {
                contents: (args.path === entry ? editEntry(text) : text).replaceAll(
                  "import.meta.url",
                  JSON.stringify(pathToFileURL(args.path).href),
                ),
                loader: "ts",
              };
            });
          }
        },
      },
    ],
  });
  return import(pathToFileURL(outfile).href);
}
