// The terminal page in the built app, in Chromium, with the real emulator and the mock gateway:
//   node mock/screens.mjs terminal <output folder> --path /terminal \
//     --script src/app/docks/terminal/testing/views/page.mjs
import assert from "node:assert/strict";
import { createShells, observeEmulators, requestsOf, stateOf, until } from "../browser/support.mjs";
import { OUTPUT } from "./output.mjs";

export default async function run(tools) {
  const { page, context, gateway, open, origin, shot, width, expectProblems } = tools;
  const phone = width === 400;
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

  const panel = page.locator("openclaw-terminal-page openclaw-terminal-panel");
  const button = (name) => panel.getByRole("button", { name, exact: true });
  const shell = await until("the shell of the page", () => shells.get("shell-2"));
  const opened = requestsOf(gateway, "terminal.open").length;
  const covered = panel.locator(".tp-viewport--covered");
  if (await covered.count()) await panel.locator(".tp-session.is-current").click();
  const host = panel.locator(".tp-host");
  await host.locator("canvas").waitFor();
  shell.write(OUTPUT);
  await until(
    "output",
    () => stateOf(host),
    ({ text }) => text.includes("45 passed"),
  );
  await shot("terminal");
  const box = () => panel.locator(".tp-viewport").boundingBox();
  const idle = await box();
  const bottom = await panel.locator("app-terminal-composer").boundingBox();
  assert.ok(bottom.y + bottom.height <= 900, "the input stays in the window");

  await button("Terminal sessions").click();
  await panel.locator(".tp-session").nth(1).waitFor();
  assert.equal(await covered.getAttribute("inert"), "", "nothing behind the list takes the focus");
  await shot("sessions");
  if (phone) await button("Back").click();
  else await panel.locator(".tp-session.is-current").click();
  await covered.waitFor({ state: "detached" });

  const input = panel.locator("app-terminal-composer input");
  await input.click();
  await page.keyboard.type("ls -la");
  await page.keyboard.press("Enter");
  await until("the command", shell.input, (text) => text.endsWith("ls -la\r"));

  gateway.answer("terminal.upload", { pending: true });
  await panel.locator('input[type="file"]').setInputFiles([
    { name: "notes-1.txt", mimeType: "text/plain", buffer: Buffer.from("x") },
    { name: "notes-2.txt", mimeType: "text/plain", buffer: Buffer.from("y") },
  ]);
  const card = panel.locator(".tp-upload-card");
  await card.waitFor();
  await shot("uploading");
  assert.deepEqual(await box(), idle, "an upload moves nothing");
  await card.getByRole("button", { name: "Cancel" }).click();
  await card.waitFor({ state: "detached" });

  gateway.answer("terminal.upload", ({ name }) => ({ result: { path: `/tmp/${name}` } }));
  await panel
    .locator('input[type="file"]')
    .setInputFiles({ name: "notes-1.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  if (await panel.locator("app-dock-panel.tp--mobile").count())
    await until(
      "the path",
      () => input.inputValue(),
      (text) => text === "/tmp/notes-1.txt",
    );
  else await panel.locator(".tp-attachment").waitFor();
  await shot("attached");

  expectProblems(/WebSocket|ERR_|Failed to load|502/u);
  gateway.drop();
  await panel.getByRole("status").filter({ hasText: "Terminal input is paused." }).waitFor();
  await shot("paused");
  gateway.restore();
  await panel
    .getByRole("status")
    .filter({ hasText: "Terminal input is paused." })
    .waitFor({ state: "detached", timeout: 30_000 });
  await until("the shell again", () =>
    panel.evaluate((element) => element.hostedTabs[0]?.className === "is-live"),
  );
  assert.equal(requestsOf(gateway, "terminal.open").length, opened, "the shell is kept");
  assert.deepEqual([...shells.all.keys()], ["build", "shell-2"]);

  shells.get("shell-2").exit(1);
  await panel.getByText("exited (1)").waitFor();
  await shot("ended");

  gateway.configure({ terminalEnabled: false });
  await open("/terminal");
  await page.getByText("The terminal is unavailable.").waitFor();
  assert.equal(await panel.isVisible(), false);
  await shot("unavailable");
  await page.locator("openclaw-terminal-page cds-button").click();
  await page.waitForURL(/\/new/u);
}
