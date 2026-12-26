// A conversation on the real gateway with the fake model of this folder: a new session, streaming,
// stopping, a failure of the model, a command that needs approval, an attachment, and what the
// session menu does. Every width and mode uses a session of its own.
//   node docker/testing/chat.mjs --out <folder> [options of browser.mjs]
import assert from "node:assert/strict";
import { answerBelow, options, run, until } from "./browser.mjs";

/** The address of the session of this width and mode, once it exists. */
const addresses = new Map();

const paneOf = (page) => page.locator(".chat-pane-cache__pane--visible");
const bubble = (pane, text) => pane.locator(".chat-bubble", { hasText: text }).last();
const stopButton = (pane) => pane.getByRole("button", { name: /^Stop/u });
const gone = (locator) =>
  until(
    "its end",
    () => locator.count(),
    (count) => count === 0,
  );

async function openChat({ page, open, width, mode }) {
  const address = addresses.get(`${width} ${mode}`);
  assert.ok(address, "the first check creates the session");
  if (new URL(page.url()).pathname !== address) await open(address);
  const pane = paneOf(page);
  const field = pane.locator("textarea").first();
  await field.waitFor();
  return { pane, field };
}

async function send(field, text) {
  await field.fill(text);
  await field.press("Enter");
}

const checks = {
  async "starts a session on /new"({ page, open, shot, requests, width, mode }) {
    await open("/new");
    const field = page.locator("main textarea").first();
    await field.waitFor();
    await shot("new");
    await field.fill(`Hello from ${width} ${mode}`);
    await field.press("Enter");
    await until(
      "the address of the session",
      () => new URL(page.url()).pathname,
      (path) => /^\/chat\/./u.test(path),
    );
    const pane = paneOf(page);
    await bubble(pane, `You said: Hello from ${width} ${mode}`).waitFor();
    await gone(stopButton(pane));
    addresses.set(`${width} ${mode}`, new URL(page.url()).pathname);
    await shot("new-answered");
    assert.equal(requests.filter(({ method }) => method === "sessions.create").length, 1);
  },

  async "sends, streams and keeps the answer"(tools) {
    const { page, shot } = tools;
    const { pane, field } = await openChat(tools);
    await send(field, "show markdown please");
    await pane.locator(".chat-bubble table").last().waitFor();
    await gone(stopButton(pane));
    await shot("markdown");
    await page.reload();
    await paneOf(page).locator(".chat-bubble table").last().waitFor();
    assert.equal(
      await paneOf(page).locator(".chat-bubble", { hasText: "show markdown please" }).count(),
      1,
    );
  },

  async "stops a run"(tools) {
    const { shot } = tools;
    const { pane, field } = await openChat(tools);
    await send(field, "count slowly");
    await bubble(pane, "4 5 6").waitFor();
    await shot("streaming");
    await stopButton(pane).first().click();
    await gone(stopButton(pane));
    const text = await bubble(pane, "4 5 6").innerText();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(
      await bubble(pane, "4 5 6").innerText(),
      text,
      "nothing is written after the stop",
    );
    await shot("stopped");
  },

  async "waits for a slow model"(tools) {
    const { pane, field } = await openChat(tools);
    await send(field, "think first");
    await stopButton(pane).first().waitFor();
    await tools.shot("waiting");
    await bubble(pane, "That took a moment").waitFor({ timeout: 25_000 });
    await gone(stopButton(pane));
  },

  async "tells that the model failed, and goes on"(tools) {
    const { pane, field } = await openChat(tools);
    await send(field, "break the model");
    await pane.getByText("Request not accepted").last().waitFor();
    await gone(stopButton(pane));
    await tools.shot("model-error");
    await send(field, "still there?");
    await bubble(pane, "You said: still there?").waitFor();
    await gone(stopButton(pane));
  },

  async "asks before a command runs, and shows its output"(tools) {
    const { pane, field } = await openChat(tools);
    await send(field, "run `printf %s from the shell`");
    const card = pane.locator("[data-approval-id]").first();
    await card.waitFor({ timeout: 25_000 });
    await tools.shot("approval");
    await card.getByRole("button", { name: /Allow once/u }).click();
    await bubble(pane, "The command returned: fromtheshell").waitFor({ timeout: 25_000 });
    await gone(card);
    await gone(stopButton(pane));
    await tools.shot("approved");
  },

  async "denies a command"(tools) {
    const { pane, field } = await openChat(tools);
    await send(field, "run `touch /tmp/never`");
    const card = pane.locator("[data-approval-id]").first();
    await card.waitFor({ timeout: 25_000 });
    await card.getByRole("button", { name: "Deny" }).first().click();
    await gone(card);
    await gone(stopButton(pane));
    await tools.shot("denied");
  },

  async "attaches a file and a picture"(tools) {
    const { page, requests } = tools;
    const { pane, field } = await openChat(tools);
    const picture = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC",
      "base64",
    );
    await pane
      .locator('input[type="file"]')
      .first()
      .setInputFiles([
        { name: "Report.txt", mimeType: "text/plain", buffer: Buffer.from("All green.") },
        { name: "red.png", mimeType: "image/png", buffer: picture },
      ]);
    await pane.locator(".agent-chat__input").getByText("Report").first().waitFor();
    await tools.shot("attached");
    requests.length = 0;
    await send(field, "look at these");
    const sent = await until("the request", () =>
      requests.find(({ method }) => method === "chat.send"),
    );
    await answerBelow(pane, "look at these");
    await gone(stopButton(pane));
    assert.equal(sent.params.attachments.length, 2);
    await page.reload();
    const shown = paneOf(page).locator(".chat-group", { hasText: "look at these" }).last();
    await shown.getByText("Report").first().waitFor();
    // From another origin, the gateway refuses these files to the original UI as well.
    if (options.static) return;
    await until("the picture", () =>
      shown
        .locator("img")
        .evaluateAll((images) => images.some(({ naturalWidth }) => naturalWidth === 8)),
    );
    await tools.shot("attachments-sent");
  },
};

// A card above the composer resizes the transcript after its turn. The browser tells the observer a
// frame later, and Angular prints that. See LATE_RESIZE in src/app/pages/chat/testing/browser.
await run(checks, { shared: true, allowed: [/ResizeObserver loop completed/u] });
