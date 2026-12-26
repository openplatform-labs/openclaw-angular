// The container of ../compose.yml for the browser scripts of this folder. From ui-angular:
//   node docker/testing/gateway.mjs setup            fake model as the provider, approvals on "ask", plugins with pages
//   node docker/testing/gateway.mjs ui <build>       the gateway serves this build (.../browser)
//   node docker/testing/gateway.mjs ui original      ... and its own UI again
//   node docker/testing/gateway.mjs package <build>   puts this build in the place of the UI in the
//       package, where it gets compressed files and lasting caches; "package original" ends it
//   node docker/testing/gateway.mjs base /ui         serves the UI below a path; "base /" ends it
//   node docker/testing/gateway.mjs restart          restarts the container and the fake model
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const CONTAINER = "openclaw-angular-gateway";
export const PORT = process.env.OPENCLAW_ANGULAR_GATEWAY_PORT ?? "18889";
export const ORIGIN = `http://127.0.0.1:${PORT}`;
const STATE = "/home/node/.openclaw";
const UI = `${STATE}/angular-ui`;
const MODEL = `${STATE}/fake-model.mjs`;

/** Only for the login field and request headers. Never print it or put it in an address. */
export const readToken = () =>
  fs.readFileSync(path.join(here, "../.secrets/gateway-token"), "utf8").trim();

const docker = (args, options) =>
  execFileSync("docker", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });

export const inContainer = (...command) => docker(["exec", CONTAINER, ...command]);

/** The command line talks to the running gateway, so it needs the token, which stays in there. */
const CLI = [
  ...["sh", "-c", 'OPENCLAW_GATEWAY_TOKEN="$(cat /run/secrets/gateway_token)" exec openclaw "$@"'],
  "sh",
];
export const openclaw = (...args) => inContainer(...CLI, ...args);

/**
 * Changes the configuration as the command line of the gateway does. `null` removes a key. Some
 * changes are saved but wait for a restart, such as the plugin mcp-relay, so restart afterwards.
 */
export function patchConfig(patch) {
  try {
    docker(["exec", "-i", CONTAINER, ...CLI, "config", "patch", "--stdin"], {
      input: JSON.stringify(patch),
      stdio: "pipe",
    });
  } catch (error) {
    if (!/persisted but was not applied/u.test(error.stderr)) throw error;
  }
}

const SETTINGS = {
  models: {
    mode: "merge",
    providers: {
      fake: {
        baseUrl: "http://127.0.0.1:18990/v1",
        api: "openai-completions",
        apiKey: "local-test",
        models: ["steady", "second"].map((id) => ({
          id,
          name: `Fake ${id}`,
          reasoning: false,
          input: ["text", "image"],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 128000,
          maxTokens: 8192,
        })),
      },
      // Its plugin starts with a provider. The fake model answers for the pool as well.
      clawrouter: { baseUrl: "http://127.0.0.1:18990", apiKey: "local-test", models: [] },
    },
  },
  agents: { defaults: { model: { primary: "fake/steady" } } },
  tools: { exec: { mode: "ask" } },
  // They have pages of their own, and are off in a new gateway.
  plugins: {
    entries: Object.fromEntries(
      ["knowledge", "logbook", "mcp-relay", "workboard", "x"].map((id) => [id, { enabled: true }]),
    ),
  },
};

const modelRuns = () =>
  spawnSync("docker", [
    ...["exec", CONTAINER, "node", "-e"],
    'fetch("http://127.0.0.1:18990/v1/models").then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))',
  ]).status === 0;

export function startModel() {
  if (modelRuns()) return;
  docker(["exec", "-d", CONTAINER, "node", MODEL]);
  for (let tries = 0; tries < 20; tries += 1) if (modelRuns()) return;
  throw new Error("The fake model did not start.");
}

export async function ready(limit = 120_000) {
  const end = Date.now() + limit;
  while (Date.now() < end) {
    const answer = await fetch(`${ORIGIN}/readyz`).catch(() => null);
    if (answer?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("The gateway did not become ready.");
}

export async function restart() {
  docker(["restart", CONTAINER]);
  startModel();
  await ready();
}

/** Copies a folder or file into the state of the gateway, readable for its user. */
function copyIn(source, target, user = "node") {
  const { status, stderr } = spawnSync(
    "sh",
    [
      "-c",
      'COPYFILE_DISABLE=1 tar --no-xattrs -C "$1" -cf - "$2" | docker exec -i -u "$5" "$3" tar -C "$4" -xf - --no-same-owner',
      "sh",
      path.dirname(source),
      path.basename(source),
      CONTAINER,
      path.posix.dirname(target),
      user,
    ],
    { encoding: "utf8" },
  );
  if (status !== 0) throw new Error(stderr);
  const [from, to] = [path.basename(source), path.posix.basename(target)];
  if (from === to) return;
  const folder = path.posix.dirname(target);
  const move = `rm -rf "${target}" && mv "${folder}/${from}" "${target}"`;
  docker(["exec", "-u", user, CONTAINER, "sh", "-c", move]);
}

export async function setup() {
  copyIn(path.join(here, "fake-model.mjs"), MODEL);
  patchConfig(SETTINGS);
  await restart();
}

export async function serveUi(build) {
  if (build === "original") {
    patchConfig({ gateway: { controlUi: { root: null } } });
  } else {
    const folder = path.resolve(build);
    if (!fs.existsSync(path.join(folder, "index.html")))
      throw new Error(`There is no index.html in ${folder}.`);
    copyIn(folder, UI);
    patchConfig({ gateway: { controlUi: { root: UI } } });
  }
  await restart();
}

/**
 * The gateway treats a UI in its package as its own, and refuses one with another build id. So build
 * it with OPENCLAW_CONTROL_UI_BUILD_ID. The original stays beside it.
 */
export async function packageUi(build) {
  const home = "/usr/local/lib/node_modules/openclaw/dist/control-ui";
  const kept = `${home}.original`;
  const asRoot = (script) => docker(["exec", "-u", "root", CONTAINER, "sh", "-c", script]);
  if (build === "original") {
    asRoot(`if [ -d ${kept} ]; then rm -rf ${home} && mv ${kept} ${home}; fi`);
  } else {
    const folder = path.resolve(build);
    if (!fs.existsSync(path.join(folder, "index.html")))
      throw new Error(`There is no index.html in ${folder}.`);
    asRoot(`[ -d ${kept} ] || mv ${home} ${kept}`);
    copyIn(folder, home, "root");
  }
  await serveUi("original");
}

export async function setBasePath(basePath) {
  patchConfig({ gateway: { controlUi: { basePath: basePath === "/" ? null : basePath } } });
  await restart();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, value] = process.argv.slice(2);
  const commands = {
    setup,
    restart,
    model: startModel,
    ui: () => serveUi(value),
    package: () => packageUi(value),
    base: () => setBasePath(value),
  };
  if (!commands[command]) {
    console.error(`Commands: ${Object.keys(commands).join(", ")}`);
    process.exit(2);
  }
  await commands[command]();
  console.log(`${command}: done`);
}
