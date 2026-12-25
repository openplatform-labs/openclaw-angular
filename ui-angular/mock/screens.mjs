// Opens a real page of the app against the mock gateway, in headless Chromium, and takes pictures at
// 400, 820 and 1280 px, in light and dark:
//   node mock/screens.mjs <page folder> <output folder> --path /usage [options]
//     <page folder>        a folder of src/app/pages, or "all". The build holds this page and the
//                          shell, so unfinished work in other pages does not get in the way.
//     --path <address>     what to open; may be repeated. Needed.
//     --click <selector>   click this first; may be repeated. A Playwright selector.
//     --script <file>      an .mjs file with `export default async ({ page, shot, gateway, open }) => {}`;
//                          runs instead of the clicks, once for each width and mode. See below.
//     --answers <file>     JSON: { "usage.cost": { "result": {} }, "cron.list": { "error": { "code":
//                          "UNAVAILABLE", "message": "…" } }, "logs.tail": { "pending": true } }
//                          answers instead of the mock, for empty, failed and loading states.
//     --fixture <name>     fixture of the mock, see mock/README.md
//     --scopes <list>      operator scopes, for example operator.read
//     --width <px>         only this width; may be repeated
//     --height <px>        900 by default; the pages scroll inside the shell, so use more for long ones
//     --mode <light|dark>  only this mode
//     --label <text>       added to the file names
//     --forced-colors, --reduced-motion
//     --component <file>   draws the default export of this .ts file in the place of the page, for a
//                          part that no page shows yet
//     --site <folder>      keep the build here, and use it again while the page is unchanged
//     --rebuild            build again, for example after a change in shared code
// It fails on console errors, failed requests, blocked requests, untranslated keys, and when the page
// scrolls sideways.
//
// In a script, `shot(name)` takes a picture, `open(address)` goes to a page inside the signed-in app,
// `gateway.answer(method, answer)` changes an answer; `answer` may be a function of the parameters,
// also an async one, that returns an answer, or nothing to let the mock answer.
// `gateway.emit(event, payload)` sends an event,
// `gateway.requests` lists what the app has sent, `gateway.drop()` cuts the connection and
// `gateway.restore()` lets it come back. `gateway.configure({ terminalEnabled: false })` changes what
// the gateway tells a page when it loads. `expectProblems(pattern)` allows messages that are intended.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { writeSubstituteTypes } from "../scripts/prepare/substitute-types.mjs";
import { checkTemplates, withImports } from "../src/app/shared/carbon/check-templates.mjs";
import { launchChromium } from "./chromium.mjs";

const mock = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(mock, "..");
const app = path.join(projectRoot, "src/app");
const { WebSocket, WebSocketServer } = createRequire(path.join(mock, "package.json"))("ws");

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    path: { type: "string", multiple: true, default: [] },
    click: { type: "string", multiple: true, default: [] },
    script: { type: "string" },
    answers: { type: "string" },
    fixture: { type: "string" },
    scopes: { type: "string" },
    width: { type: "string", multiple: true, default: ["400", "820", "1280"] },
    height: { type: "string", default: "900" },
    mode: { type: "string", multiple: true, default: ["light", "dark"] },
    label: { type: "string" },
    "forced-colors": { type: "boolean", default: false },
    "reduced-motion": { type: "boolean", default: false },
    component: { type: "string" },
    site: { type: "string" },
    rebuild: { type: "boolean", default: false },
  },
});
const [pageFolder, outputFolder] = positionals;
if (!pageFolder || !outputFolder || options.path.length === 0) {
  console.error(
    "Usage: node mock/screens.mjs <page folder> <output folder> --path /usage [options]",
  );
  process.exit(2);
}
const pagesFile = path.join(app, "app.pages.ts");
const pagesSource = fs.readFileSync(pagesFile, "utf8");
const loaders = new Map(
  [
    ...pagesSource.matchAll(
      /^ {2}"?([\w-]+)"?: \(\) =>\s*import\("([^"]+)"\)\.then\(\(m\) => m\.(\w+)\)/gmu,
    ),
  ].map(([, name, file, type]) => [name, { file: path.resolve(app, file), type }]),
);
if (pageFolder !== "all" && !loaders.has(pageFolder)) {
  console.error(
    `There is no page folder "${pageFolder}". Folders: ${[...loaders.keys()].join(", ")}.`,
  );
  process.exit(2);
}

if (options.component) {
  const file = path.resolve(options.component).replace(/\.ts$/u, "");
  loaders.set(pageFolder, { file, type: "default" });
}

const output = path.resolve(outputFolder);
const site = path.resolve(options.site ?? path.join(output, `.site-${pageFolder}`));
const built = path.join(site, "build/browser");

/** Every file that the page and the shell import, with their templates and styles. */
function sourcesOf(entry) {
  const files = [...withImports(entry)];
  const parts = files.flatMap((file) =>
    [...fs.readFileSync(file, "utf8").matchAll(/["'](\.{1,2}\/[^"']+\.(?:css|scss|html))["']/gu)]
      .map(([, name]) => path.resolve(path.dirname(file), name))
      .filter((name) => fs.existsSync(name)),
  );
  return [...files, ...parts];
}

const pageEntries = [...loaders]
  .filter(([name]) => pageFolder === "all" || name === pageFolder)
  .map(([, { file }]) => `${file}.ts`);
const sources = pageEntries.flatMap(sourcesOf);

function isBuilt() {
  const entry = path.join(site, "entry/pages.ts");
  if (options.rebuild || !fs.existsSync(path.join(built, "index.html"))) return false;
  if (!fs.existsSync(entry) || fs.readFileSync(entry, "utf8") !== onePage()) return false;
  const time = fs.statSync(entry).mtimeMs; // Written before the build started.
  return [
    ...sources,
    path.join(app, "app.ts"),
    path.join(app, "shell/app-shell.component.ts"),
  ].every((file) => fs.statSync(file).mtimeMs < time);
}

/** app.pages.ts with placeholders for the other pages. */
function onePage() {
  const placeholder = {
    file: path.join(app, "shared/route-placeholder"),
    type: "RoutePlaceholder",
  };
  const rows = [...loaders].map(([name, loader]) => {
    const { file, type } = pageFolder === "all" || name === pageFolder ? loader : placeholder;
    return `  ${JSON.stringify(name)}: () => import(${JSON.stringify(file)}).then((m) => m.${type}),\n`;
  });
  return `export const PAGES = {\n${rows.join("")}};\n`;
}

function build() {
  writeSubstituteTypes();
  fs.rmSync(path.join(site, "build"), { recursive: true, force: true });
  const entry = path.join(site, "entry");
  fs.mkdirSync(entry, { recursive: true });
  fs.writeFileSync(path.join(entry, "pages.ts"), onePage());
  fs.writeFileSync(
    path.join(entry, "tsconfig.json"),
    JSON.stringify({
      extends: path.join(projectRoot, "tsconfig.app.json"),
      include: [
        path.join(projectRoot, "src/main.ts"),
        path.join(projectRoot, "src/**/*.d.ts"),
        path.join(projectRoot, "generated/substitute-types.ts"),
      ],
      exclude: [],
    }),
  );
  const { status, signal } = spawnSync(
    "pnpm",
    [
      "exec",
      "ng",
      "build",
      "--configuration=development",
      "--source-map=false",
      `--ts-config=${path.relative(projectRoot, path.join(entry, "tsconfig.json"))}`,
      `--output-path=${path.join(site, "build")}`,
    ],
    {
      cwd: projectRoot,
      stdio: "inherit",
      env: { ...process.env, OPENCLAW_UI_PAGES_FILE: path.join(entry, "pages.ts") },
    },
  );
  if (status !== 0) throw new Error(`The build failed (${signal ?? status}).`);
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function startMock() {
  const port = await freePort();
  const args = [path.join(mock, "server.ts"), "--port", String(port)];
  if (options.fixture) args.push("--fixture", options.fixture);
  if (options.scopes) args.push("--operator-scopes", options.scopes);
  const child = spawn(process.execPath, args, { cwd: mock, stdio: ["ignore", "pipe", "pipe"] });
  let text = "";
  await new Promise((resolve, reject) => {
    const read = (data) => {
      text += data;
      if (text.includes("[mock-gateway] ws://")) resolve();
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.once("exit", () => reject(new Error(`The mock gateway did not start.\n${text}`)));
  });
  return { port, stop: () => child.kill() };
}

const TYPES = {
  ".css": "text/css",
  ".flac": "audio/flac",
  ".html": "text/html",
  ".ico": "image/x-icon",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

/** Serves the build with the gateway's headers, and stands between the app and the mock. */
async function serve(mockPort) {
  const { applyControlUiSecurityHeaders, buildControlUiCspHeader, computeInlineScriptHashes } =
    await import(pathToFileURL(path.join(projectRoot, "../src/gateway/control-ui-csp.ts")).href);
  const given = options.answers ? JSON.parse(fs.readFileSync(options.answers, "utf8")) : {};
  const clients = new Set();
  let answers = new Map(Object.entries(given));
  let cut = false;
  let configured = {};
  const readConfig = async () => {
    const answer = await fetch(`http://127.0.0.1:${mockPort}/control-ui-config.json`);
    return { ...(await answer.json()), ...configured };
  };
  const gateway = {
    requests: [],
    answer: (method, answer) => (answer ? answers.set(method, answer) : answers.delete(method)),
    emit: (event, payload) => {
      for (const client of clients) client.send(JSON.stringify({ type: "event", event, payload }));
    },
    drop: () => {
      cut = true;
      for (const client of clients) client.terminate();
    },
    restore: () => (cut = false),
    configure: (values) => (configured = { ...configured, ...values }),
    reset: () => {
      cut = false;
      configured = {};
      answers = new Map(Object.entries(given));
      gateway.requests.length = 0;
    },
  };

  /** As serveControlUiIndexHtml: only with the terminal may the page compile WebAssembly. */
  const sendPage = async (request, response) => {
    const { terminalEnabled = false } = await readConfig();
    const html = fs
      .readFileSync(path.join(built, "index.html"), "utf8")
      .replace(/<html\b/iu, `<html data-openclaw-terminal-enabled="${terminalEnabled}"`);
    const inlineScriptHashes = computeInlineScriptHashes(html);
    response.setHeader(
      "Content-Security-Policy",
      buildControlUiCspHeader({
        inlineScriptHashes,
        allowWasm: terminalEnabled,
        portalHost: request.headers.host,
      }),
    );
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end(html);
  };

  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://127.0.0.1");
    if (pathname === "/control-ui-config.json" && Object.keys(configured).length > 0) {
      readConfig().then(
        (config) => {
          response.setHeader("Content-Type", "application/json");
          response.end(JSON.stringify(config));
        },
        () => response.writeHead(502).end(),
      );
      return;
    }
    if (/^\/(?:control-ui-config\.json$|(?:__openclaw__|__fixtures|api)(?:\/|$))/u.test(pathname)) {
      const { method, headers } = request;
      const forward = http.request(
        { host: "127.0.0.1", port: mockPort, path: request.url, method, headers },
        (answer) => answer.pipe(response.writeHead(answer.statusCode, answer.headers)),
      );
      forward.on("error", () => response.writeHead(502).end());
      request.pipe(forward);
      return;
    }
    applyControlUiSecurityHeaders(response);
    let file = path.join(built, path.normalize(decodeURIComponent(pathname)));
    if (
      !file.startsWith(built + path.sep) ||
      !fs.statSync(file, { throwIfNoEntry: false })?.isFile()
    ) {
      if (TYPES[path.extname(pathname)]) {
        response.writeHead(404).end();
        return;
      }
      sendPage(request, response).catch(() => response.writeHead(502).end());
      return;
    }
    response.setHeader("Content-Type", TYPES[path.extname(file)] ?? "application/octet-stream");
    fs.createReadStream(file).pipe(response);
  });

  const sockets = new WebSocketServer({ noServer: true });
  server.on("upgrade", (request, socket, head) => {
    if (cut) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, (client) => {
      const { origin } = request.headers;
      const upstream = new WebSocket(`ws://127.0.0.1:${mockPort}${request.url}`, { origin });
      const waiting = [];
      clients.add(client);
      upstream.on("open", () => waiting.splice(0).forEach((frame) => upstream.send(frame)));
      upstream.on("message", (data, binary) => client.send(data, { binary }));
      upstream.on("close", () => client.terminate());
      upstream.on("error", () => client.terminate());
      client.on("message", (data) => {
        const text = data.toString();
        const { id, method, params } = JSON.parse(text);
        gateway.requests.push({ method, params });
        const reply = (answer) => {
          if (answer?.pending) return;
          if (answer) {
            const outcome = answer.error
              ? { ok: false, error: answer.error }
              : { ok: true, payload: answer.result };
            client.send(JSON.stringify({ type: "res", id, ...outcome }));
            return;
          }
          if (upstream.readyState === WebSocket.OPEN) upstream.send(text);
          else waiting.push(text);
        };
        const answer = answers.get(method);
        if (typeof answer === "function") Promise.resolve(answer(params)).then(reply);
        else reply(answer);
      });
      client.on("close", () => {
        clients.delete(client);
        upstream.close();
      });
      client.on("error", () => upstream.terminate());
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, gateway, origin: `http://127.0.0.1:${server.address().port}` };
}

/** Waits until the page has not changed for a while. A page with a running clock ends at the limit. */
const settle = (page, quiet = 500, limit = 8000) =>
  page.evaluate(
    ([quietFor, atMost]) =>
      new Promise((resolve) => {
        let timer = setTimeout(done, quietFor);
        const last = setTimeout(done, atMost);
        const observer = new MutationObserver(() => {
          clearTimeout(timer);
          timer = setTimeout(done, quietFor);
        });
        observer.observe(document.body, { attributes: true, childList: true, subtree: true });
        function done() {
          clearTimeout(last);
          clearTimeout(timer);
          observer.disconnect();
          resolve();
        }
      }),
    [quiet, limit],
  );

/** Visible text that looks like a key of the translations, for example "usage.empty.title". */
const untranslated = (page) =>
  page.evaluate(() => {
    const found = new Set();
    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.data.trim();
        if (!/^[a-z][A-Za-z]+(?:\.[a-zA-Z][A-Za-z0-9]+){1,}$/u.test(text)) return;
        const visible = node.parentElement?.checkVisibility({ visibilityProperty: true });
        if (visible && !node.parentElement.closest("code, pre, input")) found.add(text);
        return;
      }
      if (node.shadowRoot) walk(node.shadowRoot);
      node.childNodes.forEach(walk);
    };
    walk(document.body);
    return [...found];
  });

async function visit(browser, { gateway, origin }, address, width, mode, script) {
  const context = await browser.newContext({
    locale: "en-US",
    viewport: { width, height: Number(options.height) },
    colorScheme: mode,
    forcedColors: options["forced-colors"] ? "active" : "none",
    reducedMotion: options["reduced-motion"] ? "reduce" : "no-preference",
  });
  const slug = address.replace(/^\/|[?#].*$/gu, "").replace(/[^\w-]+/gu, "_") || "root";
  const suffix = [
    options["forced-colors"] && "forced-colors",
    options["reduced-motion"] && "reduced-motion",
    options.label ?? (options.click.length > 0 && "clicked"),
  ].filter(Boolean);
  const allowed = [];
  const problems = [];
  const report = (text) => {
    if (!allowed.some((pattern) => pattern.test(text))) problems.push(text);
  };
  gateway.reset();
  const page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    // The handler of the responses reports these with their address.
    if (!/^Failed to load resource: the server responded/u.test(message.text()))
      report(message.text());
  });
  page.on("pageerror", (error) => report(String(error)));
  page.on("response", (response) => {
    if (response.status() < 400) return;
    // The mock names people with a picture, but has none for them.
    if (/^\/api\/users\/[^/]+\/avatar$/u.test(new URL(response.url()).pathname)) return;
    report(`${response.status()} ${response.url()}`);
  });

  const files = [];
  const shot = async (name, { fullPage = false } = {}) => {
    await settle(page);
    await page.evaluate(() => document.fonts.ready);
    const file = `${[slug, ...suffix, name].filter(Boolean).join("-")}-${width}-${mode}.png`;
    await page.screenshot({ path: path.join(output, file), fullPage, animations: "disabled" });
    files.push(file);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    if (scrollWidth > width) report(`${file}: the page is ${scrollWidth}px wide.`);
    const keys = await untranslated(page);
    if (keys.length > 0) report(`${file}: untranslated ${keys.join(", ")}`);
  };
  const open = async (target) => {
    await page.goto(origin + target);
    const secret = page.locator("#login-gate-credential");
    const ready = page.locator("app-shell main, openclaw-app-shell main, main").first();
    await Promise.race([
      secret.waitFor({ timeout: 20_000 }),
      ready.waitFor({ timeout: 20_000 }),
    ]).catch(() => report(`${target}: neither the login page nor the shell appeared.`));
    if (await secret.isVisible().catch(() => false)) {
      await secret.fill("mock");
      await secret.press("Enter");
      await secret.waitFor({ state: "detached", timeout: 20_000 }).catch(() => {
        report(`${target}: the login page did not close.`);
      });
    }
    await settle(page);
  };

  try {
    await open(address);
    if (script) {
      const expectProblems = (pattern) => allowed.push(pattern);
      await script({
        page,
        context,
        shot,
        open,
        gateway,
        settle,
        expectProblems,
        width,
        mode,
        origin,
      });
    } else {
      for (const selector of options.click)
        await page.locator(selector).first().click({ timeout: 5000 });
      await shot("");
    }
  } catch (error) {
    problems.push(error.message);
    await page.screenshot({ path: path.join(output, `${slug}-failed-${width}-${mode}.png`) });
  }
  await context.close();
  console.log(files.join("\n"));
  return problems.map((problem) => `${address} ${width} ${mode}: ${problem}`);
}

fs.mkdirSync(output, { recursive: true });
let gatewayMock;
let host;
let browser;
try {
  const script =
    options.script && (await import(pathToFileURL(path.resolve(options.script)).href)).default;
  if (!isBuilt()) build();
  gatewayMock = await startMock();
  host = await serve(gatewayMock.port);
  browser = await launchChromium();
  const problems = checkTemplates(sources.filter((file) => file.endsWith(".ts")));
  for (const address of options.path) {
    for (const width of options.width.map(Number)) {
      for (const mode of options.mode) {
        problems.push(...(await visit(browser, host, address, width, mode, script)));
      }
    }
  }
  if (problems.length > 0) {
    console.error([...new Set(problems)].join("\n"));
    process.exitCode = 1;
  }
} finally {
  await browser?.close();
  host?.server.closeAllConnections();
  host?.server.close();
  gatewayMock?.stop();
  if (!options.site) fs.rmSync(site, { recursive: true, force: true });
}
