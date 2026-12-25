import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import {
  createImportGraph,
  isForbiddenEdge,
  isInstalled,
  listUiModules,
  moduleUrlLiteral,
  packageName,
  parseModule,
  projectRoot,
  registeredSubstitutes,
  repoRoot,
  workerUrlLiteral,
} from "./import-graph.mjs";

const USAGE = `Usage: pnpm check:imports [--list [text] | --explain <ui/src module>...]

  (no options)  fail when src/ reaches the Solid UI, a package that is not installed or
                Vite-only syntax, or when a substitute is missing or incomplete
  --list        print the ui/src modules that Angular code may import
  --explain     say whether a module may be imported and show the blocking chain`;

const appRoot = path.join(projectRoot, "src") + path.sep;

/** Vite rewrites these expressions; the Angular build leaves them broken. */
function viteOnlySyntax(file) {
  const text = fs.readFileSync(file, "utf8");
  if (!text.includes("import.meta")) {
    return [];
  }
  const found = new Set();
  const workers = new Set();
  const visit = (node) => {
    const worker = workerUrlLiteral(node);
    if (worker && !file.startsWith(appRoot)) {
      // The build plugin bundles workers of ui/src; the graph follows them like imports.
      workers.add(worker);
    }
    const url = moduleUrlLiteral(node);
    if (url && !workers.has(url)) {
      found.add("new URL(..., import.meta.url)");
    } else if (
      ts.isPropertyAccessExpression(node) &&
      ts.isMetaProperty(node.expression) &&
      node.name.text === "glob"
    ) {
      found.add("import.meta.glob");
    }
    ts.forEachChild(node, visit);
  };
  visit(parseModule(file, text));
  return [...found];
}

/** Why the bundler cannot follow an edge, if it cannot. */
function unresolvedImport({ specifier, target, typeOnly }) {
  if (target || typeOnly || specifier.startsWith("node:")) {
    return undefined;
  }
  if (/^(?:\.|virtual:)/u.test(specifier)) {
    return { reason: `imports ${specifier}, which does not exist` };
  }
  return isInstalled(specifier)
    ? undefined
    : {
        reason: `imports ${specifier}, but that package is not installed in ui-angular`,
        missingPackage: packageName(specifier),
      };
}

const graph = createImportGraph();
const relative = (file) => path.relative(repoRoot, file);

/** Everything the bundler would follow from the entries, with the reason for each violation. */
function findViolations(entries, { strictTypes = false } = {}) {
  const violations = [];
  const own = new Set(strictTypes ? entries : []);
  const parents = graph.walk(entries, (edge, file) => {
    const forbidden = isForbiddenEdge(edge);
    // Type-only imports vanish at run time, but app code should not name Solid modules at all.
    if (forbidden && (!edge.typeOnly || own.has(file))) {
      violations.push({ file, reason: `imports ${edge.specifier}` });
    }
    const unresolved = forbidden ? undefined : unresolvedImport(edge);
    if (unresolved) {
      violations.push({ file, ...unresolved });
    }
    return edge.typeOnly || forbidden;
  });
  for (const file of parents.keys()) {
    if (!/\.[cm]?ts$/u.test(file) || file.endsWith(".d.ts") || !fs.existsSync(file)) {
      continue;
    }
    for (const syntax of viteOnlySyntax(file)) {
      violations.push({ file, reason: `uses ${syntax}, which only Vite transforms` });
    }
  }
  return violations.map(({ file, ...violation }) => ({
    ...violation,
    chain: graph.trail(file, parents),
  }));
}

/** Names a module exports at run time, following `export *` inside the repo and ui-angular. */
function runtimeExports(file, seen = new Set()) {
  const names = new Set();
  if (seen.has(file) || !/\.[cm]?tsx?$/u.test(file) || file.endsWith(".d.ts")) {
    return names;
  }
  seen.add(file);
  const addBinding = (name) => {
    if (ts.isIdentifier(name)) {
      names.add(name.text);
    } else {
      name.elements.forEach((element) => element.name && addBinding(element.name));
    }
  };
  for (const statement of parseModule(file).statements) {
    const modifiers = ts.canHaveModifiers(statement) ? (ts.getModifiers(statement) ?? []) : [];
    const has = (kind) => modifiers.some((modifier) => modifier.kind === kind);
    if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      const clause = statement.exportClause;
      if (!clause) {
        const target = graph.resolve(statement.moduleSpecifier.text, file);
        for (const name of target ? runtimeExports(target, seen) : []) {
          names.add(name);
        }
      } else if (ts.isNamedExports(clause)) {
        clause.elements
          .filter((element) => !element.isTypeOnly)
          .forEach((element) => names.add(element.name.text));
      } else {
        names.add(clause.name.text);
      }
    } else if (ts.isExportAssignment(statement)) {
      names.add("default");
    } else if (
      has(ts.SyntaxKind.ExportKeyword) &&
      !has(ts.SyntaxKind.DeclareKeyword) &&
      !ts.isInterfaceDeclaration(statement) &&
      !ts.isTypeAliasDeclaration(statement)
    ) {
      if (has(ts.SyntaxKind.DefaultKeyword)) {
        names.add("default");
      } else if (ts.isVariableStatement(statement)) {
        statement.declarationList.declarations.forEach(({ name }) => addBinding(name));
      } else if (statement.name) {
        names.add(statement.name.text);
      }
    }
  }
  return names;
}

/** A substitute must exist and export what importable modules read from the module it replaces. */
function findSubstituteProblems(entries) {
  const problems = [];
  const offered = new Map();
  for (const { source, substitute } of registeredSubstitutes) {
    const missing = [source, substitute].filter((file) => !fs.existsSync(file));
    if (missing.length === 0) {
      offered.set(substitute, runtimeExports(substitute));
    }
    for (const file of missing) {
      problems.push({
        chain: [relative(source), relative(substitute)],
        reason: `scripts/substitutes.json names ${relative(file)}, which does not exist`,
      });
    }
  }
  const { neutral } = graph.partition(listUiModules());
  const parents = graph.walk(
    [...entries, ...neutral],
    (edge) => edge.typeOnly || isForbiddenEdge(edge),
  );
  for (const file of parents.keys()) {
    if (!/\.[cm]?ts$/u.test(file) || file.endsWith(".d.ts")) {
      continue;
    }
    for (const edge of graph.edges(file)) {
      const names = edge.typeOnly ? undefined : offered.get(edge.target);
      const absent = names ? edge.names.filter((name) => !names.has(name)) : [];
      if (absent.length > 0) {
        problems.push({
          chain: [relative(file), relative(edge.target)],
          reason: `the substitute does not export ${absent.join(", ")}`,
        });
      }
    }
  }
  return problems;
}

/** One entry per missing package, however many modules import it. */
function mergeMissingPackages(violations) {
  const merged = new Map();
  for (const violation of violations) {
    const key = violation.missingPackage ?? Symbol("other");
    const first = merged.get(key);
    if (first) {
      first.others += 1;
    } else {
      merged.set(key, { ...violation, others: 0 });
    }
  }
  return [...merged.values()].map(({ others, reason, ...violation }) => ({
    ...violation,
    reason: others > 0 ? `${reason} (${others} more import(s) of it)` : reason,
  }));
}

function print({ chain, reason }) {
  console.error(`\n  ${chain.join("\n    > ")}\n    ${reason}`);
}

function explain(names) {
  let blocked = false;
  for (const name of names) {
    const file = [name, `ui/src/${name}`, name.replace(/^@ui\//u, "ui/src/")]
      .map((candidate) => path.resolve(repoRoot, candidate))
      .find((candidate) => fs.statSync(candidate, { throwIfNoEntry: false })?.isFile());
    if (!file) {
      throw new Error(`No such module: ${name}`);
    }
    const [violation] = file.endsWith(".tsx")
      ? [{ chain: [relative(file)], reason: "is a Solid component" }]
      : findViolations([file]);
    if (violation) {
      blocked = true;
      console.error(`${relative(file)}: blocked`);
      print(violation);
    } else {
      console.log(`${relative(file)}: allowed`);
    }
  }
  return !blocked;
}

function list(text = "") {
  const { neutral } = graph.partition(listUiModules());
  for (const file of neutral.map(relative).toSorted()) {
    if (file.includes(text)) {
      console.log(file.replace(/^ui\/src\//u, "@ui/"));
    }
  }
}

/** A comment may name the original of a rule. */
function usesUiSource(css) {
  const rules = css.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, "");
  return /ui\/src\//u.test(rules);
}

function check() {
  const source = path.join(projectRoot, "src");
  const entries = fs
    .readdirSync(source, { recursive: true })
    .filter((file) => file.endsWith(".ts"))
    .map((file) => path.join(source, file));
  const styles = fs
    .readdirSync(source, { recursive: true })
    .filter((file) => /\.(?:css|scss)$/u.test(file))
    .filter((file) => usesUiSource(fs.readFileSync(path.join(source, file), "utf8")))
    .map((file) => ({ chain: [`ui-angular/src/${file}`], reason: "references ui/src styles" }));
  const violations = [
    ...findSubstituteProblems(entries),
    ...mergeMissingPackages(findViolations(entries, { strictTypes: true })),
    ...styles,
  ];
  if (violations.length > 0) {
    console.error(`check:imports found ${violations.length} problem(s).`);
    violations.forEach(print);
    return false;
  }
  console.log(`check:imports passed for ${entries.length} files in ui-angular/src.`);
  return true;
}

const [option, ...rest] = process.argv.slice(2);
let ok = true;
if (option === undefined) {
  ok = check();
} else if (option === "--list") {
  list(rest[0]);
} else if (option === "--explain" && rest.length > 0) {
  ok = explain(rest);
} else {
  console.error(USAGE);
  ok = false;
}
process.exitCode = ok ? 0 : 1;
