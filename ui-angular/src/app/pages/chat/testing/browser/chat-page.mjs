// The chat page in the built app, in Chromium, against the mock gateway:
//   node mock/screens.mjs chat <output folder> --path /chat/main/project-grouping \
//     --script src/app/pages/chat/testing/browser/chat-page.mjs
// CHAT_CHECKS=send,question runs only the checks with these words.
import assert from "node:assert/strict";
import {
  ADDRESS,
  HISTORY,
  LATE_RESIZE,
  message,
  runChecks,
  SESSION,
  start,
  until,
} from "./support.mjs";

const OTHER_ADDRESS = "/chat/main/sidebar-zones";
const FOCUS = "?__openclawComposerFocus=1";

const checks = {
  async "opens a session with its history, and focuses the composer when asked to"(tools) {
    const { page, open, openChat, shot } = tools;
    const { pane, field } = await openChat();
    await pane.getByText("Two files changed:", { exact: false }).waitFor();
    assert.equal(await page.locator("openclaw-chat-pane").count(), 1);
    await shot("open");
    await open(`${ADDRESS}${FOCUS}`);
    await until("the focus of the composer", () =>
      field.evaluate((element) => element === document.activeElement),
    );
    assert.ok(!page.url().includes("ComposerFocus"), "the address does not keep the request");
  },

  async "sends, streams and finishes a turn"({ openChat, shot }) {
    const { pane, field, sent, write, finish } = await openChat();
    await field.fill("Summarize both files");
    await pane.getByRole("button", { name: "Send message" }).click();
    const [request] = await until(
      "the request",
      () => sent("chat.send"),
      (list) => list.length === 1,
    );
    assert.equal(request.params.message, "Summarize both files");
    assert.equal(request.params.sessionKey, SESSION);
    const runId = request.params.idempotencyKey;
    assert.equal(await field.inputValue(), "");
    await pane.locator(".chat-bubble", { hasText: "Summarize both files" }).waitFor();
    await shot("sent");
    write(runId, "Reading `notes.md` first.");
    await pane.locator(".chat-bubble", { hasText: "Reading notes.md first." }).waitFor();
    await pane.getByRole("button", { name: /^Stop/u }).waitFor();
    await shot("streaming");
    finish(runId, "Both files describe the release.");
    await pane.locator(".chat-bubble", { hasText: "Both files describe the release." }).waitFor();
    await until(
      "no more stop button",
      () => pane.getByRole("button", { name: /^Stop/u }).count(),
      (count) => count === 0,
    );
    assert.equal(sent("chat.send").length, 1);
    assert.equal(
      await pane.locator(".chat-bubble", { hasText: "Summarize both files" }).count(),
      1,
    );
  },

  async "stops a run"({ openChat, shot }) {
    const { pane, field, sent, write, gateway } = await openChat();
    await field.fill("Count to a million");
    await field.press("Enter");
    const [request] = await until(
      "the request",
      () => sent("chat.send"),
      (list) => list.length === 1,
    );
    const runId = request.params.idempotencyKey;
    write(runId, "1, 2, 3");
    await pane.locator(".chat-bubble", { hasText: "1, 2, 3" }).waitFor();
    await pane.getByRole("button", { name: /^Stop/u }).click();
    const [stop] = await until(
      "the request to stop",
      () => sent("sessions.abort"),
      (list) => list.length > 0,
    );
    assert.equal(stop.params.key, SESSION);
    gateway.emit("chat", { runId, sessionKey: SESSION, state: "aborted" });
    await until(
      "no more stop button",
      () => pane.getByRole("button", { name: /^Stop/u }).count(),
      (count) => count === 0,
    );
    await shot("stopped");
  },

  async "says why a message was not sent, and keeps it"({ openChat, gateway, shot }) {
    const { pane, field, sent } = await openChat();
    gateway.answer("chat.send", {
      error: { code: "INVALID_REQUEST", message: "The model refused this message" },
    });
    await field.fill("Will this work?");
    await field.press("Enter");
    await until("the request", () => sent("chat.send").length);
    const row = pane.locator(".chat-group", { hasText: "Will this work?" });
    await row.getByText("Not sent").waitFor();
    await shot("send-failed");
    gateway.answer("chat.send", start);
    await row.getByRole("button", { name: /retry/iu }).click();
    await until("the second try", () => sent("chat.send").length === 2);
    await until(
      "no more failure",
      () => row.getByText("Not sent").count(),
      (count) => count === 0,
    );
  },

  async "switches the session and keeps the draft of each"({ page, openChat, open }) {
    const { field } = await openChat();
    await field.fill("A draft for the first session");
    await open(OTHER_ADDRESS);
    const visible = page.locator(".chat-pane-cache__pane--visible");
    const shown = visible.locator("textarea");
    await until("an empty composer", async () => (await shown.inputValue()) === "");
    await open(ADDRESS);
    await until(
      "the draft",
      async () => shown.inputValue(),
      (text) => text === "A draft for the first session",
    );
    await shown.fill("");
  },

  /** Port of "remeasures a populated composer" in ui/src/e2e/chat-responsive.e2e.test.ts. */
  async "fits the message into a page that changes its width, without a layout loop"(tools) {
    const { page, openChat } = tools;
    const { width, height } = page.viewportSize();
    // Away from the composer, which would load the handle for its width.
    await page.mouse.move(2, 2);
    await page.setViewportSize({ width: 900, height });
    const { field } = await openChat();
    await field.fill(
      "Resize this populated draft across a narrow pane so its wrapped lines change height without waiting for another input event. ",
    );
    const loops = [];
    const listen = (entry) => {
      if (LATE_RESIZE.test(entry.text())) loops.push(entry.text());
    };
    page.on("console", listen);
    const heightOf = async () => (await field.boundingBox())?.height ?? 0;
    await page.waitForTimeout(300);
    const wide = await heightOf();
    await page.setViewportSize({ width: 430, height });
    const narrow = await until("a higher field", heightOf, (value) => value > wide + 1);
    await page.setViewportSize({ width: 900, height });
    await until("the height from before", heightOf, (value) => value < narrow - 1);
    page.off("console", listen);
    assert.deepEqual(loops, []);
    await field.fill("");
    await page.setViewportSize({ width, height });
  },

  async "allows a command"({ openChat, gateway, shot }) {
    const { pane, sent } = await openChat();
    const id = `approval-${Date.now()}`;
    gateway.answer("exec.approval.resolve", { result: { ok: true } });
    gateway.emit("exec.approval.requested", {
      id,
      createdAtMs: Date.now(),
      expiresAtMs: Date.now() + 60_000,
      request: { command: "pnpm build --filter docs", agentId: "main", sessionKey: SESSION },
    });
    const card = pane.locator(`[data-approval-id="${id}"]`);
    await card.getByText("pnpm build --filter docs").waitFor();
    await shot("approval");
    await card.getByRole("button", { name: /Allow once/u }).click();
    const [request] = await until(
      "the decision",
      () => [...sent("exec.approval.resolve"), ...sent("approval.resolve")],
      (list) => list.length === 1,
    );
    assert.equal(request.params.id, id);
    assert.equal(request.params.decision, "allow-once");
    gateway.emit("exec.approval.resolved", { id, decision: "allow-once" });
    await card.waitFor({ state: "detached" });
  },

  async "answers a question"({ openChat, shot }) {
    const title = "Which audience should the summary address?";
    const { pane, sent } = await openChat([
      ...HISTORY,
      message(3, "assistant", `${title}\n\n1. Engineers\n2. Everyone`, {
        runId: "question-run",
        openclawAsyncDelivery: {
          itemId: `audience-${Date.now()}`,
          questions: [{ title, options: ["Engineers", "Everyone"] }],
        },
      }),
    ]);
    const dock = pane.locator(".agent-chat__question-dock .chat-question-panel");
    await dock.getByText(title).waitFor();
    await shot("question");
    await dock.getByText("Everyone", { exact: true }).click();
    const submit = dock.getByRole("button", { name: /^(Submit|Send|Done)/u });
    if (await submit.count()) await submit.first().click();
    const answer = await until("the answer", () =>
      sent("chat.send").find(({ params }) => params.message.includes("Everyone")),
    );
    assert.equal(answer.params.sessionKey, SESSION);
    await dock.waitFor({ state: "detached" });
  },

  async "attaches a file and sends it"({ openChat, shot }) {
    const { pane, field, sent } = await openChat();
    await pane
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: "Report.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("All green."),
      });
    await pane
      .locator(".agent-chat__input")
      .getByText("Report", { exact: false })
      .first()
      .waitFor();
    await shot("attached");
    await field.fill("Read this");
    await pane.getByRole("button", { name: "Send message" }).click();
    const [request] = await until(
      "the request",
      () => sent("chat.send"),
      (list) => list.length === 1,
    );
    assert.equal(request.params.attachments.length, 1);
    assert.equal(request.params.attachments[0].fileName, "Report.txt");
    assert.equal(
      Buffer.from(request.params.attachments[0].content, "base64").toString(),
      "All green.",
    );
  },

  async "shows the details and the files"({ page, openChat, shot, phone }) {
    const { pane } = await openChat();
    if (phone) {
      await pane
        .getByRole("button", { name: /details|panels/iu })
        .first()
        .click();
      await pane.locator(".chat-mobile-host").first().waitFor();
      await page.waitForTimeout(500);
      await shot("phone-sheet");
      await page.keyboard.press("Escape");
      return;
    }
    const details = pane.getByRole("button", { name: "Details", exact: true });
    await details.click();
    await page.waitForTimeout(700);
    await shot("details");
    await details.click();
    await pane.getByRole("button", { name: "Panels", exact: true }).click();
    await page.waitForTimeout(1000);
    await shot("panels");
  },

  async "waits for the connection and goes on"({ openChat, gateway, shot, expectProblems }) {
    expectProblems(/WebSocket|ERR_|net::/u);
    const { pane, field, sent } = await openChat();
    gateway.drop();
    await field.fill("Written while offline");
    await field.press("Enter");
    await shot("offline");
    assert.equal(sent("chat.send").length, 0);
    gateway.restore();
    const [request] = await until(
      "the message after the connection is back",
      () => sent("chat.send"),
      (list) => list.length > 0,
      40_000,
    );
    assert.equal(request.params.message, "Written while offline");
    await pane.getByText("Two files changed:", { exact: false }).waitFor();
    assert.equal(sent("chat.send").length, 1);
  },
};

export default async function chatPage(tools) {
  // The mock has no icon for the project; the folder is shown instead.
  tools.expectProblems(/workspace-icon/u);
  tools.expectProblems(LATE_RESIZE);
  await runChecks(checks, tools);
}
