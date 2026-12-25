// Writes ./elements/*.ts: one Angular directive for each Carbon element, with one typed input for
// each public property. Run it again after an update of @carbon/web-components:
//   node src/app/shared/carbon/generate.mjs            write the files
//   node src/app/shared/carbon/generate.mjs --check    fail when a file is out of date
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import ts from "typescript";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "elements");
const PACKAGE = "@carbon/web-components";
const packageDir = path.dirname(createRequire(import.meta.url).resolve(`${PACKAGE}/package.json`));

// Left out: previews, internal helpers, the "fluid" form style, and names that Carbon has replaced.
const SKIPPED_FOLDERS = /^(fluid-|feature-flags$|slug$|ai-skeleton$)/u;
const SKIPPED_ELEMENTS = /-(preview|storybook)-|^cds-page-header-scroller$/u;

// Two-way bindings: [element, property, event, value]. The value is read from the element, because
// events of nested elements bubble to it as well. Carbon sets the property before the event reaches
// us, except where a value is given here.
const MODELS = [
  ["cds-accordion-item", "open", "cds-accordion-item-toggled"],
  ["cds-actionable-notification", "open", "cds-notification-closed"],
  ["cds-checkbox", "checked", "cds-checkbox-changed"],
  ["cds-combo-box", "value", "cds-combo-box-selected"],
  ["cds-content-switcher", "value", "cds-content-switcher-selected"],
  ["cds-date-picker", "value", "cds-date-picker-changed", "isoDates($event.detail.selectedDates)"],
  ["cds-dropdown", "value", "cds-dropdown-selected"],
  ["cds-expandable-tile", "expanded", "cds-expandable-tile-toggled"],
  ["cds-inline-notification", "open", "cds-notification-closed"],
  ["cds-modal", "open", "cds-modal-closed"],
  ["cds-multi-select", "value", "cds-multi-select-selected"],
  ["cds-number-input", "value", "cds-number-input"],
  ["cds-pagination", "page", "cds-pagination-changed-current"],
  ["cds-pagination", "page", "cds-page-sizes-select-changed"], // Back to page 1.
  ["cds-pagination", "pageSize", "cds-page-sizes-select-changed"],
  ["cds-password-input", "value", "input"],
  ["cds-popover", "open", "cds-popover-closed"],
  ["cds-radio-button-group", "value", "cds-radio-button-group-changed"],
  ["cds-search", "value", "cds-search-input", "$event.detail.value"],
  ["cds-select", "value", "cds-select-selected"],
  ["cds-selectable-tag", "selected", "cds-selectable-tag-selected"],
  ["cds-selectable-tile", "selected", "cds-selectable-tile-changed"],
  ["cds-side-panel", "open", "cds-side-panel-closed"],
  ["cds-slider", "value", "cds-slider-changed"],
  ["cds-tabs", "value", "cds-tabs-selected"],
  ["cds-text-input", "value", "input"],
  ["cds-textarea", "value", "input"],
  ["cds-toast-notification", "open", "cds-notification-closed"],
  ["cds-toggle", "toggled", "cds-toggle-changed"],
];

// Options, and the list whose `value` selects one of them. The value of an option is written as an
// attribute, because Carbon reads it as one (cds-select, cds-tabs, cds-multi-select).
const LISTS = {
  "cds-combo-box-item": "cds-combo-box",
  "cds-content-switcher-item": "cds-content-switcher",
  "cds-dropdown-item": "cds-dropdown",
  "cds-multi-select-item": "cds-multi-select",
  "cds-radio-button": "cds-radio-button-group",
  "cds-select-item": "cds-select",
  "cds-tab": "cds-tabs",
};

// Private fields of Carbon that we have to set. carbon-elements.spec.ts notices when one is gone.
const FIELDS = {
  // For the value "" Carbon selects its placeholder, by a random name. An option with the value "",
  // such as "Default", would never be shown. Under this name it is.
  "cds-select": { _placeholderItemValue: "" },
};

// Texts that Carbon declares as boolean or any, and types that the manifest only names.
const TYPES = {
  "cds-checkbox.warnText": "string",
  "cds-code-snippet.wrapText": "boolean",
  "cds-copy-button.buttonClassName": "string",
  "cds-radio-button-group.helperText": "string",
  "cds-side-panel.labelText": "string",
  "cds-stack.gap": "string | number",
  "cds-tab.tabTitle": "string",
  "cds-table.size": '"xs" | "sm" | "md" | "lg" | "xl"',
  "cds-toggle.warnText": "string",
  "cds-tree-node.href": "string",
  "cds-user-avatar.image": "string",
  "cds-user-avatar.imageDescription": "string",
  "cds-user-avatar.name": "string",
  "cds-user-avatar.tooltipText": "string",
};

// event.detail, read from Carbon's source: the manifest does not have it. Others are "unknown".
const CLOSED = "{ triggeredBy: EventTarget | null }";
const ITEM = "{ item: HTMLElement & { value: string } }";
const OPEN = "{ open: boolean }";
const DETAILS = {
  "cds-accordion-item-beingtoggled": OPEN,
  "cds-accordion-item-toggled": OPEN,
  "cds-checkbox-changed": "{ checked: boolean }",
  "cds-combo-box-beingselected": ITEM,
  "cds-combo-box-beingtoggled": OPEN,
  "cds-combo-box-selected": ITEM,
  "cds-combo-box-toggled": OPEN,
  "cds-contained-list-item-click": "{ item: HTMLElement }",
  "cds-content-switcher-beingselected": ITEM,
  "cds-content-switcher-selected": ITEM,
  "cds-date-picker-changed": "{ selectedDates: Date[] }",
  "cds-dialog-beingclosed": CLOSED,
  "cds-dialog-closed": CLOSED,
  "cds-dismissible-tag-beingclosed": CLOSED,
  "cds-dismissible-tag-closed": CLOSED,
  "cds-dropdown-beingselected": ITEM,
  "cds-dropdown-beingtoggled": OPEN,
  "cds-dropdown-selected": ITEM,
  "cds-dropdown-toggled": OPEN,
  "cds-expandable-tile-beingtoggled": "{ expanded: boolean }",
  "cds-expandable-tile-toggled": "{ expanded: boolean }",
  "cds-modal-beingclosed": CLOSED,
  "cds-modal-closed": CLOSED,
  "cds-multi-select-beingselected": ITEM,
  "cds-multi-select-beingtoggled": OPEN,
  "cds-multi-select-selected": ITEM,
  "cds-multi-select-toggled": OPEN,
  "cds-notification-beingclosed": CLOSED,
  "cds-notification-closed": CLOSED,
  "cds-number-input": '{ value: string | number; direction: "up" | "down" }',
  "cds-page-sizes-select-changed": "{ page: number; pageSize: number }",
  "cds-pagination-changed-current": "{ page: number; pageSize: number }",
  "cds-popover-beingclosed": CLOSED,
  "cds-radio-button-group-changed": "{ value: string; name: string }",
  "cds-search-input": "{ value: string }",
  "cds-select-selected": "{ value: string }",
  "cds-selectable-tag-beingselected": CLOSED,
  "cds-selectable-tag-selected": CLOSED,
  "cds-selectable-tile-changed": "{ selected: boolean }",
  "cds-side-panel-beingclosed": CLOSED,
  "cds-side-panel-closed": CLOSED,
  "cds-slider-changed": "{ value: number }",
  "cds-tabs-beingselected": ITEM,
  "cds-tabs-selected": ITEM,
  "cds-toggle-changed": "{ checked: boolean; toggled: boolean }",
};

// Events that the manifest names but the code never sends: it uses the name in the comment.
const NEVER_SENT = new Set([
  "cds-guide-banner-close", // cds-guidebanner-close
  "cds-guide-banner-toggle", // cds-guidebanner-toggle
  "cds-operational-tag-beforeselected", // cds-operational-tag-beingselected
  "cds-selectable-tag-beforeselected", // cds-selectable-tag-beingselected
]);

const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, "custom-elements.json"), "utf8"));
const folders = new Map();
for (const module of manifest.modules) {
  const folder = module.path.match(/^es\/components\/([^/]+)\//u)?.[1];
  if (!folder || SKIPPED_FOLDERS.test(folder)) continue;
  for (const declaration of module.declarations ?? []) {
    if (!declaration.customElement || !declaration.tagName || declaration.deprecated) continue;
    if (SKIPPED_ELEMENTS.test(declaration.tagName)) continue;
    const elements = folders.get(folder) ?? [];
    const events = (declaration.events ?? []).filter(({ name }) => !NEVER_SENT.has(name));
    elements.push({ ...declaration, events, file: module.path.replace(/\.js$/u, "") });
    folders.set(folder, elements);
  }
}

const program = ts.createProgram(
  [...folders.values()].flat().map(({ file }) => path.join(packageDir, `${file}.d.ts`)),
  {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    strict: true,
    skipLibCheck: true,
    types: [],
  },
);
const checker = program.getTypeChecker();
const htmlElement = checker.getDeclaredTypeOfSymbol(
  checker.resolveName("HTMLElement", undefined, ts.SymbolFlags.Interface, false),
);

// Carbon declares a few elements in this map itself, with types that cannot be changed.
const tagNameMap = checker.getDeclaredTypeOfSymbol(
  checker.resolveName("HTMLElementTagNameMap", undefined, ts.SymbolFlags.Interface, false),
);

function classType({ file }) {
  const source = program.getSourceFile(path.join(packageDir, `${file}.d.ts`));
  const symbol = checker.getExportsOfModule(checker.getSymbolAtLocation(source));
  const exported = symbol.find(({ name }) => name === "default");
  const target =
    exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
  return checker.getDeclaredTypeOfSymbol(target);
}

function typeText(type) {
  if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return undefined;
  if (type.isUnion()) {
    // "SIZE | string": the names in the enum say more than "string".
    const parts = type.types.map(typeText);
    return parts.includes(undefined) ? undefined : [...new Set(parts)].join(" | ");
  }
  if (type.isStringLiteral()) return JSON.stringify(type.value);
  if (type.isNumberLiteral()) return String(type.value);
  if (type.flags & ts.TypeFlags.BooleanLiteral) return "boolean";
  const text = checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation);
  if (!isSelfContained(text)) return undefined;
  return type.getCallSignatures().length > 0 ? `(${text})` : text;
}

// Whether a type can be written in a generated file without imports.
function isSelfContained(text) {
  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.AnyKeyword || ts.isImportTypeNode(node)) return false;
    if (
      ts.isTypeReferenceNode(node) &&
      !/^(Date|Element|HTMLElement|Intl\.\w+)$/u.test(node.typeName.getText())
    ) {
      return false;
    }
    return ts.forEachChild(node, (child) => (visit(child) ? undefined : "no")) === undefined;
  };
  return visit(ts.createSourceFile("type.ts", `type T = ${text};`, ts.ScriptTarget.ES2022, true));
}

// Enums that are written "SIZE | string" in a declaration, which TypeScript reduces to "string".
function enumText(property) {
  const node = property.valueDeclaration?.type;
  if (!node || !ts.isUnionTypeNode(node)) return undefined;
  const types = node.types.map((part) => checker.getTypeFromTypeNode(part));
  const enums = types.filter((type) => type.flags & ts.TypeFlags.EnumLike);
  return enums.length > 0 ? enums.map(typeText).join(" | ") : undefined;
}

function manifestText(member) {
  const text = member.type?.text ?? "";
  return /^(\s|\||string|number|boolean|'[^']*')+$/u.test(text) ? text : undefined;
}

function inputsOf(element) {
  const type = classType(element);
  return (element.members ?? [])
    .filter(
      ({ kind, name, privacy, static: isStatic, readonly, deprecated }) =>
        kind === "field" &&
        !isStatic &&
        !readonly &&
        !deprecated &&
        !privacy?.match(/private|protected/u) &&
        /^[a-z]/u.test(name) &&
        // title, tabIndex, ariaLabel and the like already bind without a directive.
        !htmlElement.getProperty(name),
    )
    .flatMap((member) => {
      const property = type.getProperty(member.name);
      if (!property || !member.attribute) {
        return property && !member.attribute && isSettable(property)
          ? [{ name: member.name, type: resolved(property, member) }]
          : [];
      }
      return [{ name: member.name, type: resolved(property, member) }];
    })
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

function isSettable(property) {
  const declared = property.declarations ?? [];
  const hasGetter = declared.some(ts.isGetAccessorDeclaration);
  return !hasGetter || declared.some(ts.isSetAccessorDeclaration);
}

function resolved(property, member) {
  const text =
    enumText(property) ??
    typeText(checker.getTypeOfSymbol(property)) ??
    manifestText(member) ??
    "unknown";
  if (text.includes("(") || text.includes("{")) return text.replace(/ \| undefined$/u, "");
  const parts = text
    .split("|")
    .map((part) => part.trim().replaceAll("'", '"'))
    .filter((part) => part && part !== "undefined");
  return [...new Set(parts)].join(" | ");
}

function inputType(tagName, { name, type }) {
  const fixed = TYPES[`${tagName}.${name}`];
  unusedTypes.delete(`${tagName}.${name}`);
  return { name, type: fixed ?? type };
}

// The type of the element in a template: it knows its events, and refuses the names of others.
const elementName = (tag) => `${directiveName(tag)}Dom`;

const directiveName = (tag) =>
  tag
    .split("-")
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");

const unusedTypes = new Set(Object.keys(TYPES));
const unusedLists = { ...LISTS };
const unused = new Set(MODELS.map(([tag, property]) => `${tag}.${property}`));

function directive(element) {
  const { tagName, name: className } = element;
  const inputs = inputsOf(element).map((input) => inputType(tagName, input));
  const models = MODELS.filter(([tag]) => tag === tagName);
  const events = new Set(element.events.map(({ name }) => name));
  const handlers = new Map();
  for (const [, property, event, value = `element.${property}`] of models) {
    if (event.startsWith("cds-") && !events.has(event)) {
      throw new Error(`${tagName} no longer has the event ${event}`);
    }
    const emit = `${property}Change.emit(${value})`;
    handlers.set(event, [...(handlers.get(event) ?? []), emit]);
  }
  const host = [...handlers].map(([event, emits]) => `"(${event})": "${emits.join("; ")}"`);
  const outputs = [...new Set(models.map(([, property]) => property))].map((property) => {
    const input = inputs.find(({ name }) => name === property);
    if (!input) throw new Error(`${tagName} no longer has the property ${property}`);
    unused.delete(`${tagName}.${property}`);
    return `readonly ${property}Change = output<${input.type}>();`;
  });
  if (host.some((line) => line.includes("isoDates("))) {
    outputs.push("protected readonly isoDates = isoDates;");
  }
  const isOption = Object.hasOwn(LISTS, tagName);
  delete unusedLists[tagName];
  const base = Object.values(LISTS).includes(tagName) ? "CarbonList" : "CarbonElement";
  const fields = Object.entries(FIELDS[tagName] ?? {});
  if (fields.length > 0) {
    const lines = fields.map(([name, value]) => `this.set("${name}", ${JSON.stringify(value)});`);
    outputs.push(`constructor() { super(); ${lines.join(" ")} }`);
  }
  const slots = (element.slots ?? []).map(({ name }) => name).filter(Boolean);
  const own = [...events].filter((name) => name.startsWith("cds-"));
  const notes = [
    ...(slots.length > 0 ? [`Slots: ${[...new Set(slots)].join(", ")}.`] : []),
    ...(own.length > 0 ? [`Events: ${own.join(", ")}.`] : []),
  ];
  return `${notes.length > 0 ? `/** ${notes.join(" ")} */` : ""}
@Directive({
  selector: ${JSON.stringify(tagName)},
  ${host.length > 0 ? `host: { ${host.join(", ")} },` : ""}
})
export class ${directiveName(tagName)} extends ${base}<${className}> {
  ${outputs.join("\n  ")}
  ${inputs
    .map(({ name, type }) =>
      type === "boolean"
        ? `@Input({ transform: flag }) set ${name}(value: boolean) { this.set("${name}", value); }`
        : isOption && name === "value"
          ? `@Input() set value(value: ${type}) { this.element.setAttribute("value", value); }`
          : `@Input() set ${name}(value: ${type}) { this.set("${name}", value); }`,
    )
    .join("\n  ")}
}
`;
}

function fileText(folder, elements) {
  const bodies = elements.map(directive);
  const all = bodies.join("\n");
  const events = new Set(
    elements.flatMap((element) =>
      element.events.map(({ name }) => name).filter((name) => name.startsWith("cds-")),
    ),
  );
  const mapped = elements.filter(({ tagName }) => !tagNameMap.getProperty(tagName));
  const helpers = ["CarbonElement", "CarbonList", "flag", "isoDates"].filter((name) =>
    all.includes(name),
  );
  const angular = [
    "Directive",
    ...(all.includes("@Input") ? ["Input"] : []),
    ...(all.includes("output<") ? ["output"] : []),
  ];
  return `// Written by ../generate.mjs from ${PACKAGE}. Do not edit.
import "${PACKAGE}/es/components/${folder}/index.js";
import { ${angular.join(", ")} } from "@angular/core";
${elements
  .map(({ name, file }) => `import type ${name} from "${PACKAGE}/${file}.js";`)
  .toSorted()
  .join("\n")}
import { ${[...helpers, ...(mapped.length > 0 ? ["type KnownEvents"] : [])].join(", ")} } from "../carbon-element";

${all}
${mapped
  .map(
    ({ tagName, name }) =>
      `interface ${elementName(tagName)} extends ${name} { addEventListener: KnownEvents }`,
  )
  .join("\n")}

${globals(mapped, [...events].toSorted())}`;
}

function globals(elements, events) {
  const tags = elements.map(({ tagName }) => `"${tagName}": ${elementName(tagName)};`);
  const details = events.map((name) => `"${name}": CustomEvent<${DETAILS[name] ?? "unknown"}>;`);
  const maps = [
    ...(tags.length > 0 ? [`interface HTMLElementTagNameMap { ${tags.join("\n")} }`] : []),
    ...(details.length > 0 ? [`interface HTMLElementEventMap { ${details.join("\n")} }`] : []),
  ];
  return maps.length > 0 ? `declare global { ${maps.join("\n")} }` : "";
}

const prettier = (await resolveConfig(path.join(outDir, "x.ts"))) ?? {};
const files = new Map();
for (const [folder, elements] of [...folders].toSorted(([a], [b]) => a.localeCompare(b))) {
  elements.sort((a, b) => a.tagName.localeCompare(b.tagName));
  const text = fileText(folder, elements);
  files.set(`${folder}.ts`, await format(text, { ...prettier, parser: "typescript" }));
}
const allText = [...files.values()].join("");
const missing = [
  ...unused,
  ...unusedTypes,
  ...Object.keys(unusedLists),
  ...Object.keys(DETAILS).filter((name) => !allText.includes(`"${name}": CustomEvent`)),
];
if (missing.length > 0) throw new Error(`Not in ${PACKAGE}: ${missing.join(", ")}`);

if (process.argv.includes("--check")) {
  const stale = [...files].filter(([name, text]) => {
    const file = path.join(outDir, name);
    return !fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text;
  });
  const extra = fs.readdirSync(outDir).filter((name) => !files.has(name));
  if (stale.length + extra.length > 0) {
    console.error(`Out of date: ${[...stale.map(([name]) => name), ...extra].join(", ")}`);
    process.exitCode = 1;
  }
} else {
  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, text] of files) fs.writeFileSync(path.join(outDir, name), text);
  console.log(`${files.size} files, ${[...folders.values()].flat().length} elements`);
}
