// What stands beside a chat on the real gateway: a terminal, the files of the session, and a
// dashboard that the agent makes.
//   node docker/testing/docks.mjs --out <folder> [options of browser.mjs]
import assert from "node:assert/strict";
import { inContainer } from "./gateway.mjs";
import { options, run, until } from "./browser.mjs";

const addresses = new Map();
const paneOf = (page) => page.locator(".chat-pane-cache__pane--visible");
const bubble = (page, text) => paneOf(page).locator(".chat-bubble", { hasText: text }).last();

/** Writes to the shell and looks in the container for what it did. */
async function useTerminal(page, file) {
  // On a wide page the list of terminals comes first.
  const input = page.getByRole("textbox", { name: "Terminal input" }).first();
  const listed = page.locator("main").getByText("current").last();
  await input.or(listed).first().waitFor({ state: "attached" });
  if (await listed.isVisible()) await listed.click();
  await input.waitFor({ state: "attached" });
  await input.focus();
  await page.keyboard.type(`printf %s works > ${file}`);
  await page.keyboard.press("Enter");
  const read = () => inContainer("sh", "-c", `cat ${file} 2>/dev/null; true`);
  await until("the output of the command", read, (text) => text === "works");
  inContainer("rm", "-f", file);
}

const checks = {
  async "a terminal as a page"({ page, open, shot, width, mode }) {
    await open("/terminal");
    if (options.static) {
      // Like the original, the app has terminals only on the origin of the gateway.
      await page.getByText("The terminal is unavailable").waitFor();
      return;
    }
    await useTerminal(page, `/tmp/page-${width}-${mode}`);
    await shot("terminal-page");
  },

  async "a dashboard that the agent makes"({ page, open, shot, width, mode, phone }) {
    await open("/new");
    const field = page.locator("main textarea").first();
    await field.fill("make a dashboard");
    await field.press("Enter");
    await bubble(page, "The command returned: Dashboard revision").waitFor({ timeout: 25_000 });
    const address = new URL(page.url()).pathname;
    addresses.set(`${width} ${mode}`, address);
    await shot("dashboard-made");
    await open("/dashboards");
    const entry = page.locator("main").getByText("make a dashboard").first();
    await entry.waitFor();
    await shot("dashboards");
    await entry.click();
    await page.getByText("Checks passed").first().waitFor();
    await shot("dashboard");
    await page.reload();
    await page
      .getByText("Checks passed")
      .first()
      .waitFor({ timeout: phone ? 20_000 : 15_000 });
  },

  async "a terminal beside the chat"({ page, open, shot, width, mode }) {
    if (options.static) return;
    await open(addresses.get(`${width} ${mode}`));
    await paneOf(page).locator("textarea").first().waitFor();
    await page.keyboard.press("Control+Backquote");
    await useTerminal(page, `/tmp/dock-${width}-${mode}`);
    await shot("terminal-dock");
  },

  async "the files of the session"({ page, open, shot, width, mode, requests }) {
    await open(addresses.get(`${width} ${mode}`));
    await paneOf(page).locator("textarea").first().waitFor();
    await page.keyboard.press("ControlOrMeta+Shift+b");
    await page.getByRole("button", { name: "IDENTITY.md" }).first().click();
    await shot("file");
    const refused = requests.filter(({ answer }) => answer?.error).map(({ method }) => method);
    assert.deepEqual(
      refused.filter((method) => /file/iu.test(method)),
      [],
    );
  },
};

await run(checks, { shared: true, allowed: [/ResizeObserver loop completed/u] });
