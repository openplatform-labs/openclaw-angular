// What the page of a plugin shows, except for native views and the Logbook, in Chromium. From
// ui-angular:
//   node mock/screens.mjs plugin <output folder> --path /usage \
//     --script src/app/pages/plugin/testing/browser/frame.mjs
// It has the checks of plugin-page.session-navigation.browser.test.tsx of ui/src that need a real
// frame. PLUGIN_CHECK=<part of a name> runs only these checks.
import assert from "node:assert/strict";
import {
  installPlugins,
  isFocused,
  tabTo,
  until,
} from "../../../../shared/plugin-host/testing/browser/support.mjs";

const PATH = "/plugins/example/panel";
const SESSION = "agent:main:main";
const TAB = {
  pluginId: "example",
  id: "panel",
  label: "Example reports",
  icon: "puzzle",
  group: "control",
  path: PATH,
  requiresGatewayAuth: true,
};
const PLAIN = { pluginId: "plain", id: "panel", label: "Plain page", path: "/plugins/plain/" };
const GRANTS = [{ pluginId: "example", path: "/plugins/example", match: "prefix" }];
const ADDRESS = "/plugin?plugin=example&id=panel";

const PAGE = `<!doctype html>
<style>body { margin: 16px; font: 16px system-ui; color: var(--text); background: var(--surface); }</style>
<h1>Synthetic reports</h1>
<button>Open the session</button>
<output></output>
<script>
  document.querySelector("button").onclick = () =>
    parent.postMessage({ type: "openclaw-plugin-session-open", sessionKey: "${SESSION}" }, "*");
  addEventListener("message", ({ data }) => {
    if (data?.type !== "openclaw:widget-theme") return;
    document.querySelector("output").textContent = data.mode;
    for (const [name, value] of Object.entries(data.tokens)) {
      document.documentElement.style.setProperty("--" + name, value);
    }
  });
</script>`;

/** The answers of the gateway to the page itself and to the check before it. */
async function servePlugin(page) {
  const served = { pages: 0, probes: 0, cookie: true };
  await page.route("**/plugins/{example,plain}/**", (route) => {
    const { searchParams } = new URL(route.request().url());
    const nonce = searchParams.get("__openclaw_plugin_frame_auth_probe");
    if (nonce === null) {
      served.pages += 1;
      return route.fulfill({ contentType: "text/html", body: PAGE });
    }
    served.probes += 1;
    if (!served.cookie) return route.fulfill({ status: 401, body: "" });
    const message = JSON.stringify({ type: "openclaw-plugin-frame-auth-probe", nonce });
    const origin = JSON.stringify(searchParams.get("__openclaw_plugin_frame_auth_origin"));
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><script>parent.postMessage(${message}, ${origin})</script>`,
    });
  });
  return served;
}

const frameOf = (page) => page.locator("openclaw-plugin-page iframe");
const contentOf = (page) => page.frameLocator("openclaw-plugin-page iframe");
const heading = (page, name) => page.getByRole("heading", { name, exact: true });

async function noOverflow(page) {
  const [scroll, client] = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return [scrollWidth, clientWidth];
  });
  assert.ok(scroll <= client, "The page scrolls sideways.");
}

const checks = {
  async "the web page"({ page, open, shot, served, mode }) {
    await open(ADDRESS);
    await contentOf(page).getByRole("heading", { name: "Synthetic reports" }).waitFor();
    assert.equal(served.probes, 1);
    assert.equal(served.pages, 1);
    const frame = frameOf(page);
    assert.equal(await frame.getAttribute("sandbox"), "allow-scripts");
    assert.equal(await frame.getAttribute("src"), PATH);
    assert.equal(await frame.getAttribute("title"), "Example reports");
    const theme = contentOf(page).locator("output");
    await until(
      "the theme",
      () => theme.textContent(),
      (text) => text === mode,
    );
    await shot("frame");
    const box = await frame.boundingBox();
    const { width, height } = page.viewportSize();
    // Beside the rail of a wide window, and below the bar of a narrow one.
    assert.ok(box.x <= 53 && box.x + box.width >= width - 1, `The frame: ${JSON.stringify(box)}`);
    assert.ok(box.y <= 80 && box.y + box.height >= height - 1, `The frame: ${JSON.stringify(box)}`);
    const other = mode === "light" ? "dark" : "light";
    await page.emulateMedia({ colorScheme: other });
    await until(
      "the other theme",
      () => theme.textContent(),
      (text) => text === other,
    );
    await page.emulateMedia({ colorScheme: mode });
    await until(
      "the first theme",
      () => theme.textContent(),
      (text) => text === mode,
    );
    assert.equal(served.pages, 1, "The theme does not load the page again.");
    await noOverflow(page);
  },

  async "a session that the web page opens"({ page, open }) {
    await open(ADDRESS);
    const button = contentOf(page).getByRole("button", { name: "Open the session" });
    await button.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname.startsWith("/chat"));
    assert.equal(await frameOf(page).count(), 0);
  },

  async "a new connection"({ page, open, gateway, served, expectProblems }) {
    await open(ADDRESS);
    await contentOf(page).getByRole("heading", { name: "Synthetic reports" }).waitFor();
    await page.evaluate(() => {
      window.firstFrame = document.querySelector("openclaw-plugin-page iframe");
    });
    const { pages } = served;
    expectProblems(/./u);
    gateway.drop();
    await frameOf(page).waitFor({ state: "detached" });
    gateway.restore();
    await contentOf(page).getByRole("heading", { name: "Synthetic reports" }).waitFor();
    assert.equal(await page.evaluate(() => window.firstFrame.isConnected), false);
    assert.equal(served.pages, pages + 1);
  },

  async "an address without sign-in"({ page, open, served }) {
    const { probes } = served;
    await open("/plugin?plugin=plain&id=panel");
    await contentOf(page).getByRole("heading", { name: "Synthetic reports" }).waitFor();
    assert.equal(served.probes, probes);
  },

  async "a page that the gateway refuses"({ page, open, shot, served, expectProblems }) {
    expectProblems(/401|Unauthorized/u);
    served.cookie = false;
    await open(ADDRESS);
    await page.getByRole("status", { name: "Loading…" }).waitFor();
    await shot("pending");
    await page.getByText("Plugin panel unavailable").waitFor({ timeout: 15_000 });
    await heading(page, "Example reports").waitFor();
    assert.equal(await frameOf(page).count(), 0);
    await shot("refused");
    await noOverflow(page);
    const plugins = page.locator("openclaw-plugin-page a", { hasText: "Plugins" });
    await tabTo(page, plugins);
    assert.ok(await isFocused(plugins));
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname.includes("plugins"));
  },

  async "a page without a grant"({ page, open, gateway, served }) {
    const { probes } = served;
    gateway.configure({ pluginFrameGrants: [] });
    await open(ADDRESS);
    await page.getByText("Plugin panel unavailable").waitFor();
    assert.equal(served.probes, probes);
  },

  async "a page that is not secure"({ page, open, shot }) {
    await page.evaluate(() => sessionStorage.setItem("insecure", "true"));
    await open(ADDRESS);
    await page.getByText("This plugin needs a secure page").waitFor();
    assert.equal(await frameOf(page).count(), 0);
    await shot("insecure");
    await noOverflow(page);
    await page.evaluate(() => sessionStorage.removeItem("insecure"));
  },

  async "an unknown tab"({ page, open, shot }) {
    await open("/plugin?plugin=gone&id=panel");
    await page.getByText("Plugin panel unavailable").waitFor();
    await shot("unknown");
  },
};

export default async function run(tools) {
  const { page, gateway } = tools;
  await page.addInitScript(() => {
    if (window.origin !== "null" && sessionStorage.getItem("insecure")) {
      Object.defineProperty(window, "isSecureContext", { value: false });
    }
  });
  const served = await servePlugin(page);
  const plugins = await installPlugins(tools, [], { tabs: [TAB, PLAIN] });
  const wanted = process.env.PLUGIN_CHECK ?? "";
  const failures = [];
  for (const [name, check] of Object.entries(checks)) {
    if (!name.includes(wanted)) continue;
    gateway.reset();
    plugins.answer();
    gateway.configure({ pluginFrameGrants: GRANTS });
    Object.assign(served, { pages: 0, probes: 0, cookie: true });
    try {
      await check({ ...tools, served });
      console.log(`ok   ${tools.width} ${tools.mode}: ${name}`);
    } catch (error) {
      console.log(`FAIL ${tools.width} ${tools.mode}: ${name}\n     ${error.message}`);
      await tools.shot(`failed-${name.replaceAll(" ", "-")}`);
      failures.push(name);
    }
  }
  assert.deepEqual(failures, []);
}
