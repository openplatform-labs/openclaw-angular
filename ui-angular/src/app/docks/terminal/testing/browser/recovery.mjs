// Checks of terminal.mjs for files that did not arrive, after ui/src/e2e/terminal-upload.e2e.test.ts.
import assert from "node:assert/strict";
import { requestsOf, until } from "./support.mjs";

const PRIVATE_PATH = "C:\\Users\\operator\\private\\request.log";
const ADVICE = "terminal upload staging is busy; retry after other uploads finish.";
const file = (name, text = "note") => ({
  name,
  mimeType: "application/octet-stream",
  buffer: Buffer.from(text),
});
const refused = (message) => ({ error: { code: "UNAVAILABLE", message } });
const staged = (name) => ({ result: { path: `/tmp/staged/${name}`, size: 4 } });

/** Lets the check decide when each upload ends. */
function holdUploads(gateway) {
  const waiting = [];
  gateway.answer(
    "terminal.upload",
    ({ name }) => new Promise((resolve) => waiting.push({ name, resolve })),
  );
  return async (name, answer) => {
    const upload = await until(`the upload of ${name}`, () =>
      waiting.find((item) => item.name === name),
    );
    waiting.splice(waiting.indexOf(upload), 1);
    upload.resolve(answer);
  };
}

const gone = (card) =>
  until(
    "no card",
    () => card.count(),
    (count) => count === 0,
  );

export const recovery = {
  async "a failed upload says why, and Retry sends only what is missing"(tools) {
    const { page, gateway, openDock, shot } = tools;
    const { panel, shell } = await openDock();
    const finish = holdUploads(gateway);
    const card = panel.locator(".tp-upload-card");
    const progress = card.getByRole("progressbar");
    const picker = panel.locator("input.tp-file-input");
    const terminal = await panel.locator(".tp-viewport").boundingBox();

    await picker.setInputFiles([file("sample file.pdf"), file("notes-1.txt")]);
    await card.getByText("Uploading 1 of 2").waitFor();
    assert.equal(await card.getAttribute("role"), "status");
    assert.equal(await progress.getAttribute("aria-valuenow"), "0");
    assert.equal(await progress.getAttribute("aria-valuemax"), "2");
    await finish("sample file.pdf", staged("sample file.pdf"));
    await card.getByText("Uploading 2 of 2").waitFor();
    assert.equal(await progress.getAttribute("aria-valuenow"), "1");
    const track = await progress.boundingBox();
    const half = track.x + track.width / 2;
    await until(
      "half of the bar",
      () =>
        progress
          .locator(".tp-upload-progress__fill")
          .evaluate((element) => element.getBoundingClientRect().right),
      (right) => Math.abs(right - half) < 1,
    );
    await shot("uploading");

    const secret = "synthetic-terminal-secret-value";
    await finish("notes-1.txt", refused(`${ADVICE} Diagnostic: ${PRIVATE_PATH}; token=${secret}`));
    await card.getByText("Couldn’t finish adding files to the terminal.").waitFor();
    assert.equal(await card.getAttribute("role"), "alert");
    const reason = await card.locator(".tp-upload-card__error").textContent();
    assert.ok(reason.includes(ADVICE) && reason.includes(PRIVATE_PATH), reason);
    assert.ok(!reason.includes(secret), "the secret is not shown");
    assert.equal(shell.input(), "", "nothing is typed before all files are there");
    assert.deepEqual(await panel.locator(".tp-viewport").boundingBox(), terminal);
    const [whole, box] = [await panel.locator(".tp").boundingBox(), await card.boundingBox()];
    assert.ok(box.x >= whole.x && box.x + box.width <= whole.x + whole.width);
    assert.ok(box.y >= whole.y, "the card stays in the terminal");
    await shot("upload-failed");

    await card.getByRole("button", { name: "Retry", exact: true }).focus();
    await page.keyboard.press("Enter");
    await finish("notes-1.txt", staged("notes-1.txt"));
    await until("paths", shell.input, (text) => text.includes("notes-1.txt"));
    assert.ok(shell.input().includes("'/tmp/staged/sample file.pdf'"));
    assert.doesNotMatch(shell.input(), /[\r\n]/u);
    assert.deepEqual(
      requestsOf(gateway, "terminal.upload").map(({ name }) => name),
      ["sample file.pdf", "notes-1.txt", "notes-1.txt"],
    );
    await gone(card);
  },

  async "the paths of the files that arrived can be typed without the others"(tools) {
    const { page, gateway, openDock } = tools;
    const { panel, shell } = await openDock();
    const finish = holdUploads(gateway);
    const card = panel.locator(".tp-upload-card");
    const picker = panel.locator("input.tp-file-input");
    await picker.setInputFiles([file("sample file.pdf"), file("blocked.zip")]);
    await finish("sample file.pdf", staged("sample file.pdf"));
    await finish("blocked.zip", refused("Terminal upload staging is full."));
    const insert = card.getByRole("button", { name: "Insert uploaded paths", exact: true });
    await insert.waitFor();
    assert.equal(shell.input(), "");
    await insert.focus();
    await page.keyboard.press("Enter");
    await until("path", shell.input);
    await gone(card);
    assert.equal(shell.input().trim(), "'/tmp/staged/sample file.pdf'");
    assert.equal(requestsOf(gateway, "terminal.upload").length, 2);
  },

  async "a connection that is lost during an upload does not type half of it"(tools) {
    const { gateway, openDock, expectProblems } = tools;
    expectProblems(/WebSocket connection to/u);
    const { panel, shell } = await openDock();
    const finish = holdUploads(gateway);
    const card = panel.locator(".tp-upload-card");
    await panel.locator("input.tp-file-input").setInputFiles([file("one.txt"), file("two.txt")]);
    await finish("one.txt", staged("one.txt"));
    await card.getByText("Uploading 2 of 2").waitFor();
    gateway.drop();
    await card.getByText("Couldn’t finish adding files to the terminal.").waitFor();
    const retry = card.getByRole("button", { name: "Retry", exact: true });
    await until("Retry waits for the connection", () => retry.isDisabled());
    gateway.restore();
    await until("Retry", () => retry.isEnabled(), Boolean, 20_000);
    assert.equal(shell.input(), "");
    const before = requestsOf(gateway, "terminal.upload").length;
    await finish("two.txt", staged("two.txt")); // The answer for the lost connection.
    await retry.click();
    await finish("two.txt", staged("two.txt"));
    await until("paths", shell.input, (text) => /one\.txt.*two\.txt/u.test(text));
    assert.equal(requestsOf(gateway, "terminal.upload").length, before + 1);
    await gone(card);
  },

  async "reduced motion stops the bar of an upload"(tools) {
    const { page, gateway, openDock } = tools;
    await page.emulateMedia({ reducedMotion: "reduce" });
    tools.after(() => page.emulateMedia({ reducedMotion: null }));
    const { panel } = await openDock();
    const finish = holdUploads(gateway);
    await panel.locator("input.tp-file-input").setInputFiles(file("slow.txt"));
    const card = panel.locator(".tp-upload-card");
    await card.getByText("Uploading 1 of 1").waitFor();
    const moving = () =>
      card.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter(({ playState }) => playState === "running").length,
      );
    assert.equal(await moving(), 0);
    await page.emulateMedia({ reducedMotion: null });
    await until("the bar moves again", moving);
    await finish("slow.txt", staged("slow.txt"));
    await gone(card);
  },
};
