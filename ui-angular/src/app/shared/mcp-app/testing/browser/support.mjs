// The server of the sandbox and the apps for mcp-app.mjs.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/ext-apps/app-bridge";
import { bundleSource } from "../../../../../../mock/source-bundle.ts";
import { chatOpener, SESSION, START } from "../../../../pages/chat/testing/browser/support.mjs";

const require = createRequire(import.meta.url);
const APP_MODULE = "/app-with-deps.js";

/** The fixture of the source is made for vitest and Playwright. Only the app in it is used here. */
const withoutTestTools = {
  name: "without-test-tools",
  setup(build) {
    build.onResolve({ filter: /^(?:vitest|playwright)$/ }, ({ path: id }) => ({
      path: id,
      namespace: "empty",
    }));
    build.onLoad({ filter: /.*/, namespace: "empty" }, () => ({
      contents: "export const expect = undefined;",
    }));
  },
};

/** The sandbox host of the gateway on a port of its own, which also has the SDK for the apps. */
export async function startSandbox() {
  const [host, fixture] = await Promise.all([
    import(await bundleSource("src/agents/sandbox-host.ts", "sandbox-host.mjs")),
    import(
      await bundleSource("ui/src/test-helpers/mcp-app-conformance-fixture.ts", "mcp-app.mjs", [
        withoutTestTools,
      ])
    ),
  ]);
  const sdk = fs.readFileSync(
    path.join(
      path.dirname(require.resolve("@modelcontextprotocol/ext-apps/app-bridge")),
      "app-with-deps.js",
    ),
  );
  const server = http.createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url, "http://sandbox.invalid");
    if (pathname === APP_MODULE) {
      response.writeHead(200, {
        "content-type": "text/javascript",
        "access-control-allow-origin": "*",
        "cross-origin-resource-policy": "cross-origin",
      });
      response.end(sdk);
      return;
    }
    if (pathname !== host.SANDBOX_HOST_PATH) {
      response.writeHead(404).end();
      return;
    }
    const csp = host.decodeSandboxHostCsp(searchParams.get("csp"));
    const { html, headers } = host.buildSandboxHostDocument(csp);
    response.writeHead(200, { ...headers, "cache-control": "no-store" }).end(html);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  server.unref();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const csp = { resourceDomains: [origin] };
  /** What `mcp.app.view` answers for an app. */
  const view = (html, more) => ({
    appIdentity: { label: "Seat map" },
    sandboxUrl: host.buildSandboxHostPath(csp),
    sandboxPort: port,
    csp,
    html,
    toolInput: { flight: "OC 204" },
    toolResult: {
      content: [{ type: "text", text: "initial-result" }],
      structuredContent: { value: "initial-result" },
    },
    messageSupported: true,
    updateModelContextSupported: true,
    ...more,
  });
  return { origin, view, friendlyApp: friendlyApp(fixture.appHtml(origin + APP_MODULE)) };
}

const replace = (html, from, to) => {
  assert.equal(html.split(from).length, 2, `the fixture has changed: ${from}`);
  return html.replace(from, () => to);
};

/** The app of ui/src/test-helpers, which also asks for the full screen and tells what it is told. */
function friendlyApp(html) {
  const style = `<style>
    body { margin: 0; padding: 12px; font: 14px system-ui; background: var(--color-background-primary);
      color: var(--color-text-primary); }
    button { margin: 4px 4px 4px 0; } output { display: block; overflow-wrap: anywhere; }
    output:empty, #host-variables, #capabilities, #arm-refresh, #call-expiring { display: none; }
  </style>`;
  const parts = [
    ['<div id="theme-surface">', `${style}<div id="theme-surface">`],
    [
      '<button id="request-teardown">',
      '<button id="fullscreen">Full screen</button><output id="mode"></output><button id="request-teardown">',
    ],
    [
      'version: "1.0.0" });',
      'version: "1.0.0" }, { availableDisplayModes: ["inline", "fullscreen"] });\nglobalThis.proofApp = app;',
    ],
    [
      'write("host-theme", context?.theme ?? "missing");',
      'write("host-theme", context?.theme ?? "missing");\nwrite("mode", JSON.stringify([context?.displayMode, context?.containerDimensions]));',
    ],
    [
      'document.getElementById("request-teardown").onclick =',
      'document.getElementById("fullscreen").onclick = () => app.requestDisplayMode({ mode: "fullscreen" });\ndocument.getElementById("request-teardown").onclick =',
    ],
  ];
  return parts.reduce((result, [from, to]) => replace(result, from, to), html);
}

/** An app without the SDK. It says hello as it should, and `hostile` sends what the checks want. */
export const HOSTILE_APP = `<!doctype html><meta charset="utf-8"><title>Hostile</title>
<style>body { margin: 0; padding: 12px; font: 14px system-ui; background: #fff; color: #111; }</style>
<button id="focus">Focus</button> <output id="state">waiting</output>
<script>
const waiting = new Map();
let last = 0;
globalThis.received = [];
addEventListener("message", ({ data }) => {
  received.push(data);
  waiting.get(data?.id)?.(data);
});
globalThis.send = (message, target = parent) => target.postMessage({ jsonrpc: "2.0", ...message }, "*");
globalThis.ask = (method, params) => new Promise((resolve) => {
  const id = "ask-" + ++last;
  waiting.set(id, resolve);
  send({ id, method, params });
});
void ask("ui/initialize", { protocolVersion: "PROTOCOL", appInfo: { name: "Hostile", version: "1" },
  appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] } }).then(() => {
  send({ method: "ui/notifications/initialized", params: {} });
  document.getElementById("state").textContent = "ready";
});
</script>`.replace("PROTOCOL", LATEST_PROTOCOL_VERSION);

export const appMessage = (viewId, more) => ({
  __openclaw: { id: "entry-2", seq: 2 },
  role: "assistant",
  timestamp: START + 2000,
  content: [
    { type: "text", text: "Here is the seat map." },
    {
      type: "canvas",
      preview: {
        kind: "canvas",
        surface: "assistant_message",
        render: "url",
        title: "Seat map",
        preferredHeight: 420,
        mcpApp: { viewId },
        ...more,
      },
      rawText: '{"value":"initial-result"}',
    },
  ],
});
const QUESTION = {
  __openclaw: { id: "entry-1", seq: 1 },
  role: "user",
  content: [{ type: "text", text: "Show me the free seats" }],
  timestamp: START + 1000,
};

/** The mock knows no apps, so the page is told that the gateway does. Call it before a load. */
export async function advertise(context, methods) {
  await context.routeWebSocket(/.*/u, (client) => {
    const server = client.connectToServer();
    client.onMessage((data) => server.send(data));
    server.onMessage((data) => {
      const frame = JSON.parse(data);
      const features = frame.payload?.features;
      if (features?.methods) features.methods = [...new Set([...features.methods, ...methods])];
      client.send(JSON.stringify(frame));
    });
  });
}

/** Opens a conversation with an app in its last message. `answers` replaces those of the gateway. */
export async function openApp(tools, payload, answers = {}) {
  const { page, gateway } = tools;
  const openChat = chatOpener({
    ...tools,
    open: async (address) => {
      gateway.answer("mcp.app.view", () => ({ result: payload }));
      gateway.answer("mcp.app.discover", () => ({ result: { servers: [] } }));
      for (const [method, answer] of Object.entries(answers)) gateway.answer(method, answer);
      await tools.open(address);
    },
  });
  const chat = await openChat([QUESTION, appMessage("view-seats")]);
  const app = appIn(page, page.locator("mcp-app-view"));
  return { ...chat, ...app };
}

/** The view, its two frames, and the frame of the app for code that runs in it. */
export function appIn(page, view) {
  const outer = view.locator("iframe");
  const app = outer.contentFrame().frameLocator("iframe");
  return {
    view,
    outer,
    app,
    async inner() {
      const proxy = await (await outer.elementHandle()).contentFrame();
      const frame = proxy?.childFrames()[0];
      assert.ok(frame, "the frame of the app");
      return frame;
    },
    ready: () => app.locator("#initialized", { hasText: "ready" }).waitFor({ timeout: 20_000 }),
  };
}

export const toolResult = (value) => ({
  result: { content: [{ type: "text", text: value }], structuredContent: { value } },
});
export { SESSION };
