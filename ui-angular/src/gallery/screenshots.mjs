// Builds the gallery, serves it on 127.0.0.1 with the gateway's headers and takes screenshots of one
// section at 400, 820 and 1280 px, in light and dark:
//   node src/gallery/screenshots.mjs <section> <output folder> [options]
//     --theme <name>       one of the built-in themes, "claw" by default
//     --click <selector>   click this first, for example to open a dialog; may be repeated
//     --forced-colors      emulate a high contrast mode
//     --reduced-motion     emulate the system setting
//     --label <text>       added to the file names; needed to keep pictures of several clicks
//     --site <folder>      keep the build in this folder, and use it again while it is up to date
// The build holds this one section, so unfinished work in the others does not get in the way.
// It fails on console errors, on requests that the content security policy blocks, when the page
// scrolls sideways, and on attributes that a Carbon element does not know.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { launchChromium } from "../../mock/chromium.mjs";
import { writeSubstituteTypes } from "../../scripts/prepare/substitute-types.mjs";
import { checkTemplates, withImports } from "../app/shared/carbon/check-templates.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const gallery = path.join(projectRoot, "src/gallery");
const WIDTHS = [400, 820, 1280];
const MODES = ["light", "dark"];

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    theme: { type: "string", default: "claw" },
    click: { type: "string", multiple: true, default: [] },
    label: { type: "string" },
    "forced-colors": { type: "boolean", default: false },
    "reduced-motion": { type: "boolean", default: false },
    site: { type: "string" },
  },
});
const [section, outputFolder] = positionals;
if (!section || !outputFolder) {
  console.error("Usage: node src/gallery/screenshots.mjs <section> <output folder> [options]");
  process.exit(2);
}
const themes = fs
  .readdirSync(path.join(projectRoot, "../ui/public/themes"))
  .map((name) => path.basename(name, ".css"))
  .filter((name) => name !== "native-ios");
if (!["claw", ...themes].includes(options.theme)) {
  console.error(`There is no theme "${options.theme}". Themes: claw, ${themes.join(", ")}.`);
  process.exit(2);
}
const sectionFile = [`sections/${section}.ts`, `${section}.ts`]
  .map((name) => path.join(gallery, name))
  .find((file) => fs.existsSync(file));
if (!sectionFile) {
  console.error(`There is no section "${section}": src/gallery/sections/${section}.ts is missing.`);
  process.exit(2);
}
const sectionImport = JSON.stringify(sectionFile.replace(/\.ts$/u, ""));
const sources = [...withImports(sectionFile)];
const suffix = [
  options.theme !== "claw" && options.theme,
  options["forced-colors"] && "forced-colors",
  options["reduced-motion"] && "reduced-motion",
  options.label ?? (options.click.length > 0 && "clicked"),
]
  .filter(Boolean)
  .map((part) => `-${part}`)
  .join("");

const output = path.resolve(outputFolder);
const site = path.resolve(options.site ?? path.join(output, `.site-${section}`));
const pages = path.join(site, "build/browser");

/** The templates and style sheets that components keep in files of their own. */
const viewFiles = (file) =>
  [...fs.readFileSync(file, "utf8").matchAll(/"(\.{1,2}\/[^"]+\.(?:css|html|scss))"/gu)]
    .map(([, name]) => path.resolve(path.dirname(file), name))
    .filter((name) => fs.existsSync(name));

/** The kept build is of this section, and nothing that the section uses has changed since. */
function isBuilt() {
  const entry = path.join(site, "entry/main.ts");
  if (!fs.existsSync(path.join(pages, "index.html")) || !fs.existsSync(entry)) return false;
  if (!fs.readFileSync(entry, "utf8").includes(sectionImport)) return false;
  const styles = fs.globSync("**/*.{scss,js}", { cwd: path.join(projectRoot, "src/styles") });
  const code = [...sources, ...withImports(path.join(gallery, "start.ts"))];
  const used = [
    ...code,
    ...code.flatMap(viewFiles),
    path.join(projectRoot, "src/styles.scss"),
    ...styles.map((name) => path.join(projectRoot, "src/styles", name)),
  ];
  const built = fs.statSync(entry).mtimeMs; // Written before the build started.
  return used.every((file) => fs.statSync(file).mtimeMs < built);
}

function build() {
  writeSubstituteTypes(); // They may have changed since `pnpm prepare:ui`.
  fs.rmSync(path.join(site, "build"), { recursive: true, force: true });
  const entry = path.join(site, "entry");
  fs.mkdirSync(entry, { recursive: true });
  const loader = `() => import(${sectionImport})`;
  fs.writeFileSync(
    path.join(entry, "main.ts"),
    `import { startGallery } from ${JSON.stringify(path.join(gallery, "start"))};\n` +
      `startGallery({ ${JSON.stringify(section)}: ${loader} });\n`,
  );
  const types = [
    path.join(projectRoot, "src/**/*.d.ts"),
    path.join(projectRoot, "generated/substitute-types.ts"),
  ];
  fs.writeFileSync(
    path.join(entry, "tsconfig.json"),
    JSON.stringify({
      extends: path.join(gallery, "tsconfig.json"),
      include: ["main.ts", ...types],
      exclude: [],
    }),
  );

  const fromRoot = (name) => path.relative(projectRoot, path.join(site, name));
  const { status, signal } = spawnSync(
    "pnpm",
    [
      "exec",
      "ng",
      "run",
      "openclaw-control-ui-angular:gallery",
      `--browser=${fromRoot("entry/main.ts")}`,
      `--ts-config=${fromRoot("entry/tsconfig.json")}`,
      `--output-path=${path.join(site, "build")}`,
    ],
    { cwd: projectRoot, stdio: "inherit" },
  );
  if (status !== 0) throw new Error(`The gallery build failed (${signal ?? status}).`);
}

const TYPES = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

async function serve(folder) {
  const { applyControlUiSecurityHeaders, buildControlUiCspHeader, computeInlineScriptHashes } =
    await import(pathToFileURL(path.join(projectRoot, "../src/gateway/control-ui-csp.ts")).href);
  const inlineScriptHashes = computeInlineScriptHashes(
    fs.readFileSync(path.join(folder, "index.html"), "utf8"),
  );
  // The gateway allows WebAssembly unless its terminal is switched off.
  const pagePolicy = ({ headers }) =>
    buildControlUiCspHeader({ inlineScriptHashes, allowWasm: true, portalHost: headers.host });
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://127.0.0.1");
    const file = path.join(folder, path.normalize(pathname === "/" ? "/index.html" : pathname));
    applyControlUiSecurityHeaders(response);
    if (!file.startsWith(folder + path.sep) || !fs.existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    if (file.endsWith(".html")) {
      response.setHeader("Content-Security-Policy", pagePolicy(request));
    }
    response.setHeader("Content-Type", TYPES[path.extname(file)] ?? "application/octet-stream");
    fs.createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

async function capture(browser, origin, width, mode) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    colorScheme: mode,
    forcedColors: options["forced-colors"] ? "active" : "none",
    reducedMotion: options["reduced-motion"] ? "reduce" : "no-preference",
  });
  const problems = [];
  const page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(String(error)));

  const query = new URLSearchParams({ section, mode, theme: options.theme, bare: "" });
  await page.goto(`${origin}/?${query}`);
  await page
    .locator("[data-gallery-ready]")
    .waitFor({ timeout: 15_000 })
    .catch(() => {
      throw new Error(["The section did not load.", ...problems].join("\n"));
    });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  for (const selector of options.click) {
    await page.locator(selector).first().click({ timeout: 5_000 });
  }
  await page.waitForTimeout(options.click.length > 0 ? 500 : 100);

  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  if (scrollWidth > width) problems.push(`The page is ${scrollWidth}px wide.`);
  const name = `${section}${suffix}-${width}-${mode}.png`;
  // An open dialog covers the viewport only, so a full page picture would show it cut off.
  await page.screenshot({
    path: path.join(output, name),
    fullPage: options.click.length === 0,
    animations: "disabled",
  });
  await context.close();
  console.log(name);
  return problems.map((problem) => `${name}: ${problem}`);
}

fs.mkdirSync(output, { recursive: true });
let server;
let browser;
try {
  if (!isBuilt()) build();
  server = await serve(pages);
  browser = await launchChromium();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const problems = checkTemplates(sources);
  for (const width of WIDTHS) {
    for (const mode of MODES) problems.push(...(await capture(browser, origin, width, mode)));
  }
  if (problems.length > 0) {
    console.error([...new Set(problems)].join("\n"));
    process.exitCode = 1;
  }
} finally {
  await browser?.close();
  server?.close();
  if (!options.site) fs.rmSync(site, { recursive: true, force: true });
}
