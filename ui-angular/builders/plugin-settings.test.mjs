import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { build } from "esbuild";
import { projectRoot, repoRoot } from "../scripts/import-graph.mjs";
import { PLUGIN_SETTINGS_FOLDER, readPluginSettings } from "./plugin-settings.mjs";
import { repoSourcesPlugin } from "./repo-sources-plugin.mjs";

const PLUGINS = path.join(repoRoot, "ui/src/plugins");
const SETTINGS_VIEWS = ["control-ui-settings-distribution.ts", "controlUiSettingsDistributions"];
const VIEWS = ["control-ui-distribution.ts", "controlUiPluginDistributions"];
const FILES = { "chunk-1.js": "export const a = 1;", "index.css": "p{}", "index.js": "export {}" };
const PLACES = [{ section: "memory", panel: "overview" }];

/** A built plugin as the repository packs it: the folder is named after its contents. */
function writePlugin(folder, id, { files = FILES, controlUi, generation, ...manifest } = {}) {
  const hash = createHash("sha256");
  for (const name of Object.keys(files).toSorted((a, b) => a.localeCompare(b))) {
    hash.update(`${name}\0${files[name].length}\0`).update(files[name]);
  }
  const directory = `dist/control-ui/${generation ?? hash.digest("hex")}`;
  const root = path.join(folder, id);
  fs.mkdirSync(path.join(root, directory), { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    fs.writeFileSync(path.join(root, directory, name), text);
  }
  fs.writeFileSync(
    path.join(root, "openclaw.plugin.json"),
    JSON.stringify({
      id,
      controlUi: {
        entry: `${directory}/index.js`,
        styles: [`${directory}/index.css`],
        activation: "settings-only",
        settingsViews: PLACES,
        ...controlUi,
      },
      ...manifest,
    }),
  );
  fs.writeFileSync(
    path.join(root, "package.json"),
    JSON.stringify({ name: `@fixture/${id}`, version: "1.2.3" }),
  );
  return path.join(root, directory);
}

function temporary(t) {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "plugin-settings-")));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  return folder;
}

async function distributions(modules, name = "app.js", [source, exported] = SETTINGS_VIEWS) {
  const entry = path.join(PLUGINS, source);
  const { outputFiles } = await build({
    absWorkingDir: projectRoot,
    entryPoints: [entry],
    outfile: name,
    bundle: true,
    format: "esm",
    write: false,
    logLevel: "silent",
    plugins: [repoSourcesPlugin({ entry, modules })],
  });
  const text = outputFiles[0].text.replace(
    "import.meta.url",
    JSON.stringify(`https://gateway.test/ui/${name}`),
  );
  return (await import(`data:text/javascript,${encodeURIComponent(text)}`))[exported];
}

test("a build without a folder has no settings views and asks for nothing", async () => {
  assert.equal(process.env[PLUGIN_SETTINGS_FOLDER], undefined);
  const { modules, serve } = await readPluginSettings();
  assert.deepEqual(await distributions(modules), []);
  let passed = 0;
  serve({ url: "/assets/plugins/memory/index.js" }, {}, () => (passed += 1));
  assert.equal(passed, 1);
});

test("copies the files of plugins with settings views and names them to the app", async (t) => {
  const folder = temporary(t);
  const input = writePlugin(folder, "memory-fixture");
  fs.mkdirSync(path.join(folder, "no-plugin"));
  fs.writeFileSync(path.join(input, "index.js.gz"), "not an asset");
  const { modules, serve, write } = await readPluginSettings(folder);
  const site = temporary(t);
  write(site);
  assert.deepEqual(fs.readdirSync(path.join(site, "assets/plugins")), ["memory-fixture"]);
  const [revision] = fs.readdirSync(path.join(site, "assets/plugins/memory-fixture"));
  assert.match(revision, /^[0-9a-f]{64}$/u);
  const output = `assets/plugins/memory-fixture/${revision}`;
  const written = fs.readdirSync(path.join(site, output)).toSorted();
  assert.deepEqual(
    Object.fromEntries(
      written.map((name) => [name, fs.readFileSync(path.join(site, output, name), "utf8")]),
    ),
    FILES,
  );
  for (const [script, start] of [
    ["app.js", "https://gateway.test/ui/"],
    ["assets/app.js", "https://gateway.test/ui/"],
  ]) {
    assert.deepEqual(await distributions(modules, script), [
      {
        pluginId: "memory-fixture",
        entry: `${start}${output}/index.js`,
        styles: [`${start}${output}/index.css`],
        settingsViews: PLACES.map((place) => ({ ...place, settings: {} })),
      },
    ]);
  }

  const headers = {};
  let body;
  const response = { setHeader: (name, value) => (headers[name] = value), end: (v) => (body = v) };
  serve({ url: `/${output}/index.css?t=1` }, response, () => assert.fail("not served"));
  assert.equal(headers["Content-Type"], "text/css; charset=utf-8");
  assert.equal(body.toString(), FILES["index.css"]);
});

// The gateway serves these views only to an app that it serves itself.
test("takes the pages of plugins along, for an app on another origin", async (t) => {
  const folder = temporary(t);
  writePlugin(folder, "memory-fixture");
  writePlugin(folder, "page-fixture", {
    controlUi: { activation: undefined, settingsViews: undefined },
  });
  const { modules, write } = await readPluginSettings(folder);
  const site = temporary(t);
  write(site);
  const [revision] = fs.readdirSync(path.join(site, "assets/plugins/page-fixture"));
  const output = `https://gateway.test/ui/assets/plugins/page-fixture/${revision}`;
  assert.deepEqual(await distributions(modules, "assets/app.js", VIEWS), [
    {
      pluginId: "page-fixture",
      revision,
      bundledDistribution: { packageName: "@fixture/page-fixture", packageVersion: "1.2.3" },
      imports: [],
      entry: `${output}/index.js`,
      styles: [`${output}/index.css`],
    },
  ]);
  assert.deepEqual(
    (await distributions(modules)).map(({ pluginId }) => pluginId),
    ["memory-fixture"],
  );
});

test("refuses what does not come from a finished build", async (t) => {
  const folder = temporary(t);
  await assert.rejects(readPluginSettings(path.join(folder, "missing")), /there is no folder/u);
  await assert.rejects(readPluginSettings(folder), /has native views/u);
  const directory = writePlugin(folder, "memory-fixture");
  fs.writeFileSync(path.join(directory, "index.js"), "export const changed = true;");
  await assert.rejects(readPluginSettings(folder), /Incomplete or invalid .* generation/u);
  fs.rmSync(path.join(directory, "index.js"));
  fs.symlinkSync(path.join(directory, "chunk-1.js"), path.join(directory, "index.js"));
  await assert.rejects(readPluginSettings(folder), /declared browser assets are missing/u);
  writePlugin(folder, "memory-fixture", {
    controlUi: { settingsViews: [{ section: "channels", panel: "detail", channelId: "other" }] },
  });
  await assert.rejects(readPluginSettings(folder), /must name Memory or an owned channel/u);
});
