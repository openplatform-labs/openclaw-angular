import fs from "node:fs";
import path from "node:path";
import { projectRoot, repoRoot } from "../scripts/import-graph.mjs";
import { runRepoScript } from "../scripts/prepare/bundle-script.mjs";

/**
 * Settings views of plugins (memory-core, nostr, whatsapp) are part of the interface, not of the
 * gateway: it serves none of them. This names a folder with built plugins to take them from, one
 * folder for each: `dist/extensions` of a built repository or of an installed gateway, or packages
 * from the registry that somebody unpacked. Nothing is ever fetched. Without it the places of those
 * views say that they are not part of this build.
 *
 * The other native views (workboard, clawrouter) come along. The gateway serves these too, but only
 * to an app that it serves itself. From another origin the app shows the ones of its own build, if
 * they are of the version that the gateway has.
 */
export const PLUGIN_SETTINGS_FOLDER = "OPENCLAW_UI_PLUGIN_SETTINGS_DIR";

const DISTRIBUTION = path.join(repoRoot, "ui/src/plugins/control-ui-distribution.ts");
const SETTINGS_DISTRIBUTION = path.join(
  repoRoot,
  "ui/src/plugins/control-ui-settings-distribution.ts",
);
const NONE = {
  modules: new Map(),
  serve: (_request, _response, next) => next(),
  write: () => {},
};

const REPLACE = {
  // The packages behind them are not installed. Both read below one folder and follow no link.
  "../infra/fs-safe.js": `
    import fs from "node:fs/promises";
    import path from "node:path";
    export async function root(folder, { maxBytes: limit }) {
      const rootReal = await fs.realpath(folder);
      return {
        rootReal,
        async readBytes(name, { maxBytes = limit } = {}) {
          const file = path.join(rootReal, name);
          if ((await fs.realpath(file)) !== file) throw new Error(name + " is behind a link");
          const { size } = await fs.stat(file);
          if (size > maxBytes) throw new Error(name + " exceeds " + maxBytes + " bytes");
          return fs.readFile(file);
        },
      };
    }`,
  "../infra/root-walk.js": `
    import fs from "node:fs/promises";
    import path from "node:path";
    export async function* walkRootDirectory(root, start, { maxDepth, maxEntries }) {
      let entries = 0;
      const walk = async function* (relativePath, depth) {
        if (depth > maxDepth) throw new Error(relativePath + " is too deep");
        const found = await fs.readdir(path.join(root, relativePath), { withFileTypes: true });
        for (const entry of found) {
          if (entry.isSymbolicLink()) continue;
          entries += 1;
          if (entries > maxEntries) throw new Error("Too many files in " + start);
          const name = path.posix.join(relativePath, entry.name);
          if (entry.isDirectory()) yield* walk(name, depth + 1);
          else if (entry.isFile()) yield { kind: "file", relativePath: name };
        }
      };
      yield* walk(start, 1);
    }`,
};
/** What the original build uses beside the reader of the files, see ui/config. */
const EXPORTS = `
export { normalizeManifestControlUi } from "./manifest-control-ui.js";
export { validatePluginUiCapabilities } from "../../packages/gateway-protocol/src/plugin-ui-capabilities.js";
`;

let loaded;

async function load() {
  const parent = path.join(projectRoot, "tmp");
  fs.mkdirSync(parent, { recursive: true });
  const output = fs.mkdtempSync(path.join(parent, "plugin-settings-"));
  try {
    return await runRepoScript({
      entry: path.join(repoRoot, "src/plugins/control-ui-assets.ts"),
      name: "plugin-control-ui",
      output,
      replace: REPLACE,
      keepSourceUrls: true,
      editEntry: (text) => text + EXPORTS,
    });
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

/** One plugin with native views, checked as the original build checks it. */
async function readPlugin(repo, folder, id) {
  const root = path.join(folder, id);
  const manifestFile = path.join(root, "openclaw.plugin.json");
  if (!fs.existsSync(manifestFile)) return undefined;
  const manifest = readJson(manifestFile);
  if (!manifest?.controlUi) return undefined;
  const pluginId = typeof manifest.id === "string" ? manifest.id.trim() : "";
  if (!pluginId) throw new Error(`Invalid packaged plugin manifest for ${id}: missing plugin id`);
  const declared = repo.normalizeManifestControlUi(manifest.controlUi, manifest.channels, pluginId);
  if (!declared.ok) {
    throw new Error(`Invalid packaged plugin manifest for ${id}: ${declared.error}`);
  }
  const controlUi = declared.value;
  const { name: packageName, version: packageVersion } = readJson(path.join(root, "package.json"));
  if (!packageName || !packageVersion) {
    throw new Error(`Packaged native UI ${id} requires package identity`);
  }
  const built = await repo.readPluginControlUiAssets(root, controlUi, { rejectHardlinks: false });
  const generation = repo.pluginControlUiGenerationHash(
    [...built.assets].map(([name, { body }]) => ({ name, contents: body })),
  );
  if (built.directory !== `dist/control-ui/${generation}`) {
    throw new Error(`Incomplete or invalid packaged native UI generation for ${id}`);
  }
  const capabilities = repo.validatePluginUiCapabilities(manifest.uiCapabilities);
  const revision = repo.pluginControlUiRevision(
    controlUi,
    capabilities.ok ? capabilities.capabilities : undefined,
    built.assets,
    built.panelIcon?.dataUrl,
    built.navigationIcon?.dataUrl,
  );
  const address = `assets/plugins/${encodeURIComponent(pluginId)}/${revision}`;
  const bundledDistribution = { packageName, packageVersion };
  return { pluginId, controlUi, built, address, revision, bundledDistribution };
}

function moduleOf(name, plugins, describe) {
  const entries = plugins.map((plugin) => {
    const { pluginId, built, address } = plugin;
    const at = (file) => `at(${JSON.stringify(`${address}/${file}`)})`;
    return `  {
    ...${JSON.stringify({ pluginId, ...describe(plugin) })},
    entry: ${at(built.entryName)},
    styles: [${built.styles.map(at).join(", ")}],
  },\n`;
  });
  // A build for the gateway has its scripts in assets/, every other one beside it.
  return `const here = new URL(".", import.meta.url);
const start = here.pathname.endsWith("/assets/") ? new URL("..", here) : here;
const at = (file) => new URL(file, start).href;
export const ${name} = [\n${entries.join("")}];\n`;
}

/**
 * What a build needs for the views of plugins: `modules` for repoSourcesPlugin(), `write` for its
 * finished output (Angular copies no asset from outside this package) and `serve` for the
 * development server.
 */
export async function readPluginSettings(folder = process.env[PLUGIN_SETTINGS_FOLDER]) {
  if (!folder) return NONE;
  const directory = path.resolve(folder);
  if (!fs.existsSync(directory)) {
    throw new Error(`${PLUGIN_SETTINGS_FOLDER}: there is no folder ${directory}.`);
  }
  loaded ??= load();
  const repo = await loaded;
  const plugins = [];
  for (const { name } of fs
    .readdirSync(directory, { withFileTypes: true })
    .toSorted((a, b) => a.name.localeCompare(b.name))) {
    const plugin = await readPlugin(repo, directory, name);
    if (plugin) plugins.push(plugin);
  }
  if (plugins.length === 0) {
    throw new Error(`${PLUGIN_SETTINGS_FOLDER}: no plugin in ${directory} has native views.`);
  }
  const files = new Map(
    plugins.flatMap(({ address, built }) =>
      [...built.assets].map(([name, asset]) => [`/${address}/${name}`, asset]),
    ),
  );
  return {
    modules: new Map([
      [
        DISTRIBUTION,
        moduleOf(
          "controlUiPluginDistributions",
          plugins.filter(({ controlUi }) => controlUi.activation !== "settings-only"),
          ({ revision, bundledDistribution }) => ({ revision, bundledDistribution, imports: [] }),
        ),
      ],
      [
        SETTINGS_DISTRIBUTION,
        moduleOf(
          "controlUiSettingsDistributions",
          plugins.filter(({ controlUi }) => controlUi.settingsViews?.length),
          ({ controlUi: { settingsViews } }) => ({ settingsViews }),
        ),
      ],
    ]),
    serve(request, response, next) {
      const asset = files.get(request.url?.split("?", 1)[0]);
      if (!asset) {
        next();
        return;
      }
      response.setHeader("Content-Type", asset.contentType);
      response.setHeader("Cache-Control", "no-cache");
      response.end(asset.body);
    },
    write(output) {
      for (const [address, { body }] of files) {
        const file = path.join(output, address);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, body);
      }
    },
  };
}
