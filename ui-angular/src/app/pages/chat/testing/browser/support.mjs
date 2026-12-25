// What the browser checks of the chat page share. See chat-page.mjs.
import assert from "node:assert/strict";

export const SESSION = "agent:main:project-grouping";
export const ADDRESS = "/chat/main/project-grouping";
export const START = 1_800_000_000_000;

export const message = (seq, role, text, more) => ({
  __openclaw: { id: `entry-${seq}`, seq },
  role,
  content: [{ type: "text", text }],
  timestamp: START + seq * 1000,
  ...more,
});
export const HISTORY = [
  message(1, "user", "Which files changed?"),
  message(2, "assistant", "Two files changed: `notes.md` and `plan.md`."),
];

export async function until(what, read, test = Boolean, limit = 10_000) {
  const end = Date.now() + limit;
  let value;
  do {
    value = await read();
    if (test(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 40));
  } while (Date.now() < end);
  assert.fail(`${what}: ${JSON.stringify(value)?.slice(0, 400)}`);
}

/** The mock would answer the message at once; here the checks do. */
export const start = (params) => ({ result: { runId: params.idempotencyKey, status: "started" } });

/** Opens the session with these messages, without anything that an earlier check has stored. */
export function chatOpener({ page, gateway, open }) {
  return async function openChat(messages = HISTORY) {
    gateway.reset();
    let shown = messages;
    const sessionId = `session:${SESSION}`;
    const answer = () => ({
      result: {
        messages: shown,
        hasMore: false,
        totalMessages: shown.length,
        sessionId,
        // As the gateway does; without the leaf nothing is sent a second time or after a reconnect.
        sessionInfo: {
          key: SESSION,
          kind: "direct",
          sessionId,
          updatedAt: START,
          activeLeafEntryId: shown.at(-1)["__openclaw"].id,
        },
      },
    });
    gateway.answer("chat.startup", answer);
    gateway.answer("chat.history", answer);
    gateway.answer("chat.send", start);
    await page.evaluate(async () => {
      sessionStorage.clear();
      const databases = await indexedDB.databases();
      await Promise.all(
        databases.map(
          ({ name }) =>
            new Promise((resolve) => {
              const request = indexedDB.deleteDatabase(name);
              request.onsuccess = request.onerror = request.onblocked = resolve;
            }),
        ),
      );
    });
    await open(ADDRESS);
    const pane = page.locator(".chat-pane-cache__pane--visible");
    const field = pane.locator("textarea").first();
    await field.waitFor();
    await pane.locator(".chat-bubble").first().waitFor();
    gateway.requests.length = 0;
    let seq = 0;
    const chat = (runId, state, text, more) =>
      gateway.emit("chat", {
        sessionKey: SESSION,
        runId,
        seq: (seq += 1),
        state,
        message: message(100, "assistant", text, more),
      });
    return {
      pane,
      field,
      gateway,
      sent: (method) => gateway.requests.filter((request) => request.method === method),
      write: (runId, text) => chat(runId, "delta", text),
      finish(runId, text) {
        const reply = message(shown.length + 2, "assistant", text);
        shown = [...shown, reply];
        gateway.emit("chat", {
          sessionKey: SESSION,
          runId,
          seq: (seq += 1),
          state: "final",
          message: reply,
        });
      },
    };
  };
}

/**
 * With the handle for its width, the composer watches the transcript, as in the source. A card above
 * the composer then resizes the transcript after its turn, and the browser says that the observer
 * hears of it a frame later. The page does not wait for it, and Angular prints it.
 */
export const LATE_RESIZE = /ResizeObserver loop completed/u;

/** Runs each check, and says which ones failed. `words` choose some. */
export async function runChecks(checks, tools, words = process.env.CHAT_CHECKS) {
  const { page, width, mode } = tools;
  const wanted = (words ?? "").split(",").filter(Boolean);
  const failures = [];
  for (const [name, check] of Object.entries(checks)) {
    if (wanted.length > 0 && !wanted.some((word) => name.includes(word))) continue;
    try {
      await check({ ...tools, openChat: chatOpener(tools), phone: width < 900 });
      console.log(`ok   ${width} ${mode}: ${name}`);
    } catch (error) {
      console.log(`FAIL ${width} ${mode}: ${name}\n     ${error.message.slice(0, 700)}`);
      await page.screenshot({
        timeout: 5000,
        path: `${process.env.CHAT_FAILURES ?? "/tmp"}/failed-${name.replace(/\W+/gu, "-").slice(0, 40)}-${width}-${mode}.png`,
      });
      failures.push(name);
    }
  }
  assert.deepEqual(failures, [], "failed checks");
}
