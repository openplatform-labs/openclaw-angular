// The real emulator in the built app, in Chromium, against the mock gateway:
//   node mock/screens.mjs terminal <output folder> --path /terminal \
//     --component src/app/docks/terminal/testing/browser/fixture.page.ts \
//     --script src/app/docks/terminal/testing/browser/terminal.mjs
// It has the checks of ui/src/e2e/terminal-*.e2e.test.ts and terminal-panel-viewport.browser.test.ts
// that need a real emulator. TERMINAL_CHECKS=copy,links runs only the checks with these words.
import assert from "node:assert/strict";
import { recovery } from "./recovery.mjs";
import {
  createShells,
  observeEmulators,
  pixelsOf,
  requestsOf,
  selectCells,
  stateOf,
  themeColor,
  until,
} from "./support.mjs";

const PAGE = "openclaw-terminal-page openclaw-terminal-panel";
const DOCK = "app-shell-terminal openclaw-terminal-panel";
/** mobileNavLayoutMediaQuery of ui/src: the shell and the terminal have their phone layout. */
const phone = ({ width }) => width <= 900;
const GLYPHS = "\uf007 \uf07b \ue0a0 \uf013 \uf120 \uf17c \uf121 \u{f0344} \ue0b0 \ue0b2";

const checks = {
  async "wasm compiles under the policy of the gateway"({ page, origin, openShell, emulator }) {
    const { headers } = await fetch(`${origin}/terminal`);
    assert.match(headers.get("content-security-policy"), /script-src [^;]*'wasm-unsafe-eval'/u);
    const { host, shell } = await openShell();
    assert.equal(await page.getAttribute("html", "data-openclaw-terminal-enabled"), "true");
    shell.write("ready\r\n$ ");
    await until(
      "output",
      () => stateOf(host),
      ({ text }) => text.startsWith("ready\n$"),
    );
    const box = await host.locator("canvas").boundingBox();
    assert.ok(box.width > 200 && box.height > 100, "the canvas fills the viewport");
    assert.ok(emulator.url, "the emulator has a chunk of its own");
  },

  async "a disabled terminal loads no emulator"({ page, gateway, open, emulator, origin }) {
    gateway.configure({ terminalEnabled: false });
    emulator.url = undefined;
    const { headers } = await fetch(`${origin}/terminal`);
    assert.doesNotMatch(headers.get("content-security-policy"), /wasm-unsafe-eval/u);
    await open("/terminal");
    assert.equal(await page.getAttribute("html", "data-openclaw-terminal-enabled"), "false");
    assert.equal(requestsOf(gateway, "terminal.open").length, 0);
    assert.equal(await page.locator("canvas").count(), 0);
    assert.equal(emulator.url, undefined);
  },

  async "a selection is copied, and the toast tells only of a real copy"(tools) {
    const { page, context, openShell, expectProblems } = tools;
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const { panel, host, shell } = await openShell();
    shell.write("$ echo hello\r\nhello\r\n$ ");
    await until(
      "output",
      () => stateOf(host),
      ({ text }) => text.includes("\nhello"),
    );
    const toast = page.getByRole("status").filter({ hasText: "Copied to clipboard" });
    const drag = () => selectCells(page, host, 1, 5);
    await drag();
    await until(
      "clipboard",
      () => page.evaluate(() => navigator.clipboard.readText()),
      (text) => text === "hello",
    );
    await toast.waitFor();
    await tools.shot("copied");
    assert.ok(await panel.evaluate((element) => element.contains(document.activeElement)));
    await page.keyboard.type("pwd");
    await until("input", shell.input, (text) => text === "pwd");
    await drag();
    assert.equal(await toast.count(), 1);
    await toast.waitFor({ state: "detached" });

    expectProblems(/copy failed/iu);
    await page.evaluate(() => {
      const state = { fallback: false, calls: 0, writes: 0 };
      window.clipboardForTest = state;
      navigator.clipboard.writeText = () => {
        state.writes++;
        return state.pending
          ? new Promise((resolve) => (state.settle = resolve))
          : Promise.reject(new DOMException("Clipboard denied", "NotAllowedError"));
      };
      document.execCommand = () => {
        state.calls++;
        return state.fallback;
      };
    });
    const clipboard = () =>
      page.evaluate(() => ({ ...window.clipboardForTest, settle: undefined }));
    await drag();
    await until("fallback", clipboard, ({ calls }) => calls === 1);
    await page.waitForTimeout(200);
    assert.equal(await toast.count(), 0, "a denied copy is not confirmed");
    await page.evaluate(() => (window.clipboardForTest.fallback = true));
    await drag();
    await toast.waitFor();
    await toast.waitFor({ state: "detached" });

    await page.evaluate(() => (window.clipboardForTest.pending = true));
    await drag();
    await until("write", clipboard, ({ writes }) => writes === 3);
    await page.waitForTimeout(200);
    assert.equal(await toast.count(), 0, "a waiting copy is not confirmed");
    await page.evaluate(() => window.clipboardForTest.settle());
    await toast.waitFor();
  },

  async "a copy that ends after the terminal is hidden stays silent"(tools) {
    const { page, openDock } = tools;
    const { panel, host, shell } = await openDock();
    shell.write("first\r\nhello\r\n");
    await until(
      "output",
      () => stateOf(host),
      ({ text }) => text.includes("\nhello"),
    );
    await page.evaluate(() => {
      navigator.clipboard.writeText = () =>
        new Promise((resolve) => (window.settleClipboard = resolve));
    });
    await selectCells(page, host, 1, 5);
    await until("write", () => page.evaluate(() => "settleClipboard" in window));
    await panel.getByRole("button", { name: "Hide terminal", exact: true }).click();
    await panel.locator("canvas").waitFor({ state: "detached" });
    await page.evaluate(() => window.settleClipboard());
    await page.waitForTimeout(200);
    assert.equal(await page.getByText("Copied to clipboard").count(), 0);
  },

  // As in ui/src, ghostty-web puts brackets around terminal.paste() and committed text, but not
  // around the paste event of its element.
  async "the clipboard is pasted once, with its lines"(tools) {
    const { page, context, openShell } = tools;
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const { host, shell } = await openShell();
    await host.locator("canvas").click();
    await page.evaluate(() => navigator.clipboard.writeText("first\nsecond"));
    await page.keyboard.press(process.platform === "darwin" ? "Meta+V" : "Control+V");
    await until("paste", shell.input);
    await page.waitForTimeout(150);
    assert.equal(shell.input(), "first\nsecond");
  },

  // ghostty-web 0.4.0 finds addresses in the text. It does not know the target of a named link.
  async "a link opens with the modifier key only"({ page, context, openShell }) {
    const address = "https://example.test/plain";
    await context.route(address, (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>Link</title>" }),
    );
    const { host, shell } = await openShell();
    shell.write(`${address}\r\n`);
    const { cellWidth, cellHeight } = await until(
      "output",
      () => stateOf(host),
      ({ text }) => text.includes(address),
    );
    const box = await host.locator("canvas").boundingBox();
    const [x, y] = [box.x + cellWidth * 2.5, box.y + cellHeight * 0.5];
    await page.mouse.move(x + 1, y);
    await page.mouse.move(x, y);
    await until(
      "pointer",
      () => stateOf(host),
      ({ cursor }) => cursor === "pointer",
    );
    const opened = [];
    context.on("page", (other) => opened.push(other));
    await page.mouse.click(x, y);
    await page.waitForTimeout(200);
    assert.equal(opened.length, 0, "a plain click opens nothing");
    await page.keyboard.down("Meta");
    await page.mouse.click(x, y);
    await page.keyboard.up("Meta");
    await until(
      "window",
      () => opened.length,
      (count) => count === 1,
    );
    await opened[0].waitForURL(address);
    assert.equal(await opened[0].evaluate(() => window.opener), null);
    await opened[0].close();
  },

  async "the wheel scrolls the output back and forth"({ page, openShell }) {
    const { host, shell } = await openShell();
    shell.write(Array.from({ length: 300 }, (_, index) => `line ${index + 1}`).join("\r\n"));
    await until(
      "output",
      () => stateOf(host),
      ({ text }) => text.includes("line 300"),
    );
    const bottom = await pixelsOf(host);
    await host.locator("canvas").hover();
    await page.mouse.wheel(0, -900);
    await until(
      "scroll",
      () => stateOf(host),
      ({ viewportY }) => viewportY > 10,
    );
    await until(
      "repaint",
      () => pixelsOf(host),
      (pixels) => pixels !== bottom,
    );
    await page.mouse.wheel(0, 5000);
    await until(
      "bottom",
      () => stateOf(host),
      ({ viewportY }) => viewportY === 0,
    );
    assert.equal(shell.input(), "");
  },

  async "an ended shell keeps its output, scrolls by touch and takes no input"(tools) {
    const { page, context, openShell } = tools;
    // ghostty-web cancels the end of every touch, also when the browser does not allow it.
    tools.expectProblems(/^Ignored attempt to cancel a touchend event/u);
    const { panel, host, shell } = await openShell();
    const lines = Array.from({ length: 180 }, (_, index) => `Retained line ${index + 1}`);
    shell.write(lines.join("\r\n"));
    shell.exit(17);
    await panel.getByText("exited (17)", { exact: true }).waitFor();
    await until(
      "output",
      () => stateOf(host),
      ({ text }) => text.includes("Retained line 180"),
    );
    const touch = await context.newCDPSession(page);
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    const box = await host.locator("canvas").boundingBox();
    const [x, y] = [Math.round(box.x + box.width / 2), Math.round(box.y + 60)];
    const swipe = async (from, step) => {
      const send = (type, touchPoints) =>
        touch.send("Input.dispatchTouchEvent", { type, touchPoints });
      await send("touchStart", [{ x, y: from }]);
      for (let move = 1; move <= 6; move++) await send("touchMove", [{ x, y: from + step * move }]);
      await send("touchEnd", []);
    };
    await swipe(y, 30);
    await until(
      "scroll",
      () => stateOf(host),
      ({ viewportY }) => viewportY > 5,
    );
    await swipe(y + 180, -30);
    await until(
      "bottom",
      () => stateOf(host),
      ({ viewportY }) => viewportY === 0,
    );
    await touch.detach();
    await host.locator("canvas").click();
    await page.keyboard.type("ls");
    await page.waitForTimeout(200);
    assert.equal(requestsOf(tools.gateway, "terminal.input").length, 0);
    await tools.shot("ended");
  },

  async "a program can ask for the colours, and the theme changes them"(tools) {
    const { page, mode, openShell, openDock } = tools;
    const { host, shell } = await openShell();
    const wanted = async () => {
      const [text, background] = [await themeColor(page, "--text"), await themeColor(page, "--bg")];
      const rgb = (color) =>
        color.map((value) => value.toString(16).padStart(2, "0").repeat(2)).join("/");
      return `]10;rgb:${rgb(text)} ]11;rgb:${rgb(background)}`;
    };
    const ask = async () => {
      const before = shell.input().length;
      shell.write("\x1b]10;?\x07\x1b]11;?\x07");
      const reply = await until(
        "reply",
        () => shell.input().slice(before),
        (text) => /\]11;[^\x07\x1b]+[\x07\x1b]/u.test(text),
      );
      return reply.match(/\]1[01];[^\x07\x1b]+/gu).join(" ");
    };
    const drawn = async (color) => {
      const { background } = await stateOf(host);
      return background.every((part, index) => Math.abs(part - color[index]) <= 1);
    };
    const color = await themeColor(page, "--bg");
    await until("background", () => drawn(color));
    const first = await ask();
    assert.equal(first, await wanted());
    await page.emulateMedia({ colorScheme: mode === "light" ? "dark" : "light" });
    await until("theme", wanted, (colors) => colors !== first);
    await until("new colours", async () => (await ask()) === (await wanted()));
    // As in ui/src, what is on the screen keeps its colours: ghostty-web resolves them in the cells.
    // A terminal that is opened now has the new ones.
    const next = await openDock({ keep: true });
    const other = await themeColor(page, "--bg");
    const { background } = await until("dock", () => stateOf(next.host));
    assert.deepEqual(background, other);
  },

  async "the terminal follows the size of the window"({ page, gateway, openShell, width }) {
    const { host, shell } = await openShell();
    const before = await stateOf(host);
    assert.equal(before.width, before.cssWidth * before.ratio);
    shell.write("still here\r\n");
    await page.setViewportSize({ width: width + 60, height: 700 });
    const after = await until(
      "columns",
      () => stateOf(host),
      ({ cols }) => cols > before.cols,
    );
    assert.ok(after.rows < before.rows);
    assert.equal(after.lines[0], "still here");
    const { cols, rows } = after;
    await until(
      "resize",
      () => requestsOf(gateway, "terminal.resize").at(-1),
      (last) => last.cols === cols && last.rows === rows,
    );
    await page.setViewportSize({ width, height: 900 });
    await until(
      "columns",
      () => stateOf(host),
      (now) => now.cols === before.cols && now.rows === before.rows,
    );
  },

  async "the bundled fonts are drawn as soon as they are there"(tools) {
    const { page, context, openShell } = tools;
    let release;
    const held = new Promise((resolve) => (release = resolve));
    tools.after(() => release());
    const pattern = "**/symbols-nerd-font-mono.woff2*";
    tools.after(() => context.unroute(pattern));
    await context.route(pattern, async (route) => {
      await held;
      await route.continue();
    });
    const { host, shell } = await openShell();
    shell.write(`\x1b[?25lOpenClaw ${GLYPHS}\r\n\x1b[1m${GLYPHS}\x1b[0m café naïve λ → 日本語\r\n`);
    const first = await until(
      "output",
      () => stateOf(host),
      ({ text }) => text.startsWith("OpenClaw"),
    );
    await page.evaluate(() => document.fonts.load('11px "JetBrains Mono"').then(() => {}));
    await page.waitForTimeout(300);
    const fallback = await pixelsOf(host);
    release();
    await until(
      "font",
      () => fontStatus(page),
      (status) => status === "loaded",
    );
    await until(
      "repaint",
      () => pixelsOf(host),
      (pixels) => pixels !== fallback,
    );
    assert.match(first.family, /"JetBrains Mono"/u);
    assert.ok(await page.evaluate(() => document.fonts.check('11px "JetBrains Mono"')));
    await tools.shot("fonts");

    const other = await context.newPage();
    await other.route("**/other", (route) => route.fulfill({ body: "", contentType: "text/html" }));
    await other.goto(`${tools.origin}/other`);
    const choose = (family) =>
      other.evaluate((value) => {
        const key = Object.keys(localStorage).find((name) =>
          name.startsWith("openclaw.control.settings.v1:"),
        );
        const settings = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify({ ...settings, terminalFontFamily: value }));
      }, family);
    await choose("Courier New");
    const changed = await until(
      "family",
      () => stateOf(host),
      ({ family }) => family.startsWith('"Courier New"'),
    );
    assert.equal(changed.lines[0], first.lines[0]);
    assert.equal(changed.width, changed.cssWidth * changed.ratio);
    await choose(undefined);
    await until(
      "family",
      () => stateOf(host),
      ({ family }) => family === first.family,
    );
    await other.close();
    assert.equal(requestsOf(tools.gateway, "terminal.open").length, 1);
  },

  async "a failed font download leaves the terminal usable"(tools) {
    const { page, context, openShell, expectProblems } = tools;
    expectProblems(/^Failed to load resource: net::ERR_FAILED/u);
    const pattern = "**/symbols-nerd-font-mono.woff2*";
    tools.after(() => context.unroute(pattern));
    await context.route(pattern, (route) => route.abort());
    const { host, shell } = await openShell();
    await until(
      "font",
      () => fontStatus(page),
      (status) => status === "error",
    );
    await host.locator("canvas").click();
    await page.keyboard.type("echo still-usable");
    await until("input", shell.input, (text) => text === "echo still-usable");
  },

  async "hiding and showing repaints the same terminal"({ page, gateway, openDock, toggleDock }) {
    const { panel, host, shell } = await openDock();
    shell.write("\x1b[?25lterminal repaint sentinel\r\n$ ");
    await until(
      "output",
      () => stateOf(host),
      ({ text }) => text.includes("sentinel"),
    );
    const canvas = panel.locator(".tp-host canvas");
    const picture = async () =>
      (await canvas.screenshot({ animations: "disabled" })).toString("base64");
    await page.waitForTimeout(300);
    const before = await picture();
    for (let cycle = 0; cycle < 3; cycle++) {
      await panel.getByRole("button", { name: "Hide terminal" }).click();
      await until(
        "hidden",
        () => canvas.count(),
        (count) => count === 0,
      );
      await toggleDock(true);
      await canvas.waitFor();
      await until("repaint", picture, (now) => now === before);
    }
    await canvas.click();
    await page.keyboard.type("echo repaint");
    await until("input", shell.input, (text) => text === "echo repaint");
    assert.equal(
      requestsOf(gateway, "terminal.open").length,
      2,
      "one for the page, one for the dock",
    );
  },

  async "two terminals keep their output, input and size apart"(tools) {
    const { page, openShell, openDock } = tools;
    const first = await openShell();
    const second = await openDock({ keep: true });
    assert.notEqual(first.shell, second.shell);
    first.shell.write("one\r\n");
    second.shell.write("\x1b[31mtwo\x1b[0m\r\n");
    await until(
      "first",
      () => stateOf(first.host),
      ({ lines }) => lines[0] === "one",
    );
    await until(
      "second",
      () => stateOf(second.host),
      ({ lines }) => lines[0] === "two",
    );
    assert.doesNotMatch((await stateOf(first.host)).text, /two/u);
    await first.host.locator("canvas").click();
    await page.keyboard.type("a");
    await second.host.locator("canvas").click();
    await page.keyboard.type("b");
    await until(
      "input",
      () => first.shell.input() + second.shell.input(),
      (text) => text === "ab",
    );
    await tools.shot("two");
    await second.panel.getByRole("button", { name: /^Close terminal session/u }).click();
    if (phone(tools)) {
      const question = page.getByRole("dialog").filter({ hasText: "Close this terminal session?" });
      await question.getByRole("button", { name: "Close", exact: true }).last().click();
    }
    await until(
      "closed",
      () => second.host.count(),
      (count) => count === 0,
    );
    first.shell.write("alive");
    await until(
      "first",
      () => stateOf(first.host),
      ({ lines }) => lines[1] === "alive",
    );
  },

  async "opening does not take the focus from the session list"({ page, gateway, open }) {
    const shells = createShells(gateway);
    await open("/terminal");
    await until("open", () => shells.get("shell-1"));
    const viewport = page.locator(`${PAGE} .tp-viewport`);
    if (!(await viewport.evaluate((element) => element.hasAttribute("inert")))) return;
    assert.equal(
      await viewport.evaluate((element) => element.contains(document.activeElement)),
      false,
    );
    await page.locator(`${PAGE} .tp-session.is-current`).click();
    await until("focus", () =>
      viewport.evaluate((element) => element.contains(document.activeElement)),
    );
    await page.keyboard.type("x");
    await until("input", shells.get("shell-1").input, (text) => text === "x");
  },

  async "nothing is opened before the connection is there"({ page, gateway, open }) {
    const shells = createShells(gateway);
    let connect;
    const held = new Promise((resolve) => (connect = resolve));
    gateway.answer("connect", () => held);
    const opening = open("/terminal");
    await until("connect", () => requestsOf(gateway, "connect").length);
    const content = page.locator("openclaw-terminal-page");
    if (await content.count()) {
      await content.locator("app-panel-loading-skeleton").first().waitFor();
      assert.equal(await content.getByText("The terminal is unavailable.").count(), 0);
      assert.equal(await content.getByRole("button", { name: "New session" }).count(), 0);
    }
    assert.equal(requestsOf(gateway, "terminal.open").length, 0);
    connect();
    await opening;
    await until("open", () => shells.get("shell-1"));
    assert.equal(requestsOf(gateway, "terminal.open").length, 1);
  },

  async "the list names the agents and gives the focus back"(tools) {
    const { page, gateway, open } = tools;
    const shells = createShells(gateway);
    const agent = (id, name) => ({ id, name });
    gateway.answer("agents.list", {
      result: {
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [
          agent("main", "Workspace Assistant"),
          agent("preview-worker", "Release Engineering"),
          agent("release-worker", "Release Engineering"),
        ],
      },
    });
    const title = "Preview · international release documentation · German";
    const cwd = "/workspace/preview";
    const preview = shells.add("preview", { title, agentId: "preview-worker", cwd });
    preview.buffer = "Preview ready.\r\n";
    shells.add("release", { agentId: "release-worker" });
    shells.add("archive", { agentId: "retired-worker" });
    await open("/terminal");
    await until("open", () => shells.get("shell-4"));
    const panel = page.locator(PAGE);
    const button = panel.getByRole("button", { name: "Terminal sessions", exact: true });
    const list = panel.getByRole("region", { name: "Terminal sessions" });
    if ((await list.count()) === 0) await button.click();
    for (const text of [
      title,
      "Workspace Assistant · /workspace",
      `Release Engineering (preview-worker) · ${cwd}`,
      "Release Engineering (release-worker) · /workspace",
      "retired-worker · /workspace",
    ])
      await list.getByText(text, { exact: true }).waitFor();
    const inside = await list.getByText(title, { exact: true }).evaluate((label) => {
      const range = document.createRange();
      range.selectNodeContents(label);
      const box = label.getBoundingClientRect();
      const rows = [...range.getClientRects()];
      return rows.every(({ left, right }) => left >= box.left - 1 && right <= box.right + 1);
    });
    assert.ok(inside, "the end of the name stays in its row");
    await tools.shot("list");
    const back = list.getByRole("button", { name: "Back", exact: true });
    const hasFocus = () => button.evaluate((element) => element === document.activeElement);
    if (phone(tools)) {
      await page.keyboard.press("Escape");
      await list.waitFor({ state: "detached" });
      await until("focus after Escape", hasFocus);
      await button.click();
      await back.click();
      await until("focus after Back", hasFocus);
      await button.click();
    } else {
      assert.equal(await back.count(), 0);
    }
    await list.getByRole("button", { name: /Preview/u }).click();
    await panel.getByRole("tab", { name: title, selected: true }).waitFor();
    assert.equal(await list.count(), 0);
    assert.deepEqual(requestsOf(gateway, "terminal.attach"), [{ sessionId: "preview" }]);
    const shown = panel.locator(".tp-host:visible");
    await until(
      "output",
      () => stateOf(shown),
      ({ lines }) => lines[0] === "Preview ready.",
    );
    assert.equal(requestsOf(gateway, "terminal.input").length, 0);
  },

  async "the current shell stays in the list while it is read again"(tools) {
    const { page, gateway, openShell } = tools;
    await openShell();
    const panel = page.locator(PAGE);
    await panel.getByRole("button", { name: "Terminal sessions", exact: true }).click();
    const current = panel.locator(".tp-session.is-current");
    await current.waitFor();
    const asked = () => requestsOf(gateway, "terminal.list").length;
    await until("the list", async () => {
      const count = asked();
      await page.waitForTimeout(300);
      return asked() === count;
    });
    let finish;
    gateway.answer("terminal.list", () => new Promise((resolve) => (finish = resolve)));
    await panel.getByRole("button", { name: "Refresh", exact: true }).click();
    await until("the question", () => finish);
    assert.ok(await current.isVisible());
    assert.equal(await panel.locator("app-panel-loading-skeleton").count(), 0);
    finish({ result: { sessions: [] } });
  },

  async "a lost connection keeps the output and goes on after it"(tools) {
    const { page, gateway, openShell, expectProblems } = tools;
    expectProblems(/^WebSocket connection to /u);
    const { panel, host, shell } = await openShell();
    shell.write("before\r\n");
    await until(
      "output",
      () => stateOf(host),
      ({ lines }) => lines[0] === "before",
    );
    gateway.drop();
    await panel
      .getByRole("status")
      .filter({ hasText: /paused|reconnect/iu })
      .waitFor();
    await host.locator("canvas").click();
    await page.keyboard.type("lost");
    shell.buffer += "meanwhile\r\n";
    gateway.restore();
    await until(
      "replay",
      () => stateOf(host),
      ({ lines }) => lines[1] === "meanwhile",
      30_000,
    );
    shell.write("after");
    await until(
      "output",
      () => stateOf(host),
      ({ lines }) => lines[2] === "after",
    );
    assert.equal(shell.input(), "", "nothing typed while the connection was lost is sent");
    assert.equal(requestsOf(gateway, "terminal.open").length, 1);
  },

  async "a failed restore can be tried again without a new shell"(tools) {
    const { page, gateway, open } = tools;
    const shells = createShells(gateway);
    const saved = shells.add("saved-terminal");
    saved.buffer = "Restored shell\r\n$ ";
    const list = { code: "UNAVAILABLE", message: "Synthetic terminal discovery failure" };
    const key = "openclaw.terminal.sessions.v1:page:null";
    await forgetShells(tools, { [key]: '["saved-terminal"]' });
    gateway.answer("terminal.list", { error: list });
    await open("/terminal");
    const error = page.locator(`${PAGE} .tp-error[role="alert"]`);
    await error.getByText(/Synthetic terminal discovery failure/u).waitFor();
    assert.equal(
      await page.evaluate((name) => sessionStorage.getItem(name), key),
      '["saved-terminal"]',
    );
    assert.equal(requestsOf(gateway, "terminal.open").length, 0);
    gateway.answer("terminal.list", {
      result: { sessions: [{ ...saved.info, confined: false, attached: false, createdAtMs: 1 }] },
    });
    await error.getByRole("button", { name: "Retry", exact: true }).click();
    const host = page.locator(`${PAGE} .tp-host`);
    await until(
      "restored",
      () => host.count(),
      (count) => count === 1,
    );
    await until(
      "output",
      () => stateOf(host),
      ({ lines }) => lines[0] === "Restored shell",
    );
    assert.deepEqual(requestsOf(gateway, "terminal.attach")[0], { sessionId: "saved-terminal" });
    assert.equal(requestsOf(gateway, "terminal.open").length, 0);
    assert.equal(await error.count(), 0);
  },

  async "an emulator that does not load can be tried again"(tools) {
    const { page, gateway, open, emulator, expectProblems } = tools;
    expectProblems(/^Failed to load resource: net::ERR_FAILED/u);
    if (!emulator.url) await tools.openShell();
    const shells = createShells(gateway);
    emulator.block = true;
    await open("/terminal");
    const error = page.locator(`${PAGE} .tp-error[role="alert"]`);
    await error.waitFor();
    assert.equal(shells.all.size, 0, "no shell is opened without an emulator");
    await tools.shot("chunk-failed");
    emulator.block = false;
    const retry = error.getByRole("button", { name: "Retry", exact: true });
    if (await retry.count()) await retry.click();
    else await page.locator(PAGE).getByRole("button", { name: "New terminal session" }).click();
    await until("shell", () => shells.get("shell-1"));
    await until(
      "canvas",
      () => page.locator(`${PAGE} .tp-host canvas`).count(),
      (count) => count === 1,
    );
    await until(
      "no error",
      () => error.count(),
      (count) => count === 0,
    );
  },

  async "files are uploaded and their paths are typed without Enter"(tools) {
    const { page, gateway, openDock } = tools;
    const { panel, shell } = await openDock();
    let finish;
    gateway.answer("terminal.upload", ({ name }) =>
      name === "slow.pdf"
        ? new Promise((resolve) => (finish = resolve))
        : { result: { path: `/tmp/staged/${name}`, size: 4 } },
    );
    const file = (name) => ({ name, mimeType: "text/plain", buffer: Buffer.from("note") });
    const picker = panel.locator("input.tp-file-input");
    await picker.setInputFiles([file("my file.txt"), file("notes.txt")]);
    await until("paths", shell.input, (text) => text.includes("notes.txt"));
    assert.ok(shell.input().includes("'/tmp/staged/my file.txt'"));
    assert.doesNotMatch(shell.input(), /[\r\n]/u);
    assert.equal(requestsOf(gateway, "terminal.upload")[0].contentBase64, "bm90ZQ==");

    const before = shell.input();
    await picker.setInputFiles(file("slow.pdf"));
    const card = panel.locator(".tp-upload-card");
    await card.getByText("Uploading 1 of 1").waitFor();
    await card.getByRole("button", { name: "Cancel" }).click();
    await until(
      "card",
      () => card.count(),
      (count) => count === 0,
    );
    finish({ result: { path: "/tmp/staged/slow.pdf", size: 4 } });

    await panel.locator(".tp-viewport").evaluate((target) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([new Uint8Array([1, 2, 3])], "dropped.png"));
      for (const type of ["dragenter", "drop"])
        target.dispatchEvent(
          new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }),
        );
    });
    await until("dropped", shell.input, (text) => text.includes("dropped.png"));
    assert.ok(shell.input().startsWith(before));
    assert.doesNotMatch(shell.input(), /slow\.pdf/u);
    assert.equal(requestsOf(gateway, "terminal.upload").at(-1).contentBase64, "AQID");
  },

  async "text pasted in the composer stays there, and an image is uploaded"(tools) {
    const { page, context, gateway, openShell } = tools;
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const { panel, shell } = await openShell();
    gateway.answer("terminal.upload", ({ name }) => ({
      result: { path: `/tmp/staged/${name}`, size: 4 },
    }));
    const composer = panel.locator(".tp-composer input");
    const paste = process.platform === "darwin" ? "Meta+V" : "Control+V";
    await composer.focus();
    await page.evaluate(() => navigator.clipboard.writeText("plain text"));
    await composer.press(paste);
    await until(
      "text",
      () => composer.inputValue(),
      (text) => text === "plain text",
    );
    assert.equal(requestsOf(gateway, "terminal.upload").length, 0);
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(2, 2);
      canvas.getContext("2d").fillRect(0, 0, 2, 2);
      const blob = await canvas.convertToBlob({ type: "image/png" });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    });
    await composer.press(paste);
    // On a phone the path goes into the text; there is no room for a list of files.
    const attached = panel.locator(".tp-attachment");
    await until(
      "attachment",
      async () => [await attached.count(), await composer.inputValue()],
      ([count, text]) => (phone(tools) ? text.startsWith("plain text /tmp/staged/") : count === 1),
    );
    const [upload] = requestsOf(gateway, "terminal.upload");
    assert.match(upload.name, /\.png$/u);
    assert.match(upload.contentBase64, /^iVBORw0KGgo/u);
    if (!phone(tools)) assert.equal(await composer.inputValue(), "plain text");
    assert.equal(shell.input(), "");
    await panel.getByRole("button", { name: "Send terminal input" }).click();
    await until(
      "sent",
      shell.input,
      (text) => text.includes(`/tmp/staged/${upload.name}`) && text.endsWith("\r"),
    );
    assert.ok(shell.input().includes("plain text"));
  },

  async "docking keeps the terminal and its output"({ page, gateway, openDock }) {
    const { panel, host, shell } = await openDock();
    shell.write("docked\r\n");
    const surface = panel.locator(".tp");
    const same = await host.elementHandle();
    for (const [name, dock] of [
      ["Dock to right", "right"],
      ["Fill main content area", "main"],
      ["Dock to bottom", "bottom"],
    ]) {
      await panel.getByRole("button", { name }).click();
      await until(
        dock,
        () => surface.getAttribute("class"),
        (names) => names.includes(`tp--${dock}`),
      );
      await until(
        "output",
        () => stateOf(host),
        ({ lines }) => lines[0] === "docked",
      );
      assert.ok(await host.evaluate((element, first) => element === first, same));
      assert.ok((await host.locator("canvas").boundingBox()).height > 0);
    }
    await host.locator("canvas").click();
    await page.keyboard.type("x");
    await until("input", shell.input, (text) => text === "x");
    assert.equal(requestsOf(gateway, "terminal.open").length, 2);
  },

  async "leaving the page releases the emulator"({ page, context, openShell }) {
    const cdp = await context.newCDPSession(page);
    const listeners = async () => {
      const { result } = await cdp.send("Runtime.evaluate", { expression: "document" });
      const { listeners: all } = await cdp.send("DOMDebugger.getEventListeners", {
        objectId: result.objectId,
      });
      return all
        .map(({ type }) => type)
        .filter((type) => /^(?:mouse|click|contextmenu)/u.test(type))
        .toSorted();
    };
    const go = (address) =>
      page.evaluate((target) => {
        history.pushState(null, "", target);
        window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
      }, address);
    await openShell();
    const live = await listeners();
    await go("/activity");
    await until(
      "page left",
      () => page.locator(".tp-host").count(),
      (count) => count === 0,
    );
    const left = await listeners();
    assert.ok(live.length > left.length, "the emulator listens on the document");
    for (let visit = 0; visit < 2; visit++) {
      await go("/terminal");
      await page.locator(`${PAGE} canvas`).waitFor({ state: "attached" });
      await go("/activity");
      await until(
        "page left",
        () => page.locator(".tp-host").count(),
        (count) => count === 0,
      );
    }
    assert.deepEqual(await listeners(), left);
    const disposed = await page.evaluate(() =>
      [...window.terminals.values()].map(({ terminal }) => Boolean(terminal.wasmTerm)),
    );
    assert.ok(disposed.length >= 3 && disposed.every((alive) => !alive), JSON.stringify(disposed));
    await cdp.detach();
  },

  async "typed, composed and pasted text arrives once"(tools) {
    const page = await emptyPage(tools);
    const result = await page.evaluate(async () => {
      const host = document.body.appendChild(document.createElement("div"));
      const input = [];
      const controller = await window.createTerminal({
        parent: host,
        autoFit: false,
        readOnly: false,
        size: { columns: 80, rows: 24 },
        onData: (bytes) => input.push(new TextDecoder().decode(bytes)),
      });
      const codes = { Unidentified: "", Enter: "Enter", "`": "Backquote" };
      const send = (Type, type, more) =>
        host.dispatchEvent(new Type(type, { bubbles: true, cancelable: true, ...more }));
      const key = (
        value,
        ctrlKey = false,
        keyCode = 0,
        code = codes[value] ?? `Key${value.toUpperCase()}`,
      ) => send(KeyboardEvent, "keydown", { key: value, code, keyCode, ctrlKey });
      const beforeInput = (data, inputType = "insertText", isComposing = false) =>
        send(InputEvent, "beforeinput", { data, inputType, isComposing });
      const commit = (data) => {
        key("Unidentified", false, 229);
        beforeInput(data);
      };
      const write = (text) => controller.write(new TextEncoder().encode(text));
      const taken = (event) => event.preventDefault();
      const seen = {};
      document.addEventListener("keydown", taken, { capture: true, once: true });
      key("`", true);
      document.addEventListener("keydown", taken, { capture: true, once: true });
      commit("x");
      seen.handled = input.splice(0);
      key("a");
      beforeInput("a");
      key("c", true);
      key("v", true);
      seen.controls = input.splice(0);
      key("`", true);
      seen.unhandled = input.splice(0).join("");
      key("Enter", false, 13);
      seen.enter = input.splice(0);
      for (const character of "ls abc123") commit(character);
      key("Enter", false, 13, "");
      beforeInput(null, "insertParagraph");
      seen.committed = input.splice(0).join("");
      send(CompositionEvent, "compositionstart");
      key("Unidentified", false, 229);
      beforeInput("あ", "insertCompositionText", true);
      send(CompositionEvent, "compositionend", { data: "あ" });
      beforeInput("あ");
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", "paste");
      send(ClipboardEvent, "paste", { clipboardData });
      beforeInput("paste", "insertFromPaste");
      seen.composed = input.splice(0);
      const lines = "first\nsecond\r\nthird\r";
      write("\x1b[?2004h");
      controller.terminal.paste(lines);
      seen.bracketedPaste = input.splice(0);
      commit(lines);
      beforeInput(lines);
      seen.bracketedCommit = input.splice(0);
      commit("z");
      key("Enter", false, 13, "");
      beforeInput(null, "insertParagraph");
      seen.bracketedTyping = input.splice(0);
      write("\x1b[?2004l");
      commit(lines);
      seen.plainCommit = input.splice(0);
      write("\x1b[?2004h");
      controller.setReadOnly(true);
      key("b");
      commit(lines);
      seen.readOnly = input.splice(0);
      controller.dispose();
      key("d");
      commit(lines);
      seen.disposed = input.splice(0);
      host.remove();
      return seen;
    });
    const lines = "first\nsecond\r\nthird\r";
    assert.notEqual(result.unhandled, "");
    delete result.unhandled;
    assert.deepEqual(result, {
      handled: [],
      controls: ["a", "\u0003"],
      enter: ["\r"],
      committed: "ls abc123\r",
      composed: ["あ", "paste"],
      bracketedPaste: [`\x1b[200~${lines}\x1b[201~`],
      bracketedCommit: [`\x1b[200~${lines}\x1b[201~`],
      bracketedTyping: ["z", "\r"],
      plainCommit: [lines],
      readOnly: [],
      disposed: [],
    });
    await page.close();
  },

  async "a new terminal does not show the cells of a closed one"(tools) {
    const page = await emptyPage(tools);
    const [first, blank, fresh] = await page.evaluate(async (text) => {
      const seen = [];
      const create = () => {
        const host = document.body.appendChild(document.createElement("div"));
        host.style.cssText = "width:800px;height:400px";
        const size = { columns: 80, rows: 24 };
        return window.createTerminal({ parent: host, autoFit: false, readOnly: true, size });
      };
      const look = ({ terminal }) =>
        seen.push(
          terminal.wasmTerm
            .getLine(0)
            .map((cell) => String.fromCodePoint(cell.codepoint || 32))
            .join("")
            .trim(),
        );
      const one = await create();
      one.write(new TextEncoder().encode(text));
      look(one);
      one.dispose();
      const two = await create();
      look(two);
      two.write(new TextEncoder().encode("FRESH"));
      look(two);
      two.dispose();
      return seen;
    }, "CLOSE_RESET_SENTINEL 👋🏽");
    assert.match(first, /CLOSE_RESET_SENTINEL/u);
    assert.equal(blank, "");
    assert.equal(fresh, "FRESH");
    await page.close();
  },

  ...recovery,
};

const fontStatus = (page) =>
  page.evaluate(
    () =>
      [...document.fonts].find(({ family }) => family.includes("OpenClaw Nerd Symbols"))?.status,
  );

/** A page with nothing but the emulator of the build, for checks that send events by hand. */
async function emptyPage({ context, origin, emulator, openShell }) {
  if (!emulator.url) await openShell();
  const page = await context.newPage();
  await page.goto(`${origin}/empty`);
  await page.evaluate((url) => import(url).then(() => {}), emulator.url);
  return page;
}

/** Leaves the app, so that it cannot store them again, and forgets its shells and its dock. */
async function forgetShells({ page, origin }, saved = {}) {
  await page.goto(`${origin}/empty`);
  await page.evaluate((entries) => {
    localStorage.removeItem("openclaw.terminal.panel.v1");
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith("openclaw.terminal.sessions.")) sessionStorage.removeItem(key);
    for (const [key, value] of Object.entries(entries)) sessionStorage.setItem(key, value);
  }, saved);
}

const tooLong = () =>
  new Promise((_, reject) => {
    setTimeout(() => reject(new Error("The check took more than a minute.")), 60_000).unref();
  });

export default async function run(tools) {
  const { page, context, gateway, open, origin, width, mode } = tools;
  const emulator = await observeEmulators(context, origin);
  const { headers } = await fetch(`${origin}/terminal`);
  const policy = headers.get("content-security-policy");
  await context.route(`${origin}/empty`, (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: { "Content-Security-Policy": policy },
      body: "<!doctype html><html><body></body></html>",
    }),
  );
  const openShell = async () => {
    const shells = createShells(gateway);
    await open("/terminal");
    const panel = page.locator(PAGE);
    const shell = await until("the shell of the page", () => shells.get("shell-1"));
    const list = panel.locator(".tp-session.is-current");
    if (await panel.locator(".tp-viewport--covered").count()) await list.click();
    const host = panel.locator(".tp-host");
    await host.locator("canvas").waitFor();
    return { panel, host, shell, shells };
  };
  const toggleDock = (shown) =>
    page.evaluate(
      (value) =>
        window.dispatchEvent(
          new CustomEvent("openclaw:terminal-toggle", { detail: { open: value } }),
        ),
      shown,
    );
  let last;
  const openDock = async ({ keep = false } = {}) => {
    if (!keep) last = await openShell();
    const { shells } = last;
    await toggleDock(true);
    const shell = await until("the shell of the dock", () => shells.get("shell-2"));
    const panel = page.locator(DOCK);
    const host = panel.locator(".tp-host");
    await host.locator("canvas").waitFor();
    return { panel, host, shell, shells };
  };
  const words = process.env.TERMINAL_CHECKS?.split(",");
  const failed = [];
  for (const [name, check] of Object.entries(checks)) {
    if (words && !words.some((word) => name.includes(word))) continue;
    gateway.reset();
    emulator.block = false;
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: mode });
    const undo = [];
    let failure;
    try {
      await forgetShells(tools);
      const openPage = async () => (last = await openShell());
      const after = (step) => undo.push(step);
      const given = { ...tools, emulator, openShell: openPage, openDock, toggleDock, after };
      await Promise.race([check(given), tooLong()]);
    } catch (error) {
      failure = error;
    }
    for (const step of undo) await step();
    console.log(failure ? `FAIL ${name}\n     ${failure.message.slice(0, 900)}` : `ok   ${name}`);
    if (!failure) continue;
    failed.push(name);
    await tools.shot(`failed-${Object.keys(checks).indexOf(name)}`).catch(() => {});
  }
  if (failed.length > 0) throw new Error(`${failed.length} checks failed: ${failed.join("; ")}`);
}
