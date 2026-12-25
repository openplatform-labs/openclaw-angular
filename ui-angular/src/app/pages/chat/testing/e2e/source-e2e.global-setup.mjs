/** Starts Chromium and a server for the build in E2E_SITE, and tells the tests where they are. */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromiumPath, playwright } from "./playwright.mjs";

const TYPES = {
  ".css": "text/css",
  ".html": "text/html",
  ".ico": "image/x-icon",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

/**
 * Tests hold the clock of the page, and read the page right after an event, as Solid renders at
 * once. Angular renders after a timer: here it renders after the event, without one.
 */
const SCHEDULER = "function scheduleCallbackWithRafRace(callback) {";
const SCHEDULE_AFTER_EVENT = `${SCHEDULER}
  let pending = true;
  queueMicrotask(() => pending && callback());
  return () => { pending = false; };
`;

/**
 * Tests ask an element of the Solid application for its context. Here the page answers with the
 * one that Angular injects.
 */
const CONTEXT = /factory: \(\) => (inject\w*\(APPLICATION_CONTEXT_OWNER\w*\)\.context)/u;
const PUBLISH_CONTEXT = "factory: () => globalThis.testApplicationContext = $1";
const ANSWER_CONTEXT = `<script>
  const find = Document.prototype.querySelector;
  Document.prototype.querySelector = function (selector) {
    return find.call(this, selector === "openclaw-app" ? "app-root" : selector);
  };
  addEventListener("context-request", (event) => {
    if (event.context === "openclaw.application" && globalThis.testApplicationContext) {
      event.callback(globalThis.testApplicationContext);
    }
  });
</script>`;

function serve(site) {
  const scripts = new Map();
  const read = (file) => {
    if (path.extname(file) === ".html") {
      return fs.readFileSync(file, "utf8").replace("<head>", () => `<head>${ANSWER_CONTEXT}`);
    }
    if (path.extname(file) !== ".js") {
      return fs.readFileSync(file);
    }
    let script = scripts.get(file);
    if (script === undefined) {
      script = fs
        .readFileSync(file, "utf8")
        .replace(SCHEDULER, () => SCHEDULE_AFTER_EVENT)
        .replace(CONTEXT, PUBLISH_CONTEXT);
      scripts.set(file, script);
    }
    return script;
  };
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://127.0.0.1");
    const file = path.join(site, path.normalize(decodeURIComponent(pathname)));
    const found =
      file.startsWith(site + path.sep) && fs.statSync(file, { throwIfNoEntry: false })?.isFile();
    const type = TYPES[path.extname(pathname)];
    if (!found && (type || /^\/(?:__openclaw__|api)\//u.test(pathname))) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader("Content-Type", found ? (type ?? "application/octet-stream") : "text/html");
    response.end(read(found ? file : path.join(site, "index.html")));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

export default async function setup(project) {
  const site = path.resolve(process.env.E2E_SITE ?? "");
  if (!process.env.E2E_SITE || !fs.existsSync(path.join(site, "index.html"))) {
    throw new Error("E2E_SITE has to be the folder of a build, with its index.html.");
  }
  const { chromium } = playwright("playwright");
  const executablePath = chromiumPath();
  const browser = await chromium.launchServer({ executablePath, host: "127.0.0.1" });
  const server = await serve(site);
  project.provide("controlUiE2eCleanup", { pool: "forks", isolate: true, timeoutMs: 60_000 });
  project.provide("controlUiE2eChromium", {
    executablePath,
    available: true,
    wsEndpoint: browser.wsEndpoint(),
  });
  project.provide("controlUiE2eServerBaseUrl", `http://127.0.0.1:${server.address().port}/`);
  return async () => {
    await browser.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };
}
