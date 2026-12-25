// The remote desktop in the panel of a chat, with the real @novnc/novnc:
//   node mock/screens.mjs chat <output folder> --path /chat --width 400 --width 1280 \
//     --script src/app/docks/desktop/testing/browser/chat.mjs
// See desktop.mjs. Only this bar offers the sizes that fill one side and
// scroll the other, and only on a wide screen.
import assert from "node:assert/strict";
import { QUARTERS } from "./rfb-server.mjs";
import { connectMachine, HOST, quartersOf, screenOf, until, untilEqual } from "./support.mjs";

const near = (a, b) => Math.abs(a - b) <= 1.5;

export default async function run(kit) {
  const { page, shot, settle, width } = kit;
  const setup = await connectMachine(kit, { size: { width: 1000, height: 500 } });
  const { machine } = setup;
  setup.environments = [HOST];
  const panel = page.locator("app-pane-desktop-panel openclaw-desktop-panel");
  const canvas = panel.locator(".desktop-surface canvas");
  const control = panel.locator(".desktop-rail__control");
  /** On a phone the bar has the sizes, on a wide screen its menu. */
  const chooseSize = async (name) => {
    const sizes = panel.locator(".desktop-sizing-menu__trigger");
    const menu = panel.getByRole("button", { name: "Desktop actions" });
    await ((await sizes.count()) ? sizes : menu).click();
    await page.getByRole("menuitemradio", { name, exact: true }).click();
  };
  /** The place of the picture, and what of it can be scrolled. */
  const viewOf = async () => ({
    ...(await screenOf(canvas)),
    scroll: await panel.locator(".desktop-surface > div").evaluate((element) => ({
      x: element.scrollWidth - element.clientWidth,
      y: element.scrollHeight - element.clientHeight,
      width: element.clientWidth,
      height: element.clientHeight,
    })),
  });
  try {
    await page.reload();
    // Without a connection there is no remote desktop, and nothing would open.
    await page.locator(".chat-bubble").first().waitFor();
    await settle(page);
    await page.evaluate(() =>
      window.dispatchEvent(
        new CustomEvent("openclaw:desktop-toggle", { detail: { open: true }, cancelable: true }),
      ),
    );
    await until("viewing", () => control.isEnabled());
    await untilEqual("colours", () => quartersOf(canvas), QUARTERS);
    await shot("1-viewing");

    if (width >= 900) {
      await chooseSize("Fit height");
      await until(
        "fit height",
        viewOf,
        ({ box, scroll }) => near(box.height, scroll.height) && scroll.x > 0 && scroll.y === 0,
      );
      await shot("2-fit-height");
      machine.resize(400, 1200);
      await chooseSize("Fit width");
      await until(
        "fit width",
        viewOf,
        ({ box, scroll }) => near(box.width, scroll.width) && scroll.y > 0 && scroll.x === 0,
      );
      await shot("3-fit-width");
    }

    await control.click();
    await until(
      "control",
      () => control.textContent(),
      (text) => /viewing|View only/u.test(text),
    );
    await until("connected", () => control.isEnabled());
    await chooseSize("Match");
    await until(
      "match",
      viewOf,
      ({ width, height, scroll }) => near(width, scroll.width) && near(height, scroll.height),
    );
    await shot("4-match");

    // Behind another tab the connection waits for half a minute.
    const viewers = machine.viewers.length;
    await page.getByRole("button", { name: "New tab", exact: true }).click();
    await shot("5-behind");
    await until("hidden", async () => !(await canvas.isVisible()));
    await page.getByRole("tab", { name: "Desktop" }).first().click();
    await until("back", async () => (await canvas.isVisible()) && (await control.isEnabled()));
    assert.equal(machine.viewers.length, viewers, "the same connection");
    assert.deepEqual(machine.latest.errors, []);
    assert.equal(machine.open.length, 1);
  } finally {
    await machine.stop();
  }
}
