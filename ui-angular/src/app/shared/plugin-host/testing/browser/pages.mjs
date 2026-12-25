// The pages of plugins in the app. From ui-angular:
//   OPENCLAW_UI_PLUGIN_BUNDLES=<folder> node mock/screens.mjs plugin <output> --path /usage \
//     --component src/app/shared/plugin-host/testing/browser/native-page.ts \
//     --script src/app/shared/plugin-host/testing/browser/pages.mjs
// PLUGIN_CHECK=<part of a name> runs only these checks.
import assert from "node:assert/strict";
import {
  answerFixture,
  fixtures,
  holdAnswers,
  installPlugins,
  isFocused,
  tabTo,
  until,
} from "./support.mjs";

const now = Date.now();
const TABS = Object.entries(fixtures.remainingPluginPages).map(([pluginId, tab]) => ({
  pluginId,
  ...tab,
}));
const PLUGINS = ["clawrouter", "x", "knowledge", "mcp-relay"];
const address = (pluginId) => {
  const { id } = fixtures.remainingPluginPages[pluginId];
  return `/plugin?plugin=${pluginId}&id=${id}`;
};
const colors = (locator) =>
  locator.evaluate((element) => {
    const { color, backgroundColor, fontFamily } = getComputedStyle(element);
    return { color, backgroundColor, fontFamily };
  });

const checks = {
  async clawrouter({ page, gateway, open, shot, width, mode, expectProblems }) {
    answerFixture(gateway, fixtures.createClawRouterFixture(now));
    await open(address("clawrouter"));
    const region = page.getByRole("region", { name: "ClawRouter", exact: true });
    await region.getByRole("heading", { name: "Pool summary" }).waitFor();
    await shot("clawrouter");

    const method = "clawrouter.pool.get";
    const refresh = region.getByRole("button", { name: /^Refresh(?:ing)?$/u });
    await tabTo(page, refresh);
    const top = (await region.getByRole("heading", { name: "Pool summary" }).boundingBox()).y;
    const held = holdAnswers(gateway, method);
    await page.keyboard.press("Enter");
    await until(
      "a request",
      async () => held.count(),
      (count) => count === 1,
    );
    assert.equal(await refresh.isDisabled(), true);
    assert.ok(await isFocused(refresh), "Refresh keeps the focus while it works.");
    await page.keyboard.press("Enter");
    assert.equal(held.count(), 1);
    assert.equal(
      (await region.getByRole("heading", { name: "Pool summary" }).boundingBox()).y,
      top,
    );
    expectProblems(/./u);
    held.release({ error: { code: "UNAVAILABLE", message: "Synthetic pool read refusal" } });
    await region.getByRole("alert").getByText("Couldn’t load the ClawRouter pool.").waitFor();
    assert.ok(await isFocused(refresh), "Refresh keeps the focus after a failure.");
    await shot("clawrouter-error");
    answerFixture(gateway, fixtures.createClawRouterFixture(now));
    await page.keyboard.press("Enter");
    await region.getByRole("alert").waitFor({ state: "detached" });

    // The theme changes under the plugin.
    const before = await colors(region);
    await page.emulateMedia({ colorScheme: mode === "light" ? "dark" : "light" });
    await until(
      "other colors",
      () => colors(region),
      ({ color }) => color !== before.color,
    );
    await page.emulateMedia({ colorScheme: mode });
    await until(
      "the first colors",
      () => colors(region),
      ({ color }) => color === before.color,
    );

    // Leaving the page ends the view.
    await page.evaluate(() => {
      window.pluginRoot = document.querySelector("openclaw-plugin-view").firstElementChild;
    });
    await page.evaluate(() => {
      history.pushState(null, "", "/usage");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await region.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => window.pluginRoot.isConnected), false);
    assert.ok(width);
  },

  async x({ page, gateway, open, shot }) {
    answerFixture(gateway, fixtures.createXFixture(12, now));
    await open(address("x"));
    const view = page.locator(".x-replies");
    await view.getByText("@p_user_0000", { exact: true }).waitFor();
    await shot("x");
    const refresh = view.getByRole("button", { name: "Refresh", exact: true });
    await tabTo(page, refresh, 80);
    const account = view.getByRole("combobox").first();
    if (await account.count()) {
      await account.focus();
    }
    await view
      .getByRole("button", { name: /Remove/u })
      .first()
      .click();
    await shot("x-remove");
  },

  async knowledge({ page, gateway, open, shot }) {
    answerFixture(gateway, fixtures.createKnowledgeFixture(30, now));
    await open(address("knowledge"));
    await page.getByRole("heading", { name: "Knowledge", exact: true }).waitFor();
    await page.getByText("Synthetic saved fact 0.").first().waitFor();
    await shot("knowledge");
    const browse = page.getByRole("button", { name: /^Browse/u });
    await tabTo(page, page.getByRole("button", { name: "Recent", exact: true }));
    await browse.click();
    const record = page.getByText("Fixture page 000").first();
    await record.waitFor();
    await shot("knowledge-browse");
    await record.click();
    await page.getByText("Initial notes marker.").first().waitFor();
    await shot("knowledge-record");
  },

  // Of these plugins only mcp-relay opens the dialog of the app.
  async "mcp-relay with a dialog"({ page, gateway, open, shot }) {
    answerFixture(gateway, fixtures.createMcpRelayFixture(3, now));
    await open(address("mcp-relay"));
    const pair = page.getByRole("button", { name: /Pair/u }).first();
    await pair.waitFor();
    await shot("mcp-relay");
    await tabTo(page, pair);
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await shot("mcp-relay-dialog");
    // Tab stays inside, and Escape gives the focus back.
    for (let step = 0; step < 8; step += 1) {
      await page.keyboard.press("Tab");
      const inside = await page.evaluate(() => {
        let element = document.activeElement;
        while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
        for (let node = element; node; node = node.parentNode ?? node.host) {
          if (node instanceof Element && node.matches("dialog, [role=dialog]")) return true;
        }
        return element === document.body;
      });
      assert.ok(inside, "The focus left the dialog.");
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await until("the focus on the button", () => isFocused(pair), Boolean);
    await pair.click();
    await dialog.getByRole("button").last().click();
    await dialog.getByText("SYNTHETIC-ONLY").waitFor();
    await shot("mcp-relay-code");
    // A plugin that goes away takes its dialog with it.
    await page.evaluate(() => {
      history.pushState(null, "", "/usage");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await dialog.waitFor({ state: "detached" });
  },

  async "a plugin without a grant"({ page, gateway, open, plugins }) {
    plugins.admitCode(false);
    plugins.requested.length = 0;
    gateway.requests.length = 0;
    await open(address("clawrouter"));
    const [report] = await until(
      "a report",
      async () => gateway.requests.filter(({ method }) => method === "plugins.controlUi.report"),
      (found) => found.length > 0,
    );
    const { reports } = report.params;
    assert.deepEqual(
      reports.map(({ pluginId, status, error }) => [pluginId, status, error]),
      PLUGINS.map((id) => [id, "failed", `Native plugin asset grant unavailable: ${id}`]),
    );
    assert.deepEqual(plugins.requested, []);
    assert.equal(await page.locator("openclaw-plugin-view").count(), 0);
    plugins.admitCode(true);
  },

  async "a plugin that is switched off"({ page, gateway, open, plugins }) {
    answerFixture(gateway, fixtures.createClawRouterFixture(now));
    await open(address("clawrouter"));
    const region = page.getByRole("region", { name: "ClawRouter", exact: true });
    await region.waitFor();
    const styles = () => page.locator('link[href*="/plugins/control-ui/clawrouter/"]').count();
    assert.equal(await styles(), 1);
    plugins.grant(["x"]);
    await region.waitFor({ state: "detached" });
    await until("no style sheet", styles, (count) => count === 0);
    plugins.grant(["x", "clawrouter"]);
    await region.waitFor();
  },
};

const wanted = process.env.PLUGIN_CHECK ?? "";

export default async function run(tools) {
  const plugins = await installPlugins(tools, PLUGINS, {
    tabs: TABS,
    methods: [
      "clawrouter.pool.get",
      "x.allowlist.list",
      "x.allowlist.add",
      "x.allowlist.remove",
      "x.guests.set",
      "plugins.sessionAction",
      "mcp-relay.grants",
      "mcp-relay.pair",
      "mcp-relay.revoke",
    ],
  });
  for (const [name, check] of Object.entries(checks)) {
    if (!name.includes(wanted)) continue;
    try {
      await check({ ...tools, plugins });
    } catch (error) {
      error.message = `${name}: ${error.message}`;
      throw error;
    }
  }
}
