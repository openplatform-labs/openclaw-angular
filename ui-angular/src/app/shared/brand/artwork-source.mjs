// Evaluates the sprite modules of ui/src/components with a small stand-in for Solid's runtime, so
// that the original drawings can be read as plain data: [tag, attributes, children] or a text.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { parseFragment } from "parse5";
import { createImportGraph } from "../../../../scripts/import-graph.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const components = path.resolve(here, "../../../../../ui/src/components");
const graph = createImportGraph();

// Drawings that the original module keeps to itself.
const PRIVATE = {
  "lobster-pet-artwork.tsx": [
    "GLITCH_GHOSTS",
    "PALETTE_RIGHT_CLAW_PROPS",
    "PALETTE_PATTERNS",
    "PALETTE_GEOMETRY",
    "ReadingBook",
  ],
};

const RUNTIME = `
const { parseMarkup } = globalThis[Symbol.for("openclaw-artwork-runtime")];
export const Fragment = (props) => props.children;
export const h = (tag, props, ...children) =>
  typeof tag === "function"
    ? tag({ ...props, children })
    : { tag, attributes: props ?? {}, children };
export const template = (markup) => {
  const nodes = parseMarkup(markup);
  return () => ({ childNodes: nodes });
};
export const dynamic = (component) => (props) => component()?.(props) ?? null;
`;

/** The children of the <svg> that staticSprite() wraps around its markup. */
function parseMarkup(markup) {
  const convert = (node) =>
    node.nodeName === "#text"
      ? node.value
      : {
          tag: node.tagName,
          attributes: Object.fromEntries(node.attrs.map(({ name, value }) => [name, value])),
          children: node.childNodes.map(convert),
        };
  return parseFragment(markup).childNodes[0].childNodes.map(convert);
}

/** Nested arrays, empty values and the white space between shapes are gone; attributes are texts. */
export function normalize(value) {
  if (Array.isArray(value)) {
    return value.flatMap(normalize);
  }
  if (typeof value === "string") {
    return value.trim() === "" ? [] : [value];
  }
  if (!value?.tag) {
    return [];
  }
  const { tag, attributes, children } = value;
  const entries = Object.entries(attributes)
    .filter(([name, entry]) => name !== "children" && ![undefined, null, ""].includes(entry))
    .map(([name, entry]) => [name, String(entry)]);
  const content = normalize(children);
  return [[tag, Object.fromEntries(entries), ...(content.length > 0 ? [content] : [])]];
}

/** Bundles TypeScript of ui/src or of this folder and returns its exports. */
export async function evaluate(contents, { resolveDir = components } = {}) {
  const result = await build({
    stdin: { contents, resolveDir, loader: "ts" },
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node22",
    logLevel: "silent",
    loader: { ".css": "empty" },
    jsx: "transform",
    jsxFactory: "h",
    jsxFragment: "Fragment",
    tsconfigRaw: { compilerOptions: {} },
    inject: ["artwork-runtime"],
    plugins: [
      {
        name: "artwork",
        setup({ onResolve, onLoad }) {
          onResolve({ filter: /^(?:artwork-runtime|@solidjs\/web|solid-js)$/ }, () => ({
            path: "runtime",
            namespace: "artwork",
          }));
          onResolve({ filter: /^@(?:ui|openclaw)\// }, ({ path: id, importer }) => {
            const target = graph.resolve(id, importer);
            return target ? { path: target } : undefined;
          });
          onLoad({ filter: /.*/, namespace: "artwork" }, () => ({ contents: RUNTIME }));
          onLoad({ filter: /\.tsx$/ }, async ({ path: file }) => {
            const { readFile } = await import("node:fs/promises");
            const names = PRIVATE[path.basename(file)] ?? [];
            const source = await readFile(file, "utf8");
            return { contents: `${source}\nexport { ${names.join(", ")} };`, loader: "tsx" };
          });
        },
      },
    ],
  });
  globalThis[Symbol.for("openclaw-artwork-runtime")] = { parseMarkup };
  const code = Buffer.from(result.outputFiles[0].text).toString("base64");
  return import(`data:text/javascript;base64,${code}`);
}
