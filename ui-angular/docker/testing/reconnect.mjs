// The gateway restarts while a chat is open. The page tells it, comes back by itself, and keeps the
// conversation and the draft. This restarts the container.
//   node docker/testing/reconnect.mjs --out <folder> [options of browser.mjs]
import assert from "node:assert/strict";
import { restart } from "./gateway.mjs";
import { answerBelow, run, until } from "./browser.mjs";

const paneOf = (page) => page.locator(".chat-pane-cache__pane--visible");

const checks = {
  async "a restart while a chat is open"(tools) {
    const { page, open, shot, requests, expectProblems } = tools;
    expectProblems(/WebSocket connection to|^failed: |net::ERR_|^50[234] /u);
    // Requests that were on their way when the gateway stopped.
    expectProblems(/^refused: \S+: (?:UNAVAILABLE|.*retry after session storage is ready)/u);
    await open("/new");
    const first = page.locator("main textarea").first();
    await first.fill("before the restart");
    await first.press("Enter");
    const pane = paneOf(page);
    await pane.locator(".chat-bubble", { hasText: "You said: before" }).first().waitFor();
    // The gateway has kept the turn once its run is over.
    await until(
      "the end of the run",
      () =>
        pane
          .locator(".chat-bubble.streaming")
          .or(pane.getByRole("button", { name: /^Stop/u }))
          .count(),
      (count) => count === 0,
    );
    const field = pane.locator("textarea").first();
    await field.fill("after the restart");
    requests.length = 0;
    const back = restart();
    await shot("restarting");
    await back;
    await until(
      "a new connection",
      () => requests.find(({ method, answer }) => method === "connect" && answer?.payload),
      Boolean,
      60_000,
    );
    assert.equal(await field.inputValue(), "after the restart", "the draft stays");
    await until("the send button", async () => {
      await field.press("Enter");
      return (await field.inputValue()) === "";
    });
    const sent = await until("the answer to chat.send", () =>
      requests.find(({ method, answer }) => method === "chat.send" && answer),
    );
    assert.ok(!sent.answer.error, JSON.stringify(sent.answer.error));
    await pane
      .locator(".chat-bubble", { hasText: "You said: after" })
      .first()
      .waitFor({ timeout: 30_000 });
    assert.equal(await pane.locator(".chat-bubble", { hasText: "You said: before" }).count(), 1);
    assert.equal(await page.locator("#login-gate-credential").count(), 0, "still signed in");
    await shot("reconnected");
  },

  async "a restart while an answer is written"(tools) {
    const { page, open, shot, requests, expectProblems } = tools;
    expectProblems(/WebSocket connection to|^failed: |net::ERR_|^50[234] /u);
    expectProblems(/^refused: \S+: (?:UNAVAILABLE|.*retry after session storage is ready)/u);
    await open("/new");
    const first = page.locator("main textarea").first();
    await first.fill("count slowly");
    await first.press("Enter");
    const pane = paneOf(page);
    await pane.locator(".chat-bubble", { hasText: "4 5 6" }).first().waitFor();
    requests.length = 0;
    await restart();
    await until(
      "a new connection",
      () => requests.find(({ method, answer }) => method === "connect" && answer?.payload),
      Boolean,
      60_000,
    );
    await shot("run-cut-off");
    const field = pane.locator("textarea").first();
    await field.fill("after the cut");
    await field.press("Enter");
    // The gateway may first go on with the run that it had lost.
    await answerBelow(pane, "after the cut", 90_000);
    await shot("run-after-cut");
  },
};

await run(checks);
