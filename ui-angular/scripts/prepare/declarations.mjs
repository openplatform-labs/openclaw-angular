import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { createImportGraph, mirrorOf, projectRoot, repoRoot } from "../import-graph.mjs";

/**
 * ui/src types reach the whole server through src/config, about 14,000 files. Following server
 * imports only this many hops keeps the types pages use and drops the rest to `any`.
 */
const SERVER_IMPORT_HOPS = 3;

const isServerFile = (file) => !/^(?:ui|packages)\//u.test(path.relative(repoRoot, file));

export function collectDeclarationSources(roots, graph = createImportGraph({ substitute: false })) {
  const hops = new Map(roots.map((file) => [file, 0]));
  const queue = [...roots];
  for (const file of queue) {
    if (!/\.[cm]?ts$/u.test(file) || file.endsWith(".d.ts")) {
      continue;
    }
    for (const { target } of graph.edges(file)) {
      if (!target || hops.has(target) || !/\.[cm]?ts$/u.test(target)) {
        continue;
      }
      const count = hops.get(file) + (isServerFile(target) ? 1 : 0);
      if (count <= SERVER_IMPORT_HOPS) {
        hops.set(target, count);
        queue.push(target);
      }
    }
  }
  return [...hops.keys()];
}

/** Extension manifests that ui/src collects with import.meta.glob and Angular code imports by name. */
export function listManifests() {
  const extensions = path.join(repoRoot, "extensions");
  return fs.readdirSync(extensions).flatMap((name) => {
    const directory = path.join(extensions, name);
    return fs.statSync(directory).isDirectory()
      ? fs
          .readdirSync(directory)
          .filter((file) => /^control-ui\..*\.json$/u.test(file))
          .map((file) => path.join(directory, file))
      : [];
  });
}

export function copyManifests(output) {
  for (const file of listManifests()) {
    const target = path.join(mirrorOf(output), path.relative(repoRoot, file));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file, target);
  }
}

export function generateDeclarations(roots, output) {
  const mirror = mirrorOf(output);
  const graph = createImportGraph({ substitute: false, generated: output });
  const sources = new Set(collectDeclarationSources(roots, graph));
  const options = {
    target: ts.ScriptTarget.ES2023,
    lib: ["lib.es2023.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    module: ts.ModuleKind.Preserve,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    noUncheckedIndexedAccess: true,
    declaration: true,
    emitDeclarationOnly: true,
    allowImportingTsExtensions: true,
    skipLibCheck: true,
    types: [],
    rootDir: repoRoot,
    outDir: mirror,
  };
  const host = ts.createCompilerHost(options);
  // Bare imports resolve as if the importer lived in ui-angular; the repo has no install.
  const packageImporter = path.join(projectRoot, "generated", "importer.ts");
  const packageCache = new Map();
  const resolvePackage = (specifier) => {
    if (!packageCache.has(specifier)) {
      packageCache.set(
        specifier,
        ts.resolveModuleName(specifier, packageImporter, options, host).resolvedModule,
      );
    }
    return packageCache.get(specifier);
  };
  host.resolveModuleNameLiterals = (literals, containingFile) =>
    literals.map(({ text }) => {
      if (containingFile.includes("/node_modules/")) {
        return ts.resolveModuleName(text, containingFile, options, host);
      }
      const target = graph.resolve(text, containingFile);
      if (target) {
        if (sources.has(target)) {
          return { resolvedModule: { resolvedFileName: target, extension: path.extname(target) } };
        }
        const declaration = target.replace(/\.js$/u, ".d.ts");
        return target.startsWith(mirror) && ts.sys.fileExists(declaration)
          ? { resolvedModule: { resolvedFileName: declaration, extension: ".d.ts" } }
          : { resolvedModule: undefined };
      }
      return { resolvedModule: text.startsWith(".") ? undefined : resolvePackage(text) };
    });
  const program = ts.createProgram([...sources], options, host);
  let written = 0;
  const writeFile = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    written += 1;
  };
  for (const file of sources) {
    const source = program.getSourceFile(file);
    if (source && !source.isDeclarationFile) {
      // forceDtsEmit: references cut above would otherwise suppress a whole file.
      program.emit(source, writeFile, undefined, true, undefined, true);
    }
  }
  return { sources: sources.size, written };
}
