// The parts of the app that a plugin may add to or replace, with a small plugin of its own. From
// ui-angular:
//   node mock/screens.mjs all <output> --path /chat/main/project-grouping \
//     --script src/app/shared/plugin-host/testing/browser/surfaces.mjs
import assert from "node:assert/strict";
import {
  ADDRESS,
  LATE_RESIZE,
  message,
  runChecks,
} from "../../../../pages/chat/testing/browser/support.mjs";
import { installPlugins, until } from "./support.mjs";

/** Runs in the page as the bundle of a plugin, as ui/src/e2e/native-plugin-ui.test-support.ts. */
function activate(host) {
  const element = (tag, text, more) =>
    Object.assign(document.createElement(tag), { textContent: text, ...more });
  const proof = (globalThis.pluginProof ??= { runs: [], disposed: [] });
  const { ui } = host;
  ui.registerPage({
    id: "proof",
    label: "Fixture page",
    mount(container) {
      container.append(element("h1", "Fixture page"));
      return { dispose: () => proof.disposed.push("page") };
    },
  });
  ui.registerNavigation({ id: "proof", label: "Fixture page", page: { id: "proof" } });
  ui.registerAccessory({
    id: "note",
    placement: "session-header",
    mount: (container) => container.append(element("output", "Fixture accessory")),
  });
  const actions = [
    { id: "header", placement: "header" },
    { id: "composer", placement: "composer" },
    { id: "toolbar", placement: "composer", icon: "plug" },
    { id: "message", placement: "message" },
  ];
  for (const action of actions) {
    ui.registerAction({
      ...action,
      label: `Fixture ${action.id} action`,
      run: ({ messageId, composer }) => {
        proof.runs.push({ id: action.id, messageId: messageId ?? null });
        composer?.setDraft(`Written by ${action.id}`);
      },
    });
  }
  ui.registerReplacement({
    id: "composer",
    label: "Fixture composer",
    surface: "composer",
    mount(container, context) {
      let { props } = context;
      const field = element("textarea", "", { ariaLabel: "Fixture draft", value: props.draft });
      field.oninput = () => props.setDraft(field.value);
      const send = element("button", "Fixture send", { className: "btn primary" });
      send.onclick = () => props.send();
      container.append(field, send);
      return {
        update(next) {
          ({ props } = next);
          field.value = props.draft;
        },
        focus: () => field.focus(),
        dispose: () => proof.disposed.push("composer"),
      };
    },
  });
  ui.registerReplacement({
    id: "transcript",
    label: "Failing transcript",
    surface: "transcript",
    mount() {
      throw new Error("Fixture transcript failed");
    },
  });
  ui.registerReplacement({
    id: "workspace",
    label: "Fixture workspace",
    surface: "workspace",
    mount(container) {
      const back = element("button", "Show the built-in workspace", { className: "btn" });
      back.onclick = () => ui.selectReplacement("workspace", null);
      container.append(element("h1", "Fixture workspace"), back);
    },
  });
  ui.registerReplacement({
    id: "whole",
    label: "Workspace around the built-in one",
    surface: "workspace",
    mount: (container, context) => ({ dispose: context.mountDefault(container) }),
  });
}
const PLUGIN = {
  pluginId: "ui-fixture",
  name: "UI fixture",
  script: `export default { id: "ui-fixture", activate: ${activate} };`,
};
const BUILT_IN = "Built-in view";
const MANAGER = "/settings/plugins?tab=advanced";

const goTo = (page, address) =>
  page.evaluate((url) => {
    history.pushState(null, "", url);
    dispatchEvent(new PopStateEvent("popstate"));
  }, address);

/** Chooses who draws a part of the app, where the person does it. */
async function choose(page, part, name) {
  await goTo(page, MANAGER);
  const manager = page.locator("openclaw-plugin-manager");
  const select = manager.getByRole("combobox", { name: part, exact: true });
  await select.waitFor();
  await select.selectOption({ label: name === BUILT_IN ? name : `${name} (${PLUGIN.pluginId})` });
}

const checks = {
  async "adds to the chat"(tools) {
    const { page, openChat, shot, phone } = tools;
    const { pane, field } = await openChat([
      message(1, "user", "Please help"),
      message(2, "assistant", "Here is the answer."),
    ]);
    await pane.getByText("Fixture accessory").waitFor();
    const run = async (id, start) => {
      await start();
      await until(
        `the ${id} action`,
        () => page.evaluate(() => globalThis.pluginProof.runs.at(-1)?.id),
        (value) => value === id,
      );
    };
    const named = (id) =>
      page
        .getByRole("button", { name: `Fixture ${id} action` })
        .filter({ visible: true })
        .first();
    const written = (id) =>
      until(
        "the draft of the plugin",
        () => field.inputValue(),
        (text) => text === `Written by ${id}`,
      );
    await shot("surfaces-chat");
    await run("header", () => named("header").click());
    await run("message", async () => {
      await pane.locator(".chat-bubble").last().hover();
      await named("message").click();
    });
    assert.ok(await page.evaluate(() => globalThis.pluginProof.runs.at(-1).messageId));
    await run("composer", () => named("composer").click());
    await written("composer");
    await run("toolbar", async () => {
      if (!phone) {
        await named("toolbar").click();
        return;
      }
      await pane
        .locator(".agent-chat__composer-shell")
        .getByRole("button", { name: /add|attach|more/iu })
        .first()
        .click();
      await page.getByText("UI fixture", { exact: true }).filter({ visible: true }).first().click();
      const item = page.getByText("Fixture toolbar action").filter({ visible: true }).first();
      await item.waitFor();
      await shot("surfaces-composer-menu");
      await item.click();
    });
    await written("toolbar");
    await field.fill("");
  },

  async "draws the composer"(tools) {
    const { page, openChat, shot } = tools;
    const { pane, sent } = await openChat();
    const field = pane.locator(".agent-chat__composer-combobox textarea");
    await field.fill("Kept by the app");
    await choose(page, "Composer", "Fixture composer");
    await shot("surfaces-manager");
    await goTo(page, ADDRESS);
    const own = pane.getByLabel("Fixture draft");
    await own.waitFor();
    assert.equal(await own.inputValue(), "Kept by the app");
    assert.equal(await field.count(), 0);
    await shot("surfaces-composer");
    await own.fill("Sent by the plugin");
    await pane.getByRole("button", { name: "Fixture send" }).click();
    const [request] = await until(
      "the request",
      async () => sent("chat.send"),
      (list) => list.length === 1,
    );
    assert.equal(request.params.message, "Sent by the plugin");
    await choose(page, "Composer", BUILT_IN);
    await goTo(page, ADDRESS);
    await field.waitFor();
    assert.equal(await own.count(), 0);
  },

  async "keeps the transcript when a plugin fails"(tools) {
    const { page, openChat, shot } = tools;
    const { pane } = await openChat();
    await choose(page, "Chat", "Failing transcript");
    await goTo(page, ADDRESS);
    const alert = pane.getByRole("alert").filter({ hasText: "Fixture transcript failed" });
    await alert.waitFor();
    await pane.locator(".chat-bubble").first().waitFor();
    await shot("surfaces-failed");
    await choose(page, "Chat", BUILT_IN);
    await goTo(page, ADDRESS);
    await until(
      "no error",
      () => alert.count(),
      (count) => count === 0,
    );
  },

  async "draws the workspace"(tools) {
    const { page, openChat, shot } = tools;
    const { field } = await openChat();
    await choose(page, "Workspace", "Workspace around the built-in one");
    await goTo(page, ADDRESS);
    await field.waitFor();
    await choose(page, "Workspace", "Fixture workspace");
    await goTo(page, ADDRESS);
    await page.getByRole("heading", { name: "Fixture workspace" }).waitFor();
    await shot("surfaces-workspace");
    await page.getByRole("button", { name: "Show the built-in workspace" }).click();
    await field.waitFor();
  },

  async "adds a page to the sidebar"(tools) {
    const { page, openChat, shot, width } = tools;
    await openChat();
    if (width < 1100) {
      await page
        .getByRole("button", { name: /menu|sidebar|navigation/iu })
        .first()
        .click();
    }
    const link = page.getByRole("link", { name: "Fixture page", exact: true });
    if (!(await link.filter({ visible: true }).count())) {
      await page
        .getByRole("button", { name: /^(?:Pages|More)$/u })
        .filter({ visible: true })
        .first()
        .click();
    }
    await link.filter({ visible: true }).first().waitFor();
    await shot("surfaces-sidebar");
  },
};

export default async function run(tools) {
  tools.expectProblems(LATE_RESIZE);
  tools.expectProblems(/workspace-icon|Fixture transcript failed/u);
  const plugins = await installPlugins(tools, [PLUGIN], {});
  const gateway = Object.create(tools.gateway, {
    reset: {
      value() {
        tools.gateway.reset();
        plugins.answer();
      },
    },
  });
  await runChecks(checks, { ...tools, gateway, plugins });
}
