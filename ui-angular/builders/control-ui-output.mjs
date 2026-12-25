import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { generatedDirectory } from "../scripts/import-graph.mjs";
import { entryPointsOf, filesOf, joinChunks, staticFiles } from "./chunk-groups.mjs";
import { mountOf } from "./index-html.mjs";
import { loadOriginalBuild } from "./original-build.mjs";

const THEME_BOOT = "theme-boot.js";
const STATS = "browser-stats.json";
/** Copied into the build by angular.json. */
const PUBLIC = path.join(generatedDirectory, "public");

/** The shell with what its sidebar loads as soon as it is on screen. */
const SHELL = [
  "src/app/shell/app-shell.component.ts",
  "src/app/shell/sidebar/frame/app-sidebar.ts",
  "src/app/shell/sidebar/sessions/session-list.ts",
  "src/app/shell/sidebar/sessions/session-list-toolbar.ts",
  "ui/src/components/sidebar-attention-store.ts#repo",
];

/**
 * `app` is what main.ts loads while it opens the connection, and `connection` what the sign-in
 * loads piece by piece. Beside them, what the first page needs at the two addresses at which the
 * app mostly starts, and what a start without the gateway needs.
 */
export const BOOT_ENTRIES = {
  app: ["src/main.runtime.ts"],
  connection: [
    "ui/src/lib/nodes/device-signing.runtime.ts#repo",
    "ui/src/lib/nodes/device-signing.noble.ts#repo",
    "ui/src/api/gateway-hello-feature-catalog.ts#repo",
    "ui/src/lib/sessions/session-message-subscriptions.runtime.ts#repo",
  ],
  chat: [...SHELL, "src/app/pages/chat/chat.page.ts"],
  new: [...SHELL, "src/app/pages/new-session/new-session.page.ts"],
  offline: ["src/app/shell/login/login-view.ts"],
};
/** Of main.ts, its styles, `app` and `connection`, in bytes. */
const FIRST_LOAD_LIMIT = 1_500_000;
/** The gateway takes a page with more than 128 scripts and styles for a broken build. */
const MAX_PRELOADS = 100;
/** Loaded by the choice of the person or by the content of a message, so never ahead. */
const OPTIONAL = [
  /\/generated\/locales\//u,
  /\/packages\/mermaid-renderer\/src\/pele\.min\.ts/u,
  /markdown-math\.runtime\.ts/u,
];

const isOptional = (source) => OPTIONAL.some((pattern) => pattern.test(source));

/** The script that a theme of the person needs before the first paint, for the dev server. */
export function serveThemeBoot(source) {
  return (request, response, next) => {
    if (request.url?.split("?", 1)[0] !== `/${THEME_BOOT}`) {
      next();
      return;
    }
    response.setHeader("Content-Type", "text/javascript; charset=utf-8");
    response.end(source);
  };
}

/** The same script beside a build that keeps its names. */
export async function finishDevelopmentOutput({ directory }) {
  const { CONTROL_UI_THEME_BOOT } = await loadOriginalBuild();
  fs.writeFileSync(path.join(directory, THEME_BOOT), CONTROL_UI_THEME_BOOT);
}

const isOutput = (file) => /^(?:[^/]+\.(?:js|css)|media\/[^/]+)$/u.test(file);
const inAssets = (file) => `assets/${path.posix.basename(file)}`;

/** The files that BOOT_ENTRIES and the first load come to, by route, without the first load. */
export function bootFiles(outputs, { app, connection = [], ...entries } = BOOT_ENTRIES) {
  const names = Object.keys(outputs);
  const initial = new Set();
  for (const name of names.filter((file) => /^(?:main|styles)-[^/]+$/u.test(file))) {
    staticFiles(outputs, name, initial);
  }
  if (initial.size === 0) throw new Error("The build has no main script.");
  const appFiles = [...filesOf(outputs, [...app, ...connection])].filter(
    (file) => !initial.has(file),
  );
  const first = new Set([...initial, ...appFiles]);
  const routes = Object.fromEntries(
    Object.entries(entries).map(([route, sources]) => [
      route,
      [...filesOf(outputs, sources)].filter((file) => !first.has(file)),
    ]),
  );
  return { initial: [...initial], app: appFiles, routes };
}

/** Everything until the app can show something. angular.json sees only what main.ts imports. */
function firstLoad(directory, files) {
  const contents = files.map((file) => fs.readFileSync(path.join(directory, inAssets(file))));
  const bytes = contents.reduce((sum, content) => sum + content.length, 0);
  const gzip = contents.reduce((sum, content) => sum + gzipSync(content).length, 0);
  const kilobytes = (size) => `${Math.round(size / 1000)} kB`;
  if (bytes > FIRST_LOAD_LIMIT) {
    throw new Error(
      `The first load has ${kilobytes(bytes)}, more than ${kilobytes(FIRST_LOAD_LIMIT)}. ` +
        "Load what is not on screen at the start on demand.",
    );
  }
  return `${files.length} files, ${kilobytes(bytes)} (${kilobytes(gzip)} with gzip)`;
}

/**
 * The gateway keeps, compresses and announces only files in assets/, and so does the service
 * worker. All of them name each other relative to their own place, so they can move together.
 */
function moveToAssets(directory, outputs) {
  const files = Object.keys(outputs).filter(
    (file) => isOutput(file) && fs.existsSync(path.join(directory, file)),
  );
  const media = files.filter((file) => file.startsWith("media/"));
  fs.mkdirSync(path.join(directory, "assets"), { recursive: true });
  for (const file of files) {
    const target = path.join(directory, inAssets(file));
    if (fs.existsSync(target)) throw new Error(`Two files of the build are named ${target}.`);
    fs.renameSync(path.join(directory, file), target);
    if (media.length === 0 || !/\.(?:js|css)$/u.test(file)) continue;
    const text = fs.readFileSync(target, "utf8");
    const moved = media.reduce(
      (all, name) => all.replaceAll(`./${name}`, `./${path.posix.basename(name)}`),
      text,
    );
    if (moved !== text) fs.writeFileSync(target, moved);
  }
  if (media.length > 0) fs.rmdirSync(path.join(directory, "media"));
  return files;
}

const preload = (start, file) =>
  file.endsWith(".css")
    ? `<link rel="preload" as="style" crossorigin="" href="${start}${inAssets(file)}">`
    : `<link rel="modulepreload" crossorigin="" href="${start}${inAssets(file)}">`;

/** Angular's own preloads name the files as they were before joinChunks. */
const withoutPreloads = (html) => html.replace(/<link\b[^>]*\brel="modulepreload"[^>]*>/gu, "");

/** The gateway keeps the one of the two lists that fits the address. The largest files come first. */
function preloadTemplates({ start, outputs, routes, attribute }) {
  return ["chat", "new"]
    .map((route) => {
      const links = routes[route]
        .toSorted((a, b) => outputs[b].bytes - outputs[a].bytes)
        .slice(0, MAX_PRELOADS)
        .map((file) => preload(start, file));
      return `<template ${attribute}="${route}">${links.join("")}</template>`;
    })
    .join("");
}

/** The frame is on screen without them, so the styles do not hold up the first paint. */
const loadBesidePaint = (html) =>
  html.replace(
    /<link\b(?=[^>]*\brel="stylesheet")[^>]*>/gu,
    (link) =>
      link.replace('rel="stylesheet"', 'rel="preload" as="style"') +
      link.replace(/>$/u, ' id="openclaw-boot-styles" media="print">'),
  );

const PICTURE_RENDERER = "@resvg/resvg-js";

/**
 * The gateway serves it as /share/card.png, and as /share/session/card.png while it cannot draw a
 * card of the session. The package has a native part for each system: a build on a system without
 * it has no picture. What fails while drawing still fails the build.
 */
async function writeSocialCard({ original, directory, warn, loadPictureRenderer }) {
  try {
    await loadPictureRenderer();
  } catch (error) {
    const [reason] = String(error?.message ?? error).split("\n", 1);
    warn(
      `${reason}. This build has no social-card.png, ` +
        "so the gateway answers a request for the picture of a shared link with 404.",
    );
    return;
  }
  const emitFile = ({ fileName, source }) =>
    fs.writeFileSync(path.join(directory, fileName), source);
  await original.controlUiSocialCardPlugin().buildStart.call({ emitFile });
}

async function compress(original, directory, boot) {
  const found = fs.readdirSync(path.join(directory, "assets"), {
    recursive: true,
    withFileTypes: true,
  });
  const names = found
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(path.relative(directory, entry.parentPath), entry.name))
    .map((name) => name.split(path.sep).join("/"));
  const waiting = names.filter((name) => !/\.(?:br|gz|list)$/u.test(name));
  const gzipped = [];
  const next = async () => {
    for (let file = waiting.pop(); file; file = waiting.pop()) {
      const source = fs.readFileSync(path.join(directory, file));
      const variants = await original.createControlUiPrecompressedAssetVariants(file, source, boot);
      for (const variant of variants) {
        fs.writeFileSync(path.join(directory, variant.fileName), variant.source);
        if (variant.fileName.endsWith(".gz")) gzipped.push(file);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, next));
  fs.writeFileSync(path.join(directory, "assets/gzip.list"), gzipped.toSorted().join("\n"));
}

/**
 * Turns the output of Angular into what the gateway serves and what sw.js keeps for a start
 * without the gateway: the same steps as in ui/vite.config.ts, with its functions.
 */
export async function finishGatewayOutput({
  base,
  directory,
  buildInfo,
  baseHref,
  publicDirectory = PUBLIC,
  entries = BOOT_ENTRIES,
  join = joinChunks,
  keepStats = false,
  loadPictureRenderer = () => import(PICTURE_RENDERER),
  log = () => undefined,
  warn = log,
}) {
  const original = await loadOriginalBuild();
  const statsFile = path.join(base, STATS);
  const stats = JSON.parse(fs.readFileSync(statsFile, "utf8"));
  const { outputs, main, renamedMain } = await join({ directory, entries, outputs: stats.outputs });
  if (keepStats) fs.writeFileSync(statsFile, JSON.stringify({ ...stats, outputs }));
  else fs.rmSync(statsFile);
  const files = moveToAssets(directory, outputs);

  const { CONTROL_UI_THEME_BOOT: theme, CONTROL_UI_ROUTE_PRELOAD_ATTRIBUTE: attribute } = original;
  const themeHash = createHash("sha256").update(theme).digest("hex").slice(0, 12);
  const themeAsset = `assets/theme-boot-${themeHash}.js`;
  fs.writeFileSync(path.join(directory, themeAsset), theme);

  const mount = mountOf(baseHref);
  const start = mount ? `${mount}/` : "./";
  const { initial, app, routes } = bootFiles(outputs, entries);
  const htmlPath = path.join(directory, "index.html");
  const addressed = files.reduce(
    (html, file) => html.replaceAll(`"${start}${file}"`, `"${start}${inAssets(file)}"`),
    fs.readFileSync(htmlPath, "utf8").replaceAll(`"${start}${main}"`, `"${start}${renamedMain}"`),
  );
  const besideMain = initial.filter((file) => file.endsWith(".js") && file !== renamedMain);
  const complete = loadBesidePaint(withoutPreloads(addressed))
    .replaceAll(`/${THEME_BOOT}`, `/${themeAsset}`)
    .replace(/<script\b(?![^>]*\bdata-cfasync\s*=)/giu, '<script data-cfasync="false"')
    .replace(
      /<\/head>/iu,
      (end) =>
        [...besideMain, ...app].map((file) => preload(start, file)).join("") +
        preloadTemplates({ start, outputs, routes, attribute }) +
        end,
    );
  fs.writeFileSync(htmlPath, original.compactControlUiDocument(complete));

  original.setOptionalAssets(
    files
      .filter((file) => {
        const sources = entryPointsOf(outputs[file]);
        return sources.length > 0 && sources.every(isOptional);
      })
      .map(inAssets),
  );
  const boot = [...new Set([...initial, ...app, ...Object.values(routes).flat()])].map(inAssets);
  const deferred = await original.refreshControlUiBuildOutput(
    directory,
    buildInfo,
    boot,
    publicDirectory,
  );
  await compress(original, directory, new Set(boot));
  await writeSocialCard({ original, directory, warn, loadPictureRenderer });

  const health = original.inspectControlUiRootAssets(directory, buildInfo.buildId);
  if (health.kind !== "ready") {
    throw new Error(`The gateway would refuse this build: ${JSON.stringify(health)}`);
  }
  log(
    `Build ${buildInfo.buildId} for the gateway: ${boot.length} files for a start without it, ` +
      `${deferred.count} more in the background (${Math.round(deferred.rawBytes / 1024)} kB). ` +
      `First load: ${firstLoad(directory, [...initial, ...app])}.\n`,
  );
}
