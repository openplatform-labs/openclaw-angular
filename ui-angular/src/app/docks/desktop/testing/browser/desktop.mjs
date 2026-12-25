// The real @novnc/novnc in the built app, in Chromium, against a machine that speaks RFB:
//   node mock/screens.mjs usage <output folder> --path /usage \
//     --script src/app/docks/desktop/testing/browser/desktop.mjs
// It checks the dock of the shell. focus.mjs checks /focus/desktop. DESKTOP_CHECKS=paste,size runs
// only the checks with these words.
import assert from "node:assert/strict";
import { QUARTERS } from "./rfb-server.mjs";
import {
  codesOf,
  connectMachine,
  isApple,
  keyPresses,
  launchWithWindows,
  observations,
  quartersOf,
  screenOf,
  squareOf,
  until,
  untilEqual,
  wait,
  watchPackage,
} from "./support.mjs";

/** The output folder of screens.mjs. */
const output = process.argv[3];
const TOGGLE = "openclaw:desktop-toggle";
const near = (a, b, distance = 1.5) => Math.abs(a - b) <= distance;

const checks = {
  async "the package loads with the first connection, and the first picture ends the wait"(kit) {
    const { page, machine, panel, canvas, show, shot, chunks } = kit;
    machine.settings.paint = false;
    await show({ connect: false });
    await panel.locator(".desktop-environment").first().waitFor();
    await wait(300);
    assert.deepEqual(chunks, [], "the list of machines does not need the package");
    await panel.getByRole("button", { name: "Connect", exact: true }).click();
    await until("sign in", () => machine.latest?.authenticated);
    assert.equal(new Set(chunks).size, 1, "the package has a chunk of its own");
    await wait(500);
    assert.ok(await kit.takeControl.isDisabled(), "no control without a picture");
    await shot("01-waiting");
    machine.settings.paint = true;
    await until("connected", () => kit.takeControl.isEnabled());
    await untilEqual("colours", () => quartersOf(canvas), QUARTERS);
    const first = await squareOf(canvas);
    await until(
      "movement",
      () => squareOf(canvas),
      (x) => x >= 0 && x !== first,
    );
    assert.deepEqual(machine.latest.errors, []);
    await shot("02-viewing");
    assert.equal(await page.locator("openclaw-desktop-panel canvas").count(), 1);
  },

  async "the picture fits the panel, or has its actual size"(kit) {
    const { canvas, panel, show, shot, machine } = kit;
    await show();
    const fits = ({ width, height, box, stage }) =>
      near(box.width / box.height, width / height, 0.02) &&
      box.x >= stage.x - 1 &&
      box.y >= stage.y - 1 &&
      box.width <= stage.width + 1 &&
      box.height <= stage.height + 1 &&
      (near(box.width, stage.width) || near(box.height, stage.height));
    await until("fit", () => screenOf(canvas), fits);
    const size = panel.getByRole("combobox", { name: "Desktop size" });
    await size.selectOption("actual");
    await until(
      "a point for a point",
      () => screenOf(canvas),
      ({ width, height, box }) =>
        width === 800 && height === 600 && near(box.width, 800) && near(box.height, 600),
    );
    const scrollWidth = await canvas.evaluate(({ parentElement }) => parentElement.scrollWidth);
    assert.ok(scrollWidth >= 800, "the rest can be scrolled to");
    await shot("03-actual");
    await size.selectOption("fit");
    await until("fit again", () => screenOf(canvas), fits);
    machine.resize(1024, 500);
    await until(
      "size of the machine",
      () => screenOf(canvas),
      ({ width }) => width === 1024,
    );
    await until("fit of the new size", () => screenOf(canvas), fits);
    assert.deepEqual(machine.latest.sizes, [], "the viewer has not asked for a size");
  },

  async "who watches sends nothing, and a click on the picture takes control"(kit) {
    const { page, canvas, gateway, machine, show, shot, panel } = kit;
    await show();
    const watcher = machine.latest;
    assert.equal(await panel.locator('option[value="match"]').count(), 0);
    const { box } = await screenOf(canvas);
    await canvas.evaluate((element) => element.focus());
    await page.keyboard.type("no");
    await page.mouse.move(box.x + 20, box.y + 20);
    await wait(300);
    assert.deepEqual([watcher.keys, watcher.pointer], [[], []]);
    machine.copy("not for a watcher");
    await wait(200);
    assert.equal(await kit.copyButton.count(), 0);

    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await until("control", () => kit.release.isEnabled());
    assert.deepEqual(observations(gateway), [false, true]);
    await until("the first connection ends", () => watcher.closed);
    assert.equal(machine.open.length, 1);
    await shot("04-controlling");

    await kit.release.click();
    await until("view only", () => kit.takeControl.isEnabled());
    assert.deepEqual(observations(gateway), [false, true, false]);
    await page.keyboard.type("no");
    await wait(300);
    assert.deepEqual(machine.latest.keys, []);
  },

  async "the pointer and the keyboard reach the machine"(kit) {
    const { page, canvas, machine, control } = kit;
    await control();
    const { box, width, height } = await screenOf(canvas);
    const at = (x, y) => [box.x + (box.width * x) / width, box.y + (box.height * y) / height];
    await page.mouse.move(...at(200, 150));
    const lastly = () => machine.latest.pointer.at(-1);
    const here = (x, y, buttons) => (event) =>
      event?.buttons === buttons && near(event.x, x, 3) && near(event.y, y, 3);
    await until("move", lastly, here(200, 150, 0));
    await page.mouse.down();
    await until("press", lastly, here(200, 150, 1));
    await page.mouse.move(...at(600, 450), { steps: 4 });
    await until("drag", lastly, here(600, 450, 1));
    await page.mouse.up();
    await until("release", lastly, here(600, 450, 0));
    await page.mouse.click(...at(300, 300), { button: "right" });
    await until("right button", () => machine.latest.pointer.some(here(300, 300, 4)));
    await page.mouse.wheel(0, 200);
    await until("wheel", () => machine.latest.pointer.some(({ buttons }) => buttons === 16));

    await page.keyboard.type("Hi 1");
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowLeft");
    const typed = [...codesOf("Hi 1"), 0xff0d, 0xff51];
    await untilEqual("keys", () => machine.latest.keys, keyPresses(typed));
    await page.keyboard.down("Shift");
    await until("held", () => machine.latest.keys.at(-1)?.keysym === 0xffe1);
    const holder = machine.latest;
    await kit.release.click();
    await until("released with the control", () => holder.keys.at(-1)?.down === false);
    await page.keyboard.up("Shift");
    assert.deepEqual(holder.errors, []);
  },

  async "the size of the machine follows the panel"(kit) {
    const { page, canvas, machine, control, panel, shot, width, height } = kit;
    await control();
    const size = panel.getByRole("combobox", { name: "Desktop size" });
    const matches = async () => {
      const screen = await screenOf(canvas);
      const wanted = [Math.floor(screen.stage.width), Math.floor(screen.stage.height)];
      return near(screen.width, wanted[0]) && near(screen.height, wanted[1]);
    };
    await size.selectOption("match");
    await until("match", matches);
    assert.ok(machine.latest.sizes.length > 0);
    await untilEqual("colours", () => quartersOf(canvas), QUARTERS);
    await shot("05-match");
    const before = machine.size.height;
    await page.setViewportSize({ width, height: height - 150 });
    await until("smaller window", async () => machine.size.height < before && matches());
    await size.selectOption("fit");
    const asked = machine.latest.sizes.length;
    await page.setViewportSize({ width, height });
    await wait(500);
    assert.equal(machine.latest.sizes.length, asked, "Fit leaves the machine alone");

    machine.settings.resizable = false;
    await kit.release.click();
    await until("view only", () => kit.takeControl.isEnabled());
    await kit.takeControl.click();
    await until("control", () => kit.release.isEnabled());
    assert.equal(await size.locator('option[value="match"]').count(), 0);
  },

  async "text goes to the machine and comes back"(kit) {
    const { page, context, origin, machine, control, canvas, panel, shot } = kit;
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    const write = (text) => page.evaluate((value) => navigator.clipboard.writeText(value), text);
    const read = () => page.evaluate(() => navigator.clipboard.readText());
    const mod = (await isApple(page)) ? "Meta" : "Control";
    for (const unicode of [false, true]) {
      machine.settings.unicode = unicode;
      const text = unicode ? "Grüße, 漢字 🦞\nsecond line" : "plain text";
      await control();
      await canvas.evaluate((element) => element.focus());
      await write(text);
      await page.keyboard.press(`${mod}+v`);
      const viewer = machine.latest;
      await untilEqual(
        "pasted",
        () => viewer.pasted.map((value) => value.replaceAll("\r\n", "\n")),
        [text],
      );
      const pressed = (letter) => (keys) =>
        keys.some(({ keysym, down }) => down && keysym === letter.charCodeAt(0));
      await until("the machine is told to paste", () => viewer.keys, pressed("v"));
      const modifier = viewer.keys.some(({ keysym }) => keysym === 0xffe3);
      assert.ok(modifier, "with the Control key of a Linux machine");

      await write("something else");
      await page.keyboard.press(`${mod}+c`);
      await until("the machine is told to copy", () => viewer.keys, pressed("c"));
      const answer = unicode ? "zurück → 漢字" : "from the machine";
      machine.copy(answer);
      await until("copied with the key", read, (value) => value === answer);

      machine.copy(`${answer} 2`);
      await kit.copyButton.waitFor();
      await wait(200);
      assert.equal(await read(), answer, "without a key the text waits for the button");
      if (!unicode) await shot("06-copy");
      await kit.copyButton.click();
      await until("copied with the button", read, (value) => value === `${answer} 2`);
      assert.deepEqual(viewer.errors, []);

      if (unicode) {
        // The patch of the package: a text for a watcher must not become the next message.
        await kit.release.click();
        await until("view only", () => kit.takeControl.isEnabled());
        machine.latest.provide("ignored ".repeat(40));
        const start = await squareOf(canvas);
        await until(
          "the picture goes on",
          () => squareOf(canvas),
          (x) => x >= 0 && x !== start,
        );
        await wait(300);
        assert.equal(machine.open.length, 1);
        assert.equal(await kit.copyButton.count(), 0);
      }
      await panel.getByRole("button", { name: "Disconnect", exact: true }).click();
      await panel.locator(".desktop-environment").first().waitFor();
    }
  },

  async "a lost connection says so and connects again"(kit) {
    const { gateway, machine, panel, show, control, shot, reconnect } = kit;
    await show();
    machine.latest.cut();
    await reconnect.waitFor();
    await panel.getByText("connection closed with code 1006").waitFor();
    await shot("07-lost");
    await reconnect.click();
    await until("again", () => kit.takeControl.isEnabled());
    machine.latest.close(1011, "the machine went to sleep");
    await panel.getByText("the machine went to sleep").waitFor();
    await reconnect.click();
    await until("and again", () => kit.takeControl.isEnabled());
    await panel.getByRole("button", { name: "Disconnect", exact: true }).click();
    await panel.locator(".desktop-environment").first().waitFor();
    await until("closed", () => machine.open.length === 0);

    await control();
    const count = observations(gateway).length;
    machine.latest.close(4000, "control-taken:Ada");
    await panel.getByText("Ada took control").waitFor();
    await until("view only", () => kit.takeControl.isEnabled());
    assert.deepEqual(observations(gateway).slice(count), [false]);
    await shot("08-taken");
  },

  async "a password opens the machine, and a wrong one is refused"(kit) {
    const { machine, panel, show, setup, reconnect, shot } = kit;
    kit.expectProblems(/password check failed!/u);
    machine.settings.password = "s3cret";
    setup.observe = { auth: "vnc-password" };
    await show({ picture: false });
    const field = panel.getByLabel("VNC password");
    const submit = panel.getByRole("button", { name: "Connect", exact: true });
    await field.fill("wrong");
    await submit.click();
    await panel.getByText("password check failed!").first().waitFor();
    await shot("09-refused");
    setup.observe = { vncPassword: "s3cret" };
    await reconnect.click();
    await until("signed in", () => kit.takeControl.isEnabled());
    await panel.getByRole("button", { name: "Disconnect", exact: true }).click();
    setup.observe = { auth: "vnc-password" };
    await panel.getByRole("button", { name: "Connect", exact: true }).click();
    await field.fill("s3cret");
    await field.press("Enter");
    await until("signed in by hand", () => kit.takeControl.isEnabled());
  },

  async "fullscreen keeps the connection"(kit) {
    const { page, canvas, machine, panel, show, shot } = kit;
    await show();
    const original = await canvas.elementHandle();
    await panel.getByRole("button", { name: "Enter fullscreen", exact: true }).click();
    await until("fullscreen", () => page.evaluate(() => document.fullscreenElement !== null));
    await until(
      "fit",
      () => screenOf(canvas),
      ({ box, stage }) => near(box.width, stage.width) || near(box.height, stage.height),
    );
    await shot("10-fullscreen");
    assert.ok(await canvas.evaluate((element, first) => element === first, original));
    await page.evaluate(() => document.exitFullscreen());
    await until("back", () => page.evaluate(() => document.fullscreenElement === null));
    assert.equal(machine.viewers.length, 1);
  },

  async "a small window shows a live copy without control"(kit) {
    const { gateway, machine, origin, setup, context } = kit;
    const browser = await launchWithWindows(context.browser());
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await page.goto(`${origin}/usage`);
      // The mock lets a browser on this computer in without a token.
      const other = createTools({ ...kit, page, context: page.context() }, setup);
      await page.locator("app-shell-desktop").waitFor({ state: "attached", timeout: 20_000 });
      await kit.settle(page);
      await other.show();
      const open = other.panel.getByRole("button", {
        name: "Open desktop in Picture-in-Picture",
        exact: true,
      });
      const [small] = await Promise.all([page.context().waitForEvent("page"), open.click()]);
      const copy = small.locator("canvas");
      await copy.waitFor();
      const alike = (found) =>
        found.every((color, index) =>
          color.every((part, channel) => near(part, QUARTERS[index][channel], 12)),
        );
      await until("copy", () => quartersOf(copy), alike);
      const picture = () => copy.evaluate((element) => element.toDataURL());
      const first = await picture();
      await until("live copy", picture, (value) => value !== first);
      await small.screenshot({ path: `${output}/11-small-window.png` });
      await page.screenshot({ path: `${output}/11-beside-small-window.png` });
      assert.deepEqual(observations(gateway).slice(-1), [false]);
      assert.deepEqual([machine.latest.keys, machine.latest.pointer], [[], []]);
      machine.latest.cut();
      await until("closes with the connection", () => small.isClosed());
      await other.reconnect.waitFor();
    } catch (error) {
      const [first] = browser.contexts().flatMap((context) => context.pages());
      await first?.screenshot({ path: `${output}/failed-beside-small-window.png` });
      throw error;
    } finally {
      await browser.close();
    }
  },
};

function createTools(kit, setup) {
  const { page, gateway } = kit;
  const panel = page.locator("app-shell-desktop openclaw-desktop-panel");
  const button = (name) => panel.getByRole("button", { name, exact: true });
  const tools = {
    ...kit,
    setup,
    machine: setup.machine,
    panel,
    canvas: panel.locator(".desktop-surface canvas"),
    takeControl: panel.locator(".desktop-stage__take-control"),
    release: button("Switch to view only"),
    reconnect: button("Reconnect"),
    copyButton: button("Copy to my computer"),
    /** Opens the dock and connects. */
    async show({ connect = true, picture = true } = {}) {
      await page.evaluate(
        (type) =>
          window.dispatchEvent(
            new CustomEvent(type, { detail: { open: true, dock: "right" }, cancelable: true }),
          ),
        TOGGLE,
      );
      if (!connect) return;
      await button("Connect").click();
      if (picture) await until("picture", () => tools.takeControl.isEnabled());
    },
    async control() {
      const before = observations(gateway).length;
      await tools.show();
      await tools.takeControl.click();
      await until("control", () => tools.release.isEnabled());
      assert.deepEqual(observations(gateway).slice(before), [false, true]);
    },
  };
  return tools;
}

export default async function run(kit) {
  const { page, gateway, open, width, mode } = kit;
  const words = process.env.DESKTOP_CHECKS?.split(",");
  const chunks = watchPackage(page);
  const failures = [];
  for (const [name, check] of Object.entries(checks)) {
    if (words && !words.some((word) => name.includes(word))) continue;
    // It has a browser of its own, with one size.
    if (name.startsWith("a small window") && width !== 1280) continue;
    const setup = await connectMachine(kit);
    try {
      await open("/usage");
      // Each check starts without a remembered dock.
      await page.evaluate(() => {
        for (const key of Object.keys(localStorage)) {
          if (/desktop/iu.test(key)) localStorage.removeItem(key);
        }
      });
      await page.reload();
      await page.locator("app-shell-desktop").waitFor({ state: "attached" });
      await kit.settle(page);
      gateway.requests.length = 0;
      chunks.length = 0;
      await page.setViewportSize({ width, height: 900 });
      await check(createTools({ ...kit, height: 900, chunks }, setup));
      console.log(`ok ${width} ${mode} ${name}`);
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
      console.log(`FAILED ${width} ${mode} ${name}: ${error.stack}`);
      await page.screenshot({ path: `${output}/failed-${width}-${mode}-${failures.length}.png` });
    } finally {
      await setup.machine.stop();
    }
  }
  if (failures.length > 0) throw new Error(failures.join("\n"));
}
