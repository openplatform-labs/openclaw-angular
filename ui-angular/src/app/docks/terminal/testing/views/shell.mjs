// The terminal dock of the shell in the built app, in Chromium:
//   node mock/screens.mjs terminal <output folder> --path /terminal \
//     --component src/app/docks/terminal/testing/views/shell.page.ts \
//     --script src/app/docks/terminal/testing/views/shell.mjs
import assert from "node:assert/strict";
import { createShells, observeEmulators, stateOf, until } from "../browser/support.mjs";
import { OUTPUT } from "./output.mjs";

export default async function run(tools) {
  const { page, context, gateway, open, origin, shot, width } = tools;
  await observeEmulators(context, origin);
  await context.route(`${origin}/empty`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  gateway.configure({ terminalEnabled: true });
  // The page was open once already. A shell of that visit would be looked for again.
  await page.goto(`${origin}/empty`);
  await page.evaluate(() => sessionStorage.removeItem("openclaw.terminal.sessions.v1:page:null"));
  await page.evaluate(() => sessionStorage.removeItem("openclaw.terminal.sessions.v1"));
  const shells = createShells(gateway);
  shells.add("build", { title: "Release build", shell: "/bin/zsh", cwd: "/workspace/release" });
  await open("/terminal");
  const panel = page.locator("app-shell-terminal openclaw-terminal-panel");
  assert.equal(await panel.count(), 0, "nothing loads before the first use");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("openclaw:terminal-toggle")));
  const shell = await until("the shell of the dock", () => shells.get("shell-2"));
  const host = panel.locator(".tp-host");
  await host.locator("canvas").waitFor();
  shell.write(OUTPUT);
  await until(
    "output",
    () => stateOf(host),
    ({ text }) => text.includes("45 passed"),
  );
  await shot("dock");
  const button = (name) => panel.getByRole("button", { name, exact: true });
  const focused = () =>
    page.evaluate(() => {
      const { activeElement: element } = document;
      return element?.getAttribute("aria-label") ?? element?.textContent.trim();
    });

  await button("Terminal sessions").focus();
  await page.keyboard.press("Enter");
  const menu = panel.getByRole("dialog", { name: "Terminal sessions" });
  await menu.locator(".tp-session").nth(1).waitFor();
  await until("the focus in the list", focused, (label) => label === "Refresh");
  await shot("dock-sessions");
  const box = await menu.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= width, "the list stays in the window");
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "detached" });
  await until("the focus on the button", focused, (label) => label === "Terminal sessions");

  await button("New terminal session").click();
  await until(
    "two tabs",
    () => panel.getByRole("tab").count(),
    (count) => count === 2,
  );
  await panel.getByRole("tab").nth(1).press("ArrowLeft");
  await until("the first tab", () =>
    panel.evaluate((element) => element.activeHostedTabId === element.hostedTabs[0].id),
  );
  await shot("dock-tabs");

  if (await button("Dock to right").count()) {
    await button("Dock to right").click();
    await until("a resized terminal", async () => {
      const [state, view] = [await stateOf(host.first()), await host.first().boundingBox()];
      // The rest is padding (16), the place of the scrollbar (15) and less than one column.
      const rest = view.width - state.cssWidth;
      return rest >= 16 && rest < 31 + state.cellWidth;
    });
    await shot("right");
    if (await button("Fill main content area").count()) {
      await button("Fill main content area").click();
      await shot("main");
    }
    await button("Dock to bottom").click();
  }
  await button("Hide terminal").click();
  await panel.locator(".tp").waitFor({ state: "detached" });
}
