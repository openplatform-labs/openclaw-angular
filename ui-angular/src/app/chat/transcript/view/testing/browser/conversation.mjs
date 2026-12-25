// Works with the messages, tool rows, pictures, comments and panels of the running chat page, with
// keyboard and pointer:
//   node mock/screens.mjs chat <output folder> --path /chat/main/project-grouping \
//     --script src/app/chat/transcript/view/testing/browser/conversation.mjs
// CHAT_CHECKS=picture,comment runs only the checks with these words.
import assert from "node:assert/strict";
import {
  LATE_RESIZE,
  message,
  runChecks,
  until,
} from "../../../../../pages/chat/testing/browser/support.mjs";

const PICTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const withContent = (seq, role, content, more) => ({ ...message(seq, role, "", more), content });
const HISTORY = [
  message(1, "user", "Fix the slow tests"),
  withContent(
    2,
    "assistant",
    [
      { type: "text", text: "I change one file." },
      {
        type: "toolCall",
        id: "edit-1",
        name: "edit",
        arguments: { path: "src/Notes.ts", oldText: "= 1;", newText: "= 2;" },
      },
    ],
    { stopReason: "toolUse" },
  ),
  message(3, "toolResult", "Successfully replaced text in src/Notes.ts.", {
    toolCallId: "edit-1",
    toolName: "edit",
    details: { diff: "-1 export const session = 1;\n+1 export const session = 2;" },
  }),
  withContent(4, "user", [
    { type: "text", text: "Is this the right picture?" },
    { type: "image", url: PICTURE, alt: "First picture", width: 320, height: 200 },
  ]),
  message(5, "assistant", "The left one has the old colours and", {
    openclawAbort: { aborted: true, origin: "rpc", runId: "stopped" },
    stopReason: "stop",
  }),
];

/** The element with the focus, by its name. */
const focused = (page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    return element === document.body
      ? "nothing"
      : (element.getAttribute("aria-label") ?? element.textContent.trim());
  });
const focusIs = (page, name) =>
  until(
    `the focus on ${name}`,
    () => focused(page),
    (now) => now === name,
  );

const checks = {
  async "opens a tool row and its tabs with the keyboard"({ page, openChat, shot }) {
    const { pane } = await openChat(HISTORY);
    const toggle = pane.getByRole("button", { name: "Edited Notes.ts", exact: true });
    await toggle.focus();
    await page.keyboard.press("Enter");
    const figure = pane.getByRole("figure", { name: "File changes" });
    await figure.waitFor();
    await focusIs(page, "Edited Notes.ts");
    await pane.getByRole("tab", { name: "Diff" }).focus();
    await page.keyboard.press("ArrowRight");
    await figure.waitFor({ state: "hidden" });
    await focusIs(page, "Raw");
    await shot("tool-row");
  },

  async "opens a picture, and gives the focus back"({ page, openChat }) {
    const { pane } = await openChat(HISTORY);
    await pane.getByRole("button", { name: "Open image First picture" }).focus();
    await page.keyboard.press("Enter");
    const close = page.getByRole("button", { name: "Close image preview" });
    await close.waitFor();
    await page.keyboard.press("Escape");
    await close.waitFor({ state: "detached" });
    await focusIs(page, "Open image First picture");
  },

  async "says small below its text that an answer was cut off"({ openChat }) {
    const { pane } = await openChat(HISTORY);
    const recap = pane.locator(".chat-turn-recap");
    assert.equal((await recap.textContent()).trim(), "Interrupted");
    const [own, text] = await recap.evaluate((element) => [
      getComputedStyle(element).color,
      getComputedStyle(element.closest(".chat-bubble")).color,
    ]);
    assert.notEqual(own, text);
  },

  async "comments on selected words, and sends them with the question"(tools) {
    const { page, openChat, shot } = tools;
    const { pane, field, sent } = await openChat(HISTORY);
    const words = pane.getByText("The left one has", { exact: false }).last();
    const { x, y, height } = await words.boundingBox();
    await page.mouse.move(x + 1, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + 90, y + height / 2, { steps: 6 });
    await page.mouse.up();
    const selected = await page.evaluate(() => getSelection().toString().trim());
    await page.getByRole("button", { name: "Add to chat" }).click();
    await page.getByPlaceholder("Add an optional comment…").waitFor();
    await page.keyboard.type("Which one?");
    await shot("comment");
    await page.keyboard.press("Enter");
    await pane.getByRole("button", { name: "Edit comment 1" }).waitFor();
    await field.focus();
    await page.keyboard.press("Enter");
    const [request] = await until(
      "the request",
      () => sent("chat.send"),
      (list) => list.length === 1,
    );
    assert.ok(selected.length > 3, selected);
    assert.equal(request.params.message, `> ${selected}\n\nWhich one?`);
  },

  async "keeps the focus in the panels while tabs open"({ page, openChat, shot }) {
    const { pane } = await openChat(HISTORY);
    await pane
      .getByRole("button", { name: "Panels", exact: true })
      .or(page.getByRole("button", { name: "Panels", exact: true }))
      .first()
      .click();
    const option = (name) => page.locator(".side-panel button", { hasText: name }).last();
    await option("Review").focus();
    await page.keyboard.press("Enter");
    await focusIs(page, "Review");
    const add = page.locator(".tabstrip-new").first();
    await add.focus();
    await page.keyboard.press("Enter");
    await option("Files").waitFor();
    assert.notEqual(await focused(page), "nothing");
    await option("Files").focus();
    await page.keyboard.press("Enter");
    await focusIs(page, "Files");
    await shot("panels");
  },
};

export default async function conversation(tools) {
  // The mock has no icon for the workspace.
  tools.expectProblems(/workspace-icon/u);
  tools.expectProblems(LATE_RESIZE);
  await runChecks(checks, tools);
}
