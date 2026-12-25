// The window of /focus/terminal in the built app, in Chromium, against the mock gateway:
//   node mock/screens.mjs focus <output folder> --path /activity \
//     --script src/app/docks/terminal/testing/browser/focus.mjs
// After ui/src/e2e/terminal-embedded.e2e.test.ts and terminal-upload.e2e.test.ts.
import assert from "node:assert/strict";
import { createShells, observeEmulators, requestsOf, stateOf, until } from "./support.mjs";

export default async function run(tools) {
  const { page, context, gateway, origin, open, shot, width, expectProblems } = tools;
  await observeEmulators(context, origin);
  const panel = page.locator("openclaw-terminal-panel");
  const back = page.getByRole("button", { name: "Back", exact: true });

  gateway.configure({ terminalEnabled: false });
  await open("/activity");
  await page.goto(`${origin}/?view=terminal`);
  await page.waitForURL(`${origin}/focus/terminal`);
  await page.getByText("The terminal is unavailable.", { exact: true }).waitFor();
  assert.equal(await page.locator("app-shell").count(), 0);
  assert.equal(await panel.locator("canvas").count(), 0);
  await shot("unavailable");
  await back.focus();
  await page.keyboard.press("Enter");
  await page.waitForURL(`${origin}/activity`);

  gateway.reset();
  gateway.configure({ terminalEnabled: true });
  const shells = createShells(gateway);
  // A terminal that another program has opened: the name of its shell says nothing about quoting.
  const title = "claude --resume 12345678…";
  gateway.answer("terminal.open", () => {
    const shell = shells.add("focused", { shell: title, title });
    shell.attached = true;
    return { result: { ...shell.info, confined: false } };
  });
  await page.goto(`${origin}/focus/terminal`);
  const shell = await until("the shell", () => shells.get("focused"));
  const host = panel.locator(".tp-host");
  await host.locator("canvas").waitFor();
  assert.equal(await page.locator("app-shell").count(), 0, "only the terminal is there");
  assert.equal(await back.count(), 0);
  shell.write("ready\r\n$ ");
  await until(
    "output",
    () => stateOf(host),
    ({ text }) => text.startsWith("ready"),
  );
  const box = await panel.locator(".tp").boundingBox();
  assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, width, 900]);
  const { cols, rows } = requestsOf(gateway, "terminal.open")[0];
  assert.ok(cols > 20 && rows > 10, `${cols} × ${rows}`);
  await shot("terminal");
  await host.locator("canvas").click();
  await page.keyboard.type("ls");
  await until("input", shell.input, (text) => text === "ls");

  gateway.answer("terminal.upload", ({ name }) => ({
    result: { path: `/tmp/staged/${name}`, size: 4, uploadPathStyle: "native" },
  }));
  await panel.locator("input.tp-file-input").setInputFiles({
    name: "reviewer's notes.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF"),
  });
  await until("the path", shell.input, (text) => text.includes("notes.pdf"));
  assert.ok(shell.input().includes('"/tmp/staged/reviewer\'s notes.pdf"'), shell.input());

  expectProblems(/WebSocket connection to/u);
  gateway.drop();
  await until("a lost connection", () => gateway.requests.length > 0);
  await page.waitForTimeout(500);
  assert.match((await stateOf(host)).text, /^ready/u, "the output stays");
  gateway.restore();
  await until(
    "the same shell",
    () => requestsOf(gateway, "terminal.attach").length,
    Boolean,
    20_000,
  );
  assert.equal(requestsOf(gateway, "terminal.open").length, 1);
  await until(
    "output",
    () => stateOf(host),
    ({ text }) => text.startsWith("ready"),
  );

  const close = panel.locator(".tabstrip-tab__close");
  if (await close.count()) {
    assert.match(await close.getAttribute("aria-label"), /^Close terminal session: /u);
    const [button, tab] = [await close.boundingBox(), await panel.getByRole("tab").boundingBox()];
    assert.ok(button.width >= 28 && button.height >= 28, JSON.stringify(button));
    assert.ok(Math.abs(button.y + button.height / 2 - (tab.y + tab.height / 2)) <= 1);
  }
}
