// Built plugins on the mock gateway, for the scripts of this folder.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repository = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../../../..",
);
export const fixtures = await import(
  path.join(repository, "scripts/lib/plugin-view-benchmark-fixtures.ts")
);

const TYPES = { ".css": "text/css", ".js": "text/javascript" };

export function readPlugin(plugin) {
  if (typeof plugin !== "string") return scriptPlugin(plugin);
  const pluginId = plugin;
  const folder = process.env.OPENCLAW_UI_PLUGIN_BUNDLES;
  assert.ok(
    folder,
    "Set OPENCLAW_UI_PLUGIN_BUNDLES to a folder with built plugins, one folder for each: its openclaw.plugin.json and dist/control-ui.",
  );
  const root = path.join(folder, pluginId);
  const { controlUi } = JSON.parse(
    fs.readFileSync(path.join(root, "openclaw.plugin.json"), "utf8"),
  );
  const generation = path.dirname(controlUi.entry);
  const revision = path.basename(generation);
  // controlUiPluginAssetPrefix in src/gateway/control-ui-plugin-assets-contract.ts
  const prefix = `/__openclaw__/plugins/control-ui/${pluginId}/${revision}/`;
  const files = fs.readdirSync(path.join(root, generation));
  return {
    assets: files.map((name) => [
      prefix + name,
      {
        body: fs.readFileSync(path.join(root, generation, name)),
        contentType: TYPES[path.extname(name)] ?? "application/octet-stream",
      },
    ]),
    grant: { pluginId, path: `/__openclaw__/plugins/control-ui/${pluginId}/`, match: "prefix" },
    descriptor: {
      pluginId,
      name: pluginId,
      revision,
      entryUrl: prefix + path.basename(controlUi.entry),
      styles: (controlUi.styles ?? []).map((file) => prefix + path.basename(file)),
    },
  };
}

function scriptPlugin({ pluginId, name, script }) {
  const path = `/__openclaw__/plugins/control-ui/${pluginId}/`;
  const entryUrl = `${path}one/index.js`;
  return {
    assets: [[entryUrl, { body: script, contentType: TYPES[".js"] }]],
    grant: { pluginId, path, match: "prefix" },
    descriptor: { pluginId, name, revision: "one", entryUrl, styles: [] },
  };
}

/**
 * Lets the gateway grant these plugins. `tabs` are the pages that they announce, `methods` what
 * they may call. Counts from the next time the page connects. A plugin is the name of its folder,
 * or `{ pluginId, name, script }`.
 */
export async function installPlugins({ page, gateway }, wanted, { tabs = [], methods = [] }) {
  const plugins = wanted.map(readPlugin);
  const assets = new Map(plugins.flatMap((plugin) => plugin.assets));
  const catalog = (shown) => ({
    revision: shown.map(({ descriptor }) => descriptor.revision).join("-") || "none",
    plugins: shown.map(({ descriptor }) => descriptor),
    diagnostics: [],
  });
  const requested = [];
  await page.route("**/__openclaw__/plugins/control-ui/**", (route) => {
    requested.push(new URL(route.request().url()).pathname);
    const asset = assets.get(new URL(route.request().url()).pathname);
    return route.fulfill(asset ? { status: 200, ...asset } : { status: 404 });
  });
  const answerList = (shown) =>
    gateway.answer("plugins.controlUi.list", { result: catalog(shown) });
  let shownTabs = tabs;
  let hello;
  // The same page may only load what the gateway has granted to it.
  const admit = (admitted) => gateway.configure({ pluginFrameGrants: admitted });
  const answer = () => {
    answerList(plugins);
    gateway.answer("plugins.controlUi.report", { result: { ok: true } });
    // The app asks for this again when the plugins have changed.
    gateway.answer("plugins.uiDescriptors", () => ({
      result: {
        ok: true,
        descriptors: [],
        methods: hello.features.methods,
        controlUiTabs: hello.controlUiTabs,
        controlUiWidgetKinds: hello.controlUiWidgetKinds ?? [],
        controlUiLinkReaders: hello.controlUiLinkReaders ?? [],
        pluginSurfaceUrls: hello.pluginSurfaceUrls ?? {},
      },
    }));
    admit(plugins.map(({ grant }) => grant));
  };
  answer();
  const added = [
    "plugins.controlUi.list",
    "plugins.controlUi.report",
    "plugins.uiDescriptors",
    ...methods,
  ];
  await page.routeWebSocket(/.*/u, (client) => {
    const server = client.connectToServer();
    client.onMessage((data) => server.send(data));
    server.onMessage((data) => {
      const frame = typeof data === "string" ? JSON.parse(data) : undefined;
      const advertised = frame?.payload?.features?.methods;
      if (!advertised) {
        client.send(data);
        return;
      }
      advertised.push(...added.filter((method) => !advertised.includes(method)));
      hello = frame.payload;
      hello.controlUiTabs = [...(hello.controlUiTabs ?? []), ...shownTabs];
      client.send(JSON.stringify(frame));
    });
  });
  return {
    requested,
    /** Again, after `gateway.reset()`. */
    answer,
    /** From the next time the page loads, the gateway lists the plugins, but may grant no code. */
    admitCode: (admitted) => admit(admitted ? plugins.map(({ grant }) => grant) : []),
    /** What the gateway does when the person switches a plugin off or on. */
    grant(ids) {
      const shown = plugins.filter(({ descriptor }) => ids.includes(descriptor.pluginId));
      answerList(shown);
      shownTabs = tabs.filter(({ pluginId }) => ids.includes(pluginId));
      hello.controlUiTabs = [
        ...hello.controlUiTabs.filter((tab) => !tabs.includes(tab)),
        ...shownTabs,
      ];
      gateway.emit("plugins.controlUi.changed", { revision: catalog(shown).revision });
    },
  };
}

// The fixture still uses the earlier names of these.
const EARLIER = { connections_detail: "connections", records_detail: "records" };

/** Answers for a plugin from the fixtures of the benchmark in scripts/lib. */
export function answerFixture(gateway, fixture) {
  const setRequestHandler = (method, handler) =>
    gateway.answer(
      method,
      (params) =>
        new Promise((resolve) => {
          const actionId = EARLIER[params.actionId] ?? params.actionId;
          try {
            handler({
              params: { ...params, actionId },
              respond: (result) => resolve({ result }),
            });
          } catch (error) {
            console.error(`${method}: ${error.message}`);
            resolve({ error: { code: "UNAVAILABLE", message: error.message } });
          }
        }),
    );
  globalThis.window = { openclawControlUiE2eGateway: { setRequestHandler } };
  try {
    fixtures.installRemainingPluginMock(fixture);
  } finally {
    delete globalThis.window;
  }
}

/** Holds the next answers of a method until they are released. */
export function holdAnswers(gateway, method) {
  const waiting = [];
  gateway.answer(method, () => new Promise((resolve) => waiting.push(resolve)));
  return {
    count: () => waiting.length,
    release: (answer) => waiting.splice(0).forEach((resolve) => resolve(answer)),
  };
}

export const isFocused = (locator) =>
  locator.evaluate((element) => element === element.getRootNode().activeElement);

/** Goes there with the keyboard alone, and sees the focus ring. */
export async function tabTo(page, locator, limit = 60) {
  for (let step = 0; step < limit; step += 1) {
    if (await isFocused(locator)) {
      const ring = await locator.evaluate((element) => {
        const { outlineStyle, outlineWidth, boxShadow } = getComputedStyle(element);
        return (outlineStyle !== "none" && outlineWidth !== "0px") || boxShadow !== "none";
      });
      assert.ok(ring, "The element with the focus shows no focus ring.");
      return;
    }
    await page.keyboard.press("Tab");
  }
  assert.fail("The keyboard does not reach the element.");
}

export async function until(what, read, accept, limit = 8000) {
  const end = Date.now() + limit;
  for (;;) {
    const value = await read();
    if (accept(value)) return value;
    if (Date.now() > end) assert.fail(`${what}: ${JSON.stringify(value)}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
