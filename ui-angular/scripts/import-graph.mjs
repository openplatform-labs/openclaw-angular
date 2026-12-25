import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const repoRoot = path.resolve(projectRoot, "..");
/** Written by prepare-ui.mjs. */
export const generatedDirectory = path.join(projectRoot, "generated");
/** Mirrors the repo layout: type declarations, plus the artifacts the repo generates in place. */
export const mirrorOf = (directory) => path.join(directory, "repo");
export const localesOf = (directory) => path.join(directory, "locales");
const generatedRoot = mirrorOf(generatedDirectory);

/**
 * Solid seams with an Angular implementation of the same exports: repo path to ui-angular path.
 * Everything else in ui/src is used unchanged. The one entry of a package keeps its schemas out of
 * the first load.
 */
export const registeredSubstitutes = Object.entries(
  JSON.parse(fs.readFileSync(path.join(projectRoot, "scripts/substitutes.json"), "utf8")),
).map(([source, substitute]) => ({
  source: path.join(repoRoot, source),
  substitute: path.join(projectRoot, substitute),
}));

// An entry without its file leaves the Solid original in place, which check:imports reports.
const SUBSTITUTES = new Map(
  registeredSubstitutes
    .filter(({ substitute }) => isFile(substitute))
    .map(({ source, substitute }) => [source, substitute]),
);

export const substituteFiles = [...SUBSTITUTES.values()];

const LOCALE_PREFIX = "virtual:openclaw-control-ui-locale/";

/** Third-party modules that belong to the Solid UI. */
export function isForbiddenPackage(specifier) {
  return /^(?:solid-js|@solidjs|@zag-js)(?:\/|$)/u.test(specifier);
}

export const packageName = (specifier) =>
  specifier.split("/", specifier.startsWith("@") ? 2 : 1).join("/");

/**
 * Whether ui-angular has the package a bare specifier names. Subpaths are not checked. NODE_PATH
 * does not count: the pnpm command shims point it at every package in the store.
 */
export function isInstalled(specifier) {
  const name = packageName(specifier);
  for (let directory = projectRoot; ; directory = path.dirname(directory)) {
    if (fs.existsSync(path.join(directory, "node_modules", name))) {
      return true;
    }
    if (directory === path.dirname(directory)) {
      return false;
    }
  }
}

export function parseModule(file, text = fs.readFileSync(file, "utf8")) {
  return ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    false,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

/** The literal of `new URL("...", import.meta.url)`. */
export function moduleUrlLiteral(node) {
  return node &&
    ts.isNewExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "URL" &&
    node.arguments?.length === 2 &&
    ts.isStringLiteralLike(node.arguments[0]) &&
    ts.isPropertyAccessExpression(node.arguments[1]) &&
    ts.isMetaProperty(node.arguments[1].expression) &&
    node.arguments[1].name.text === "url"
    ? node.arguments[0]
    : undefined;
}

/** The literal of `new Worker(new URL("...", import.meta.url))`, which the build plugin bundles. */
export function workerUrlLiteral(node) {
  return ts.isNewExpression(node) &&
    ts.isIdentifier(node.expression) &&
    /^(?:Shared)?Worker$/u.test(node.expression.text)
    ? moduleUrlLiteral(node.arguments?.[0])
    : undefined;
}

function readPathAliases() {
  const { config, error } = ts.readConfigFile(
    path.join(projectRoot, "tsconfig.json"),
    ts.sys.readFile,
  );
  if (error) {
    throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
  }
  return Object.entries(config.compilerOptions?.paths ?? {})
    .map(([key, [target]]) => {
      const star = key.indexOf("*");
      return star < 0
        ? { exact: key, target }
        : { prefix: key.slice(0, star), suffix: key.slice(star + 1), target };
    })
    .toSorted((a, b) => (b.prefix?.length ?? Infinity) - (a.prefix?.length ?? Infinity));
}

function isFile(file) {
  return fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
}

function resolveFile(base) {
  const stem = base.replace(/\.([cm]?)jsx?$/u, "");
  const candidates = [
    base,
    `${stem}.ts`,
    `${stem}.tsx`,
    `${stem}.mts`,
    `${stem}.d.ts`,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.d.ts`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ];
  return candidates.find(isFile);
}

/** The modules of a workspace package see each other as written; a substitute is for its users. */
function inSamePackage(target, importer) {
  const [root, name] = path.relative(repoRoot, target).split(path.sep);
  return root === "packages" && importer.startsWith(path.join(repoRoot, root, name) + path.sep);
}

/**
 * `substitute: false` shows the repo as written, which is what its type declarations need.
 * `generated` is the directory to read generated modules from, while a new one is being built.
 */
export function createImportGraph({ substitute = true, generated = generatedDirectory } = {}) {
  const aliases = readPathAliases();
  const parsed = new Map();

  /** The source file wins; repo-generated artifacts only exist in the mirror. */
  function resolveRepoFile(base) {
    const source = resolveFile(base);
    const relative = path.relative(repoRoot, base);
    if (source || relative.startsWith("..")) {
      return source;
    }
    const mirrored = path.join(mirrorOf(generated), relative);
    return isFile(mirrored) && !mirrored.endsWith(".d.ts") ? mirrored : undefined;
  }

  function resolve(specifier, importer) {
    const target = resolveSource(specifier, importer);
    const replacement = substitute && target ? SUBSTITUTES.get(target) : undefined;
    return replacement && !inSamePackage(target, importer) ? replacement : target;
  }

  function resolveSource(specifier, importer) {
    if (specifier.startsWith(".")) {
      return resolveRepoFile(path.resolve(path.dirname(importer), specifier));
    }
    if (specifier.startsWith(LOCALE_PREFIX)) {
      return path.join(localesOf(generated), `${specifier.slice(LOCALE_PREFIX.length)}.js`);
    }
    for (const alias of aliases) {
      let target;
      if (alias.exact !== undefined) {
        target = alias.exact === specifier ? alias.target : undefined;
      } else if (
        specifier.startsWith(alias.prefix) &&
        specifier.endsWith(alias.suffix) &&
        specifier.length > alias.prefix.length + alias.suffix.length
      ) {
        const value = specifier.slice(alias.prefix.length, specifier.length - alias.suffix.length);
        target = alias.target.replace("*", () => value);
      }
      if (target) {
        // tsconfig points the type checker at the mirror; the code itself comes from the repo.
        const absolute = path.resolve(projectRoot, target);
        const mirrored = path.relative(generatedRoot, absolute);
        return mirrored.startsWith("..")
          ? resolveFile(absolute)
          : resolveRepoFile(path.join(repoRoot, mirrored));
      }
    }
    return undefined;
  }

  /** Every edge the compiler follows, including type-only and dynamic imports and workers. */
  function edges(file) {
    const cached = parsed.get(file);
    if (cached) {
      return cached;
    }
    const source = parseModule(file);
    const found = [];
    const add = (node, typeOnly, bindings) => {
      if (node && ts.isStringLiteralLike(node)) {
        const target = resolve(node.text.split("?", 1)[0], file);
        found.push({ specifier: node.text, typeOnly, target, names: runtimeNames(bindings) });
      }
    };
    const runtimeNames = (bindings) =>
      bindings !== undefined && "elements" in bindings
        ? bindings.elements
            .filter((element) => !element.isTypeOnly)
            .map((element) => (element.propertyName ?? element.name).text)
        : [];
    const everyNamedIsType = (bindings) =>
      bindings !== undefined &&
      "elements" in bindings &&
      bindings.elements.length > 0 &&
      bindings.elements.every((element) => element.isTypeOnly);
    const visit = (node) => {
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause;
        add(
          node.moduleSpecifier,
          clause !== undefined &&
            (clause.isTypeOnly || (!clause.name && everyNamedIsType(clause.namedBindings))),
          clause?.namedBindings,
        );
      } else if (ts.isExportDeclaration(node)) {
        add(
          node.moduleSpecifier,
          node.isTypeOnly || everyNamedIsType(node.exportClause),
          node.exportClause,
        );
      } else if (ts.isImportTypeNode(node)) {
        add(ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined, true);
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword
      ) {
        add(node.arguments[0], false);
      } else {
        add(workerUrlLiteral(node), false);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    parsed.set(file, found);
    return found;
  }

  /** Breadth-first walk. `visitEdge` returns true to stop that branch. */
  function walk(entries, visitEdge) {
    const parents = new Map(entries.map((entry) => [entry, undefined]));
    const queue = [...entries];
    for (const file of queue) {
      if (!isSourceModule(file)) {
        continue;
      }
      for (const edge of edges(file)) {
        if (visitEdge?.(edge, file) || !edge.target || parents.has(edge.target)) {
          continue;
        }
        parents.set(edge.target, file);
        queue.push(edge.target);
      }
    }
    return parents;
  }

  function trail(file, parents) {
    const chain = [];
    for (let current = file; current; current = parents.get(current)) {
      chain.unshift(path.relative(repoRoot, current));
    }
    return chain;
  }

  /** Splits modules by whether their runtime closure reaches Solid or a .tsx file. */
  function partition(files) {
    const runtime = walk(files, (edge) => edge.typeOnly || isForbiddenEdge(edge));
    const importers = new Map();
    const blocked = new Set();
    for (const file of runtime.keys()) {
      if (!isSourceModule(file)) {
        continue;
      }
      for (const edge of edges(file)) {
        if (edge.typeOnly) {
          continue;
        }
        if (isForbiddenEdge(edge)) {
          blocked.add(file);
        } else if (edge.target) {
          importers.set(edge.target, [...(importers.get(edge.target) ?? []), file]);
        }
      }
    }
    for (const file of blocked) {
      importers.get(file)?.forEach((importer) => blocked.add(importer));
    }
    return {
      neutral: files.filter((file) => !blocked.has(file)),
      blocked: files.filter((file) => blocked.has(file)),
    };
  }

  return { edges, resolve, walk, trail, partition };
}

function isSourceModule(file) {
  return /\.[cm]?tsx?$/u.test(file) && !file.endsWith(".d.ts");
}

export function isForbiddenEdge(edge) {
  return isForbiddenPackage(edge.specifier) || Boolean(edge.target?.endsWith(".tsx"));
}

/** Every ui/src module that is neither a test nor test support. */
export function listUiModules() {
  const root = path.join(repoRoot, "ui", "src");
  return fs
    .readdirSync(root, { recursive: true })
    .filter(
      (file) =>
        file.endsWith(".ts") &&
        !/\.d\.ts$|\.(?:test|e2e|test-support|test-helpers)\.|(?:^|\/)(?:test|e2e|test-helpers|test-support)\/|test-support\.ts$/u.test(
          file,
        ),
    )
    .map((file) => path.join(root, file))
    .toSorted();
}

/** Reusable helpers of the ui/src tests. Specs may import them; app code may not. */
export function listUiTestHelpers() {
  const root = path.join(repoRoot, "ui", "src", "test-helpers");
  return fs
    .readdirSync(root, { recursive: true })
    .filter((file) => file.endsWith(".ts") && !/\.d\.ts$|\.test\.ts$/u.test(file))
    .map((file) => path.join(root, file))
    .toSorted();
}

/** Repo modules that ui-angular/src imports by name, other than ui/src and its tests. */
export function listAppImports(graph = createImportGraph()) {
  const root = path.join(projectRoot, "src");
  const files = fs
    .readdirSync(root, { recursive: true })
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".d.ts"))
    .map((file) => path.join(root, file));
  const targets = files.flatMap((file) => graph.edges(file).map(({ target }) => target));
  return [...new Set(targets)]
    .filter(
      (target) =>
        target &&
        /(?<!\.test|\.d)\.ts$/u.test(target) &&
        /^(?:src|packages|extensions)\//u.test(path.relative(repoRoot, target)),
    )
    .toSorted();
}
