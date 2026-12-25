// The window of /focus/desktop with the real @novnc/novnc, on a phone and on a wide screen:
//   node mock/screens.mjs focus <output folder> --path /focus/desktop \
//     --script src/app/docks/desktop/testing/browser/focus.mjs
// See desktop.mjs. It has the checks of ui/src/e2e/desktop-keyboard.e2e.test.ts and
// desktop-document-mode.e2e.test.ts that need the real package.
import assert from "node:assert/strict";
import { QUARTERS } from "./rfb-server.mjs";
import {
  codesOf,
  connectMachine,
  keyPresses,
  observations,
  quartersOf,
  screenOf,
  squareOf,
  until,
  untilEqual,
  wait,
  WORKER,
} from "./support.mjs";

export default async function run(kit) {
  const { page, gateway, open, shot } = kit;
  const setup = await connectMachine(kit);
  const { machine } = setup;
  const panel = page.locator("openclaw-desktop-panel");
  const canvas = panel.locator(".desktop-surface canvas");
  const button = (name) => panel.getByRole("button", { name, exact: true });
  const [control, release, keyboard] = [
    button("Take control"),
    button("Switch to view only"),
    button("Keyboard"),
  ];
  const input = panel.locator(".desktop-keyboard-input");
  try {
    // The address names a machine, so the picture comes without a choice.
    await open(`/focus/desktop/source/${WORKER.id}`);
    await until("viewing", () => control.isEnabled());
    await untilEqual("colours", () => quartersOf(canvas), QUARTERS);
    const first = await squareOf(canvas);
    await until(
      "movement",
      () => squareOf(canvas),
      (x) => x >= 0 && x !== first,
    );
    const { box, stage } = await screenOf(canvas);
    assert.ok(box.width <= stage.width + 1 && box.height <= stage.height + 1, "it fits");
    assert.ok(await keyboard.isDisabled());
    await shot("1-viewing");

    await control.click();
    await until("control", () => keyboard.isEnabled());
    await keyboard.click();
    assert.ok(await input.evaluate((element) => element === document.activeElement));
    // As a software keyboard types: without key events.
    const text = "Aé漢🦞\nb";
    await page.keyboard.insertText(text);
    const typed = [0x41, 0xe9, 0x01006f22, 0x0101f99e, 0xff0d, 0x62];
    await untilEqual("typed", () => machine.latest.keys, keyPresses(typed));
    await page.keyboard.press("Backspace");
    await untilEqual("deleted", () => machine.latest.keys, keyPresses([...typed, 0xff08]));
    await shot("2-controlling");

    const screen = await screenOf(canvas);
    await page.mouse.click(screen.box.x + screen.box.width / 2, screen.box.y + 10);
    await until("pointer", () => machine.latest.pointer.some(({ buttons }) => buttons === 1));

    const count = machine.latest.keys.length;
    const holder = machine.latest;
    await release.click();
    await until("view only", () => control.isEnabled());
    assert.ok(await input.isDisabled());
    assert.equal(holder.keys.length, count);
    machine.latest.cut();
    await button("Reconnect").waitFor();
    await shot("3-lost");
    await button("Reconnect").click();
    await until("again", () => control.isEnabled());
    assert.deepEqual(observations(gateway), [false, true, false, false]);

    // This address takes control at once.
    await open(`/focus/desktop/control/source/${WORKER.id}`);
    await until("control from the start", () => keyboard.isEnabled());
    await keyboard.click();
    await page.keyboard.type("ok");
    await untilEqual("keys", () => machine.latest.keys, keyPresses(codesOf("ok")));
    await wait(100);
    assert.deepEqual(machine.latest.errors, []);
  } finally {
    await setup.machine.stop();
  }
}
