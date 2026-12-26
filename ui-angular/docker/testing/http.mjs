// How the gateway serves the build: the document and its policy, files, types, routes that are not
// the UI, the service worker, and a start without the network.
//   node docker/testing/http.mjs --out <folder> [--packaged] [options of browser.mjs]
// `--packaged` also expects compressed files and lasting caches, after "gateway.mjs package".
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import http from "node:http";
import { ORIGIN, readToken } from "./gateway.mjs";
import { options, run, settle, shell, until } from "./browser.mjs";

const packaged = process.argv.includes("--packaged");
const base = options.base;

/** Raw, since fetch() unpacks what it gets. */
const get = (path, headers = {}, method = "GET") =>
  new Promise((resolve, reject) => {
    http
      .request(ORIGIN + base + path, { method, headers }, (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks),
          }),
        );
      })
      .on("error", reject)
      .end();
  });

const checks = {
  async "the document, its policy and its first files"() {
    for (const path of ["/", "/usage", "/chat/main/main", "/plugin?plugin=clawrouter&id=pool"]) {
      const { status, headers, body } = await get(path);
      assert.equal(status, 200, path);
      assert.match(headers["content-type"], /^text\/html/u);
      assert.match(headers["cache-control"], /no-cache|no-store/u);
      const html = body.toString();
      const policy = headers["content-security-policy"];
      const scripts = policy.split(";").find((part) => /^\s*script-src /u.test(part));
      assert.ok(!/unsafe-inline|'unsafe-eval'/u.test(scripts), scripts);
      for (const [, attributes, code] of html.matchAll(/<script\b([^>]*)>([^<]*)<\/script>/gu)) {
        if (/\bsrc=/u.test(attributes) || code.length === 0) continue;
        if (/type="application\/(?:json|ld\+json)"/u.test(attributes)) continue;
        const hash = createHash("sha256").update(code).digest("base64");
        assert.ok(
          scripts.includes(`'sha256-${hash}'`),
          `a script without its hash: ${code.slice(0, 80)}`,
        );
      }
      const files = [
        ...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css|svg|png|webmanifest)[^"]*)"/gu),
      ]
        .map(([, address]) => new URL(address, `${ORIGIN}${base}${path}`))
        .filter((url) => url.origin === ORIGIN);
      assert.ok(files.length > 3, "the document names its files");
      for (const url of new Set(files.map(String))) {
        const file = await get(url.slice((ORIGIN + base).length));
        assert.equal(file.status, 200, `${path}: ${url}`);
      }
    }
  },

  async "files, their types and what does not exist"() {
    const types = {
      "/manifest.webmanifest": /json/u,
      "/sw.js": /javascript/u,
      "/favicon.svg": /svg/u,
      "/share/card.png": /^image\/png/u,
    };
    for (const [path, type] of Object.entries(types)) {
      const { status, headers } = await get(path);
      assert.equal(status, 200, path);
      assert.match(headers["content-type"], type, path);
    }
    assert.equal((await get("/assets/missing-abc.js")).status, 404);
    assert.equal((await get("/share/missing")).status, 404);
    assert.equal((await get("/usage", {}, "HEAD")).status, 200);
  },

  async "compressed files and their caches"() {
    const html = (await get("/")).body.toString();
    // Small files stay as they are, such as the one that only starts the app.
    let script;
    let plain;
    for (const [, path] of html.matchAll(/(?:src|href)="[^"]*?(\/assets\/[^"]+\.js)"/gu)) {
      const file = await get(path);
      if (!plain || file.body.length > plain.body.length) [script, plain] = [path, file];
    }
    assert.ok(script, "the document has a script");
    assert.equal(plain.headers["content-encoding"], undefined);
    for (const encoding of ["br", "gzip"]) {
      for (const path of [script, "/sw.js"]) {
        const { status, headers, body } = await get(path, { "accept-encoding": encoding });
        assert.equal(status, 200);
        if (packaged) {
          assert.equal(headers["content-encoding"], encoding, path);
          if (path === script) assert.ok(body.length < plain.body.length / 2, "it is smaller");
        }
      }
    }
    if (packaged) assert.match(plain.headers["cache-control"], /immutable/u);
    const { etag } = plain.headers;
    if (etag) assert.equal((await get(script, { "if-none-match": etag })).status, 304);
  },

  async "routes that need the token"() {
    for (const path of ["/control-ui-config.json", "/avatar/main", "/api/users/me/avatar"])
      assert.equal((await get(path)).status, 401, path);
    const authorization = `Bearer ${readToken()}`;
    const { status } = await get("/control-ui-config.json", { authorization });
    assert.equal(status, 200);
    // An agent may have no picture, but the person may ask.
    assert.ok([200, 204, 404].includes((await get("/avatar/main", { authorization })).status));
  },

  async "the app starts again without the network"(tools) {
    const { page, context, open, shot, expectProblems } = tools;
    expectProblems(/^failed: |net::ERR_|WebSocket connection to/u);
    await open("/usage");
    await until(
      "the service worker",
      () => page.evaluate(() => navigator.serviceWorker?.controller?.state ?? null),
      (state) => state === "activated",
      30_000,
    );
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    assert.equal(scope, `${ORIGIN}${base}/`);
    await page.reload();
    await settle(page, 1500, 10_000);
    await context.setOffline(true);
    await page.reload();
    await until(
      "the page without the network",
      () => page.locator("body").innerText(),
      (text) => text.trim().length > 20,
    );
    await shot("offline");
    await context.setOffline(false);
    await until(
      "the app",
      async () => {
        if (await shell(page).isVisible()) return true;
        await page.reload();
        return false;
      },
      Boolean,
      60_000,
    );
    await shot("online-again");
  },
};

await run(checks);
