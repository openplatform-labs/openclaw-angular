// Finds attributes on cds-* elements in our templates that do nothing, for example
// <cds-button tooltiptext="Add">. Angular checks [bound] names and all values, but it lets unknown
// attributes without brackets pass.
//   node src/app/shared/carbon/check-templates.mjs [files]     all of src without files
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as angular from "@angular/compiler";
import ts from "typescript";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, "../../..");
const HTML =
  /^(id|class|style|title|slot|part|role|tabindex|hidden|inert|lang|dir|translate|draggable|popover|spellcheck|(aria|data|i18n)-[\w-]+)$/u;

const inputs = new Map();
for (const name of fs.readdirSync(path.join(here, "elements"))) {
  const text = fs.readFileSync(path.join(here, "elements", name), "utf8");
  for (const directive of text.split("@Directive(").slice(1)) {
    const [, tag] = directive.match(/selector: "([^"]+)"/u);
    inputs.set(tag, new Set([...directive.matchAll(/ set (\w+)\(/gu)].map(([, input]) => input)));
  }
}

const sourceFiles = (folder) =>
  fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /(?<!\.d)\.ts$/u.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));

/** The files that a file loads with relative imports, itself included. */
export function withImports(file, seen = new Set()) {
  if (seen.has(file) || !fs.existsSync(file)) return seen;
  seen.add(file);
  for (const { fileName } of ts.preProcessFile(fs.readFileSync(file, "utf8")).importedFiles) {
    if (/^\.{1,2}\//u.test(fileName)) {
      withImports(path.resolve(path.dirname(file), fileName.replace(/(\.ts)?$/u, ".ts")), seen);
    }
  }
  return seen;
}

function templatesOf(file) {
  const text = fs.readFileSync(file, "utf8");
  const found = [];
  if (!/<cds-|templateUrl/u.test(text)) return found;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteralLike(node.initializer)) {
      const name = node.name.getText(source);
      const start = node.initializer.getStart(source) + 1;
      if (name === "template") found.push({ file, text, start, end: node.initializer.end - 1 });
      if (name === "templateUrl") {
        const html = path.resolve(path.dirname(file), node.initializer.text);
        const content = fs.readFileSync(html, "utf8");
        found.push({ file: html, text: content, start: 0, end: content.length });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const plain = (name) => name.replaceAll("-", "").toLowerCase();

/** Attributes that our own directives take, such as appTooltip. */
function ownAttributes() {
  const names = new Set();
  for (const file of sourceFiles(src)) {
    if (path.dirname(file) === path.join(here, "elements")) continue;
    const text = fs.readFileSync(file, "utf8");
    if (!text.includes("@Directive(")) continue;
    for (const [, name] of text.matchAll(/\[([\w-]+)\]/gu)) names.add(name);
    for (const [, name] of text.matchAll(/(\w+)\s*=\s*(?:input|model)\b/gu)) names.add(name);
  }
  return names;
}

export function checkTemplates(files = sourceFiles(src)) {
  const problems = [];
  let own;
  for (const { file, text, start, end } of files.flatMap(templatesOf)) {
    // Read in place, so that line numbers are those of the file.
    const { nodes } = angular.parseTemplate(text, file, {
      range: { startPos: start, endPos: end, startLine: 0, startCol: 0 },
      escapedString: !file.endsWith(".html"),
    });
    const report = (tag, span, name) => {
      const known = inputs.get(tag);
      if (!known || known.has(name) || HTML.test(name)) return;
      const meant = [...known].find((input) => plain(input) === plain(name));
      if (!meant && (own ??= ownAttributes()).has(name)) return;
      const line = text.slice(0, span.start.offset).split("\n").length;
      const advice = meant ? `write ${meant}` : "it has no such property";
      problems.push(`${path.relative(process.cwd(), file)}:${line} <${tag} ${name}>: ${advice}`);
    };
    class Visitor extends angular.TmplAstRecursiveVisitor {
      visitElement(element) {
        for (const { name, sourceSpan } of element.attributes) {
          report(element.name, sourceSpan, name);
        }
        // [attr.helper-text] would work, but nothing checks its value.
        for (const { name, type, sourceSpan } of element.inputs) {
          if (type === angular.BindingType.Attribute) report(element.name, sourceSpan, name);
        }
        super.visitElement(element);
      }
    }
    angular.tmplAstVisitAll(new Visitor(), nodes);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2).map((file) => path.resolve(file));
  const problems = checkTemplates(files.length > 0 ? files : undefined);
  problems.forEach((problem) => console.error(problem));
  process.exitCode = problems.length > 0 ? 1 : 0;
}
