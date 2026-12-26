// What the browser scripts of this folder share: a signed-in page on the real gateway, a record of
// everything that went wrong, and checks that run at each width and in each mode.
//   --out <folder>    pictures; needed
//   --only <words>    only the checks whose name has one of these words, with commas between them
//   --width <px>, --mode <light|dark>   only these; may be repeated
//   --static <build>  serves this build at 127.0.0.1:4200 and connects it to the gateway from there,
//                     instead of opening the UI that the gateway serves
//   --base <path>     where the gateway serves the UI, after "gateway.mjs base <path>"
//   --engine <name>   chromium (default), webkit or firefox, if playwright has it here
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { launchBrowser } from "../../mock/chromium.mjs";
import { ORIGIN, PORT, readToken } from "./gateway.mjs";
import { serveStatic } from "./static-server.mjs";

export const { values: options } = parseArgs({
  strict: false,
  options: {
    out: { type: "string" },
    only: { type: "string", default: "" },
    width: { type: "string", multiple: true, default: ["1280", "400"] },
    mode: { type: "string", multiple: true, default: ["light", "dark"] },
    static: { type: "string" },
    base: { type: "string", default: "" },
    engine: { type: "string", default: "chromium" },
  },
});

/** Waits until `read` gives a value for which `test` holds. */
export async function until(what, read, test = Boolean, limit = 15_000) {
  const end = Date.now() + limit;
  let value;
  do {
    value = await read();
    if (test(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 60));
  } while (Date.now() < end);
  assert.fail(`${what}: ${JSON.stringify(value)?.slice(0, 400)}`);
}

/** Waits until the page has not changed for a while, at most `limit` ms. */
export const settle = (page, quiet = 400, limit = 5000) =>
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

/** Visible text that looks like a key of the translations, and Angular that shows its insides. */
const strangeTexts = (page) =>
  page.evaluate(() => {
    const found = new Set();
    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.data.trim();
        const strange =
          /^(?!monday\.com$)[a-z][A-Za-z]+(?:\.[a-zA-Z][A-Za-z0-9]+)+$/u.test(text) ||
          /\[object Object\]|\bundefined\b|\bNaN\b|Invalid Date|\{\{/u.test(text);
        if (!strange) return;
        const visible = node.parentElement?.checkVisibility({ visibilityProperty: true });
        if (visible && !node.parentElement.closest("code, pre, input, textarea, .mono, dt, th, td"))
          found.add(text.slice(0, 80));
        return;
      }
      if (node.shadowRoot) walk(node.shadowRoot);
      node.childNodes.forEach(walk);
    };
    walk(document.body);
    return [...found];
  });

/** How often the gateway has let each page in. */
const welcomes = new WeakMap();
const welcomesOf = (page) => welcomes.get(page) ?? 0;

/** Everything that a page asked of the gateway, and what was refused. */
function record(page, report) {
  const requests = [];
  const refused = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (/^Failed to load resource: the server responded/u.test(message.text())) return;
    report(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => report(`page error: ${error}`));
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const { pathname } = new URL(response.url());
    report(`${response.status()} ${response.request().method()} ${pathname}`);
  });
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText;
    // A page that closes stops its requests.
    if (/ERR_ABORTED/u.test(reason)) return;
    report(`failed: ${new URL(request.url()).pathname} ${reason}`);
  });
  page.on("websocket", (socket) => {
    const open = new Map();
    socket.on("framesent", ({ payload }) => {
      const frame = JSON.parse(payload);
      if (frame.type !== "req") return;
      open.set(frame.id, frame);
      // The first request has the token.
      const params = frame.method === "connect" ? undefined : frame.params;
      requests.push({ method: frame.method, params });
    });
    socket.on("framereceived", ({ payload }) => {
      const frame = JSON.parse(payload);
      if (frame.type !== "res") return;
      const asked = open.get(frame.id);
      open.delete(frame.id);
      const entry = requests.findLast(
        ({ method, params, answer }) =>
          !answer && method === asked?.method && (method === "connect" || params === asked.params),
      );
      if (asked?.method === "connect" && frame.ok) welcomes.set(page, welcomesOf(page) + 1);
      if (entry) entry.answer = frame.ok ? { payload: frame.payload } : { error: frame.error };
      if (frame.ok) return;
      const { code, message } = frame.error ?? {};
      refused.push(`${asked?.method}: ${code} ${message}`);
      report(`refused: ${asked?.method}: ${code} ${message}`);
    });
  });
  return { requests, refused };
}

/** What the gateway of the container, 2026.12.14, does not know yet: ui/src of 2026.12.18 asks for it. */
const OLDER_GATEWAY = [
  /^refused: cron\.listSuspended: .* unknown method/u,
  /^refused: environments\.list: .* unexpected property 'agentId'/u,
];

/** Problems that the original UI has on the same gateway as well. */
const USUAL = [
  // Read before the sign-in, to see whether this browser is known.
  /^401 (?:GET|HEAD) \S*\/control-ui-config\.json$/u,
  /^refused: connect: INVALID_REQUEST unauthorized: gateway token missing/u,
  // The owner of a new gateway has no picture.
  /^404 GET \S*\/api\/users\/gateway-owner\/avatar$/u,
  // A static server has no gateway of its own.
  ...(options.static
    ? [/^404 (?:GET|HEAD) \/control-ui-config\.json$/u, /'ws:\/\/127\.0\.0\.1:4200\/' failed/u]
    : []),
];

/**
 * Waits for an answer below the message with these words. The gateway may put notes around the words
 * for the model, so that the fake one repeats something else.
 */
export const answerBelow = (pane, words, timeout = 30_000) =>
  until(
    `an answer to "${words}"`,
    () => pane.locator(".chat-bubble").allInnerTexts(),
    (texts) => {
      const asked = texts.findLastIndex((text) => text.split("\n").includes(words));
      return asked >= 0 && texts.slice(asked + 1).some((text) => text.includes("You said:"));
    },
    timeout,
  );

/** Opens an address for the first time. A static server needs a link that names the gateway. */
export async function enter(page, origin, address) {
  if (options.static) {
    const link = new URL(address, origin);
    link.searchParams.set("gatewayUrl", `ws://127.0.0.1:${PORT}`);
    await page.goto(link.href);
    await page.getByRole("button", { name: /^Switch to/u }).click({ timeout: 30_000 });
  } else {
    await page.goto(origin + address);
  }
}

/** Fills the login page. */
export async function signIn(page, { token = readToken() } = {}) {
  const field = page.locator("#login-gate-credential");
  await field.waitFor({ timeout: 30_000 });
  await field.fill(token);
  await field.press("Enter");
}

/** The page of the app. The login page has a main as well. */
export const shell = (page) => page.locator("main.content").first();

/** Opens a page, and signs in when it asks for it. */
export async function openApp(page, address, origin) {
  const before = welcomesOf(page);
  if (page.url() === "about:blank") await enter(page, origin, address);
  else await page.goto(origin + address);
  // The shell may be there before the gateway has answered.
  const field = page.locator("#login-gate-credential");
  await until(
    "the login page or a connection",
    async () => welcomesOf(page) > before || (await field.isVisible()),
    Boolean,
    30_000,
  );
  if (welcomesOf(page) === before) await signIn(page);
  await shell(page).waitFor({ timeout: 30_000 });
  await settle(page);
}

/**
 * Runs each check in a context of its own, or in one for all with `{ shared: true }`. `allowed`
 * has patterns of messages that are no faults; a check adds its own with `expectProblems`.
 */
export async function run(checks, { shared = false, allowed = [], signedIn = true } = {}) {
  assert.ok(options.out, "Name a folder for the pictures with --out.");
  const out = path.resolve(options.out);
  fs.mkdirSync(out, { recursive: true });
  const words = options.only.split(",").filter(Boolean);
  const host = options.static && (await serveStatic(options.static));
  const origin = (host ? "http://127.0.0.1:4200" : ORIGIN) + options.base;
  const browser = await launchBrowser(options.engine);
  const failures = [];
  let passed = 0;

  const openContext = async (width, mode) => {
    const context = await browser.newContext({
      locale: "en-US",
      viewport: { width, height: 900 },
      colorScheme: mode,
      ...(options.engine === "chromium" && {
        permissions: ["clipboard-read", "clipboard-write"],
      }),
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const state = { allowed: [], problems: new Set() };
    const report = (text) => {
      if (
        ![...USUAL, ...OLDER_GATEWAY, ...allowed, ...state.allowed].some((pattern) =>
          pattern.test(text),
        )
      )
        state.problems.add(text);
    };
    return { context, page, state, report, ...record(page, report) };
  };

  for (const width of options.width.map(Number)) {
    for (const mode of options.mode) {
      let session;
      for (const [name, check] of Object.entries(checks)) {
        if (words.length > 0 && !words.some((word) => name.includes(word))) continue;
        session ??= await openContext(width, mode);
        const { context, page, state, report, requests, refused } = session;
        state.allowed = [];
        state.problems.clear();
        requests.length = 0;
        const shot = async (label) => {
          await settle(page);
          await page.evaluate(() => document.fonts.ready);
          const file = `${label}-${width}-${mode}.png`;
          await page.screenshot({ path: path.join(out, file), animations: "disabled" });
          const wide = await page.evaluate(() => document.documentElement.scrollWidth);
          if (wide > width) report(`${label}: the page is ${wide} px wide`);
          const drawn = await page.evaluate(
            () => getComputedStyle(document.documentElement).colorScheme,
          );
          if (!drawn.includes(mode)) report(`${label}: drawn in "${drawn}"`);
          const strange = await strangeTexts(page);
          if (strange.length > 0) report(`${label}: strange text ${strange.join(" | ")}`);
        };
        const open = (address) => openApp(page, address, origin);
        let failed;
        try {
          if (signedIn && page.url() === "about:blank") await open("/chat");
          await check({
            ...{ page, context, shot, open, origin, requests, refused, width, mode },
            phone: width < 900,
            browser,
            openContext: () => openContext(width, mode),
            enter: (address) => enter(page, origin, address),
            expectProblems: (pattern) => state.allowed.push(pattern),
          });
          await settle(page).catch(() => undefined);
        } catch (error) {
          failed = error.message.split("\n").slice(0, 6).join("\n     ").slice(0, 900);
          const file = `failed-${name.replace(/\W+/gu, "-").slice(0, 50)}-${width}-${mode}.png`;
          await page
            .screenshot({ path: path.join(out, file), timeout: 5000 })
            .catch(() => undefined);
        }
        const problems = [...state.problems];
        if (failed || problems.length > 0) {
          failures.push(name);
          console.log(`FAIL ${width} ${mode}: ${name}`);
          for (const line of [failed, ...problems].filter(Boolean)) console.log(`     ${line}`);
        } else {
          passed += 1;
          console.log(`ok   ${width} ${mode}: ${name}`);
        }
        if (!shared) {
          await context.close();
          session = undefined;
        }
      }
      await session?.context.close();
    }
  }
  await browser.close();
  host?.closeAllConnections();
  host?.close();
  console.log(`${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) process.exitCode = 1;
}
