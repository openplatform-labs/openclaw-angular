import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { projectRoot } from "../scripts/import-graph.mjs";
import {
  BOOT_ENTRIES,
  bootFiles,
  finishDevelopmentOutput,
  finishGatewayOutput,
} from "./control-ui-output.mjs";
import { indexHtmlTransformer } from "./index-html.mjs";
import { loadOriginalBuild } from "./original-build.mjs";

const BUILD_INFO = { version: "1.2.3", commit: null, builtAt: null, buildId: "1.2.3-test" };
const ENTRIES = {
  app: ["src/main.runtime.ts"],
  chat: ["pages/chat.page.ts"],
  new: ["pages/new.page.ts"],
  offline: ["login.ts"],
};
const LONG = "/* this text makes the file long enough to be compressed */\n".repeat(80);

const statics = (...files) => files.map((file) => ({ path: file, kind: "import-statement" }));
const FILES = {
  "main-AAAAAAAA.js": {
    imports: [
      ...statics("chunk-SHAREDAA.js"),
      { path: "main.runtime-RRRRRRRR.js", kind: "dynamic-import" },
    ],
  },
  "main.runtime-RRRRRRRR.js": {
    entryPoint: "src/main.runtime.ts",
    imports: statics("chunk-SHAREDAA.js", "chunk-ANGULARA.js"),
  },
  "chunk-ANGULARA.js": { imports: [] },
  "styles-BBBBBBBB.css": { imports: [], text: 'a{background:url("./media/art-CCCCCCCC.png")}' },
  "chunk-SHAREDAA.js": { imports: [] },
  "chat.page-DDDDDDDD.js": {
    entryPoint: "src/app/pages/chat.page.ts",
    imports: [
      ...statics("chunk-SHAREDAA.js", "chunk-ANGULARA.js", "chunk-CHATPART.js"),
      { path: "fr-FFFFFFFF.js", kind: "dynamic-import" },
    ],
  },
  "chunk-CHATPART.js": {
    imports: [],
    bytes: 9000,
    text: `${LONG}export const worker=new URL("./media/worker-EEEEEEEE.js",import.meta.url)`,
  },
  "new.page-GGGGGGGG.js": { entryPoint: "src/app/pages/new.page.ts", imports: [] },
  "login-HHHHHHHH.js": { entryPoint: "src/app/login.ts", imports: [] },
  "later-IIIIIIII.js": { entryPoint: "src/app/later.ts", imports: [] },
  "fr-FFFFFFFF.js": { entryPoint: "work/generated/locales/fr.ts", imports: [] },
  "media/art-CCCCCCCC.png": { imports: [], text: "picture" },
  "media/worker-EEEEEEEE.js": { imports: [], text: "postMessage(1)" },
};

/** chunk-groups.test.mjs joins files. The names stay here, so that each file can be found again. */
const keep = async ({ outputs }) => ({
  outputs,
  main: "main-AAAAAAAA.js",
  renamedMain: "main-AAAAAAAA.js",
});

async function build(t, baseHref, join = keep, options = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "control-ui-output-"));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const directory = path.join(base, "browser");
  const publicDirectory = path.join(base, "public");
  const write = (folder, file, text) => {
    fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    fs.writeFileSync(path.join(folder, file), text);
  };
  for (const [file, { text = "export{}" }] of Object.entries(FILES)) write(directory, file, text);
  for (const folder of [directory, publicDirectory]) {
    write(folder, "favicon.svg", "<svg/>");
    write(folder, "fonts/inter.css", '@font-face{src:url("inter.woff2")}');
    write(folder, "fonts/inter.woff2", "font");
    write(folder, "manifest.webmanifest", '{"icons":[{"src":"favicon.svg"}]}');
  }
  write(directory, "pdf-preview-worker.js", "postMessage(2)");
  write(directory, "assets/plugins/memory/1a2b/index.js", LONG.repeat(6));
  const outputs = Object.fromEntries(
    Object.entries(FILES).map(([file, { text, ...output }]) => [file, { bytes: 10, ...output }]),
  );
  write(base, "browser-stats.json", JSON.stringify({ outputs }));
  const source = fs
    .readFileSync(path.join(projectRoot, "src/index.html"), "utf8")
    .replace(
      "</head>",
      '<link rel="stylesheet" href="styles-BBBBBBBB.css" crossorigin="anonymous">' +
        // joinChunks has put this one into another file.
        '<link rel="modulepreload" href="chunk-JOINEDAW.js" crossorigin="anonymous">' +
        '<link rel="modulepreload" href="chunk-SHAREDAA.js" crossorigin="anonymous"></head>',
    )
    .replace(
      "</body>",
      '<script src="main-AAAAAAAA.js" type="module" crossorigin="anonymous"></script></body>',
    );
  write(
    directory,
    "index.html",
    await indexHtmlTransformer(baseHref, { buildInfo: BUILD_INFO, forGateway: true })(source),
  );
  const messages = [];
  await finishGatewayOutput({
    base,
    directory,
    publicDirectory,
    buildInfo: BUILD_INFO,
    baseHref,
    entries: ENTRIES,
    join,
    log: (message) => messages.push(message),
    ...options,
  });
  const read = (file) => fs.readFileSync(path.join(directory, file), "utf8");
  const worker = JSON.parse(/^const OFFLINE_BOOT = (.+);$/mu.exec(read("sw.js"))[1]);
  return { base, directory, read, worker, html: read("index.html"), messages };
}

const addresses = (html) =>
  [...html.matchAll(/<(?:link|script)\b[^>]*?\s(?:href|src)="([^"]*)"/gu)].map(([, url]) => url);

test("the gateway finds, keeps and compresses the files of the app in assets/", async (t) => {
  const { base, directory, read, html } = await build(t);
  assert.ok(!fs.existsSync(path.join(base, "browser-stats.json")));
  assert.ok(!fs.existsSync(path.join(directory, "media")));
  assert.deepEqual(
    fs.readdirSync(directory).filter((file) => file.endsWith(".js")),
    ["pdf-preview-worker.js", "sw.js"],
  );
  assert.equal(read("assets/styles-BBBBBBBB.css"), 'a{background:url("./art-CCCCCCCC.png")}');
  assert.match(read("assets/chunk-CHATPART.js"), /new URL\("\.\/worker-EEEEEEEE\.js"/u);
  for (const address of addresses(html).filter((url) => /\.(?:js|css)$/u.test(url))) {
    assert.match(address, /^\.\/assets\/[^/]+-[\w-]{8,}\.(?:js|css)$/u);
    assert.ok(fs.existsSync(path.join(directory, address)), address);
  }
  const packed = path.join(directory, "assets/chunk-CHATPART.js");
  const original = fs.readFileSync(packed);
  assert.deepEqual(brotliDecompressSync(fs.readFileSync(`${packed}.br`)), original);
  assert.deepEqual(gunzipSync(fs.readFileSync(`${packed}.gz`)), original);
  assert.ok(read("assets/gzip.list").split("\n").includes("assets/chunk-CHATPART.js"));
  // The settings view of a plugin, see plugin-settings.mjs.
  assert.ok(read("assets/gzip.list").split("\n").includes("assets/plugins/memory/1a2b/index.js"));
});

test("a build for one path keeps that path", async (t) => {
  const { html } = await build(t, "/ui/");
  assert.ok(html.includes('data-openclaw-control-ui-base-path="/ui"'));
  assert.ok(html.includes('src="/ui/assets/main-AAAAAAAA.js"'));
  assert.deepEqual(
    addresses(html).filter((url) => !url.startsWith("/ui/")),
    [],
  );
});

test("a chosen theme is there before the first paint, from a file that may be cached", async (t) => {
  const { html, read } = await build(t);
  const { CONTROL_UI_THEME_BOOT } = await loadOriginalBuild();
  const [file] = /assets\/theme-boot-[\da-f]{12}\.js/u.exec(html);
  assert.equal(read(file), CONTROL_UI_THEME_BOOT);
  assert.doesNotMatch(html, /\/theme-boot\.js/u);
});

test("styles do not hold up the frame, and the script of the app waits for them", async (t) => {
  const { html } = await build(t);
  const [, media] = /<link\b[^>]*\brel="stylesheet"[^>]*\bmedia="(\w+)"[^>]*>/u.exec(html);
  assert.equal(media, "print");
  assert.match(html, /<link\b[^>]*\brel="stylesheet"[^>]*\bid="openclaw-boot-styles"/u);
  assert.match(html, /<link\b[^>]*\brel="preload" as="style"[^>]*styles-BBBBBBBB\.css"/u);
  for (const [script] of html.matchAll(/<script\b[^>]*>/gu)) {
    assert.match(script, /data-cfasync="false"/u);
  }
});

test("the gateway announces what the opened page needs, and no more", async (t) => {
  const { html } = await build(t);
  const { selectControlUiRoutePreloads } = await loadOriginalBuild();
  const preloads = (route) =>
    [
      ...selectControlUiRoutePreloads(html, route).matchAll(
        /rel="modulepreload"[^>]*assets\/([^"]+)"/gu,
      ),
    ].map(([, file]) => file);
  // What main.ts needs and what it loads while it connects, for every address.
  const app = ["chunk-SHAREDAA.js", "main.runtime-RRRRRRRR.js", "chunk-ANGULARA.js"];
  // The largest first, and neither the first load nor what loads on demand.
  assert.deepEqual(preloads("chat"), [...app, "chunk-CHATPART.js", "chat.page-DDDDDDDD.js"]);
  assert.deepEqual(preloads("new"), [...app, "new.page-GGGGGGGG.js"]);
  assert.deepEqual(preloads(null), app);
});

test("the page starts the script under the name that it has after joining", async (t) => {
  const { html, directory } = await build(t, undefined, async ({ directory: folder, outputs }) => {
    const { "main-AAAAAAAA.js": main, ...others } = outputs;
    fs.renameSync(path.join(folder, "main-AAAAAAAA.js"), path.join(folder, "main-JOINED00.js"));
    return {
      outputs: { ...others, "main-JOINED00.js": main },
      main: "main-AAAAAAAA.js",
      renamedMain: "main-JOINED00.js",
    };
  });
  assert.match(html, /<script\b[^>]*src="\.\/assets\/main-JOINED00\.js"/u);
  assert.doesNotMatch(html, /main-AAAAAAAA/u);
  assert.ok(fs.existsSync(path.join(directory, "assets/main-JOINED00.js")));
});

test("a first load that is too large fails the build", async (t) => {
  await assert.rejects(
    build(t, undefined, async ({ directory, outputs }) => {
      fs.writeFileSync(path.join(directory, "chunk-ANGULARA.js"), "/*a*/".repeat(300_001));
      return keep({ outputs });
    }),
    /The first load has 1500 kB, more than 1500 kB/u,
  );
});

test("sw.js knows this build and what a start without the gateway needs", async (t) => {
  const { directory, html, read, worker } = await build(t);
  assert.match(read("sw.js"), /const EMBEDDED_CACHE_VERSION = "1\.2\.3-test";/u);
  assert.equal(worker.html, html);
  const names = (list) => list.map(({ path: file }) => file.replace(/\?.*/u, ""));
  assert.deepEqual(names(worker.assets), [
    "assets/chat.page-DDDDDDDD.js",
    "assets/chunk-ANGULARA.js",
    "assets/chunk-CHATPART.js",
    "assets/chunk-SHAREDAA.js",
    "assets/login-HHHHHHHH.js",
    "assets/main-AAAAAAAA.js",
    "assets/main.runtime-RRRRRRRR.js",
    "assets/new.page-GGGGGGGG.js",
    "assets/styles-BBBBBBBB.css",
    "fonts/inter.css",
    "fonts/inter.woff2",
  ]);
  // A language loads when it is chosen, so it is not stored ahead.
  assert.ok(names(worker.deferredAssets).includes("assets/later-IIIIIIII.js"));
  assert.ok(!names(worker.deferredAssets).includes("assets/fr-FFFFFFFF.js"));
  for (const { path: file, integrity } of [...worker.assets, ...worker.deferredAssets]) {
    const content = fs.readFileSync(path.join(directory, file.replace(/\?.*/u, "")));
    const digest = createHash("sha256").update(content).digest("base64");
    assert.equal(integrity, `sha256-${digest}`, file);
  }
});

/** What the gateway promises about /share/card.png in the page of a shared link. */
const CARD_SIZE = [1200, 630];

test("a shared link has the picture of the original generator", async (t) => {
  const { directory, worker, messages } = await build(t);
  assert.ok(!messages.some((message) => message.includes("no social-card.png")));
  const card = fs.readFileSync(path.join(directory, "social-card.png"));
  assert.deepEqual(card.subarray(0, 8), Buffer.from("\x89PNG\r\n\x1a\n", "latin1"));
  assert.deepEqual([card.readUInt32BE(16), card.readUInt32BE(20)], CARD_SIZE);

  const { renderSocialPreviewSvg, socialPreviewFontFiles } =
    await import("../../ui/config/control-ui-social-preview.ts");
  const { Resvg } = await import("@resvg/resvg-js");
  const draw = (fontFiles) =>
    new Resvg(renderSocialPreviewSvg(), { font: { loadSystemFonts: false, fontFiles } })
      .render()
      .asPng();
  assert.ok(card.equals(draw(socialPreviewFontFiles.map((file) => fileURLToPath(file)))));
  // Without its fonts the picture would have no text, and nothing would fail.
  assert.ok(!card.equals(draw([])));
  // Only other sites ask for it, so the service worker does not store it.
  assert.ok(!JSON.stringify([worker.assets, worker.deferredAssets]).includes("social-card"));
});

test("a build without the native part of the renderer warns and has no picture", async (t) => {
  const warnings = [];
  const { directory, html } = await build(t, undefined, keep, {
    warn: (message) => warnings.push(message),
    loadPictureRenderer: async () => {
      throw new Error("Cannot find module '@resvg/resvg-js-linux-x64-gnu'\nRequire stack:\n- a.js");
    },
  });
  assert.deepEqual(warnings, [
    "Cannot find module '@resvg/resvg-js-linux-x64-gnu'. This build has no social-card.png, " +
      "so the gateway answers a request for the picture of a shared link with 404.",
  ]);
  assert.ok(!fs.existsSync(path.join(directory, "social-card.png")));
  assert.match(html, /assets\/main-AAAAAAAA\.js/u);
});

test("the gateway takes the build for a complete one of this version", async (t) => {
  const { directory, html } = await build(t);
  const { inspectControlUiRootAssets } = await loadOriginalBuild();
  assert.match(html, /data-openclaw-control-ui-build-id="1\.2\.3-test-[\da-f]{64}"/u);
  assert.equal(inspectControlUiRootAssets(directory, "1.2.3-test").kind, "ready");
  assert.equal(inspectControlUiRootAssets(directory, "1.2.4").kind, "stale");
  fs.rmSync(path.join(directory, "assets/main-AAAAAAAA.js"));
  assert.equal(inspectControlUiRootAssets(directory, "1.2.3-test").kind, "incomplete");
});

test("the files of BOOT_ENTRIES exist, and a page that moved fails the build", () => {
  for (const file of Object.values(BOOT_ENTRIES).flat()) {
    const ofRepository = file.startsWith("ui/");
    const folder = ofRepository ? path.dirname(projectRoot) : projectRoot;
    assert.equal(file.endsWith("#repo"), ofRepository, file);
    assert.ok(fs.existsSync(path.join(folder, file.replace("#repo", ""))), file);
  }
  assert.throws(
    () => bootFiles({ "main-AAAAAAAA.js": { imports: [] } }, { app: [], chat: ["gone.page.ts"] }),
    /gone\.page\.ts of BOOT_ENTRIES/u,
  );
});

test("a development build has the same script for a chosen theme", async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "control-ui-output-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  await finishDevelopmentOutput({ directory });
  const { CONTROL_UI_THEME_BOOT } = await loadOriginalBuild();
  assert.equal(
    fs.readFileSync(path.join(directory, "theme-boot.js"), "utf8"),
    CONTROL_UI_THEME_BOOT,
  );
});
