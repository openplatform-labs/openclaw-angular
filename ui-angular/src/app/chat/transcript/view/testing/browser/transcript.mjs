// The transcript in the built app, with the real pane, in Chromium, against the mock gateway:
//   node mock/screens.mjs chat <output folder> --path /chat/main/project-grouping \
//     --component src/app/chat/transcript/view/testing/browser/transcript.page.ts \
//     --script src/app/chat/transcript/view/testing/browser/transcript.mjs
// It has the checks of ui/src/e2e/chat-scroll, chat-history-prepend-anchor, chat-reading-position,
// chat-position-rail, session-transcript-search and chat-text-selection that need a real layout.
// TRANSCRIPT_CHECKS=older,search runs only the checks with these words.
import assert from "node:assert/strict";

const START = 1_800_000_000_000;
/** Sessions of the mock without a run. The second one is opened only while its history fails. */
const SESSION = "agent:main:project-grouping";
const ADDRESS = "/chat/main/project-grouping";
const UNREAD_ADDRESS = "/chat/main/sidebar-zones";
const TOTAL = 480;
const PAGE = 80;
const words = (seq) => "The build ran again and its log is attached. ".repeat(1 + (seq % 7));
const answerTo = (seq) =>
  [
    `Answer ${seq}. ${words(seq)}`,
    seq % 4 === 0 &&
      "\n\n- first `finding`\n- second **finding**\n\n```ts\nconst seq = 1;\nrun(seq);\n```",
    seq % 10 === 0 && "\n\n| File | Lines |\n| --- | --- |\n| a.ts | 12 |\n| b.ts | 40 |",
  ]
    .filter(Boolean)
    .join("");
const message = (seq) => ({
  __openclaw: { id: `entry-${seq}`, seq },
  role: seq % 2 === 1 ? "user" : "assistant",
  content: [
    { type: "text", text: seq % 2 === 1 ? `Question ${seq}? ${words(seq)}` : answerTo(seq) },
  ],
  timestamp: START + seq * 1000,
});
const range = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, index) => message(from + index));

/** Pages of `PAGE` messages from the end, as the gateway gives them. */
function history(cursor, total = TOTAL) {
  const end = cursor ? Number(cursor) : total;
  const start = Math.max(1, end - PAGE + 1);
  return {
    messages: range(start, end),
    hasMore: start > 1,
    ...(start > 1 && { olderCursor: String(start - 1), nextOffset: total - start + 1 }),
    totalMessages: total,
    sessionId: "long-session",
  };
}

async function until(what, read, test = Boolean, limit = 10_000) {
  const end = Date.now() + limit;
  let value;
  do {
    value = await read();
    if (test(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 40));
  } while (Date.now() < end);
  assert.fail(`${what}: ${JSON.stringify(value)?.slice(0, 400)}`);
}

const distance = (thread) =>
  thread.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop);
const scrollTop = (thread) => thread.evaluate((element) => element.scrollTop);

/** The transcript has neither moved nor changed its height for a while. */
const idle = (thread) =>
  until("the transcript rests", () =>
    thread.evaluate(async (element) => {
      const read = () => [
        element.clientHeight,
        element.scrollHeight,
        Math.round(element.scrollTop),
      ];
      const before = read().join();
      await new Promise((resolve) => setTimeout(resolve, 200));
      return before === read().join();
    }),
  );

/** The rows on screen, from top to bottom, and the empty space between them. */
const visibleRows = (thread) =>
  thread.evaluate((element) => {
    const viewport = element.getBoundingClientRect();
    // The message box covers this part of the thread.
    const covered = Number.parseFloat(getComputedStyle(element).paddingBottom);
    const rows = [...element.querySelectorAll(".chat-virtual-row:not([data-prepared-row])")]
      .map((row) => ({ row, rect: row.getBoundingClientRect() }))
      .filter(({ rect }) => rect.bottom > viewport.top && rect.top < viewport.bottom)
      .sort((left, right) => left.rect.top - right.rect.top);
    return {
      top: viewport.top,
      bottom: viewport.bottom,
      end: viewport.bottom - covered,
      rows: rows.map(({ row, rect }) => ({
        key: row.dataset.virtualRowKey,
        top: Math.round(rect.top - viewport.top),
        bottom: Math.round(rect.bottom - viewport.top),
        overflows: row.scrollWidth > row.clientWidth + 1,
      })),
    };
  });

/** Rows follow each other without a gap or an overlap, and fill the viewport. */
function assertFilled({ rows, top, end }, what) {
  assert.ok(rows.length > 0, `${what}: no row is on screen`);
  for (let index = 1; index < rows.length; index += 1) {
    const gap = rows[index].top - rows[index - 1].bottom;
    assert.ok(
      Math.abs(gap) <= 1,
      `${what}: ${gap}px between ${rows[index].key} and the row before`,
    );
  }
  assert.ok(rows[0].top <= 80, `${what}: the first row starts at ${rows[0].top}`);
  assert.ok(rows.at(-1).bottom >= end - top - 2, `${what}: empty space at the end`);
}

/** The largest movement of a message on screen while `act` changes what is above or below it. */
async function movementOf(page, thread, text, act) {
  const bubble = thread.locator(".chat-bubble", { hasText: text }).first();
  await bubble.evaluate((element) => {
    const { entryId } = element.dataset;
    const scroller = element.closest(".chat-thread");
    const top = () => {
      const now = scroller.querySelector(`.chat-bubble[data-entry-id="${entryId}"]`);
      return now ? now.getBoundingClientRect().top - scroller.getBoundingClientRect().top : null;
    };
    const probe = { start: top(), samples: [], running: true };
    window.movementProbe = probe;
    const sample = () => {
      probe.samples.push(top());
      if (probe.running) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await act();
  await idle(thread);
  return page.evaluate(() => {
    const { start, samples } = window.movementProbe;
    window.movementProbe.running = false;
    const away = samples.filter((value) => value === null).length;
    const moved = samples.filter((value) => value !== null).map((value) => Math.abs(value - start));
    return { away, moved: Math.max(...moved), samples: samples.length };
  });
}

/** The first message that starts on screen, and where. */
const firstMessage = (thread) =>
  thread.evaluate((element) => {
    const { top } = element.getBoundingClientRect();
    const bubble = [...element.querySelectorAll(".chat-bubble")]
      .filter((candidate) => candidate.getBoundingClientRect().top >= top)
      .sort(
        (left, right) => left.getBoundingClientRect().top - right.getBoundingClientRect().top,
      )[0];
    return { id: bubble.dataset.entryId, top: bubble.getBoundingClientRect().top - top };
  });

const wheel = async (page, thread, delta) => {
  await thread.hover({ position: { x: 120, y: 200 } });
  await page.mouse.wheel(0, delta);
};

const checks = {
  async "opens at the newest message and draws a part of the rows"({ page, openChat, shot }) {
    const { thread, requests } = await openChat();
    assert.ok((await distance(thread)) <= 4, "the end is on screen");
    await thread.getByText("Answer 480.", { exact: false }).waitFor();
    assertFilled(await visibleRows(thread), "at the end");
    const rows = await thread.locator(".chat-virtual-row").count();
    assert.ok(rows < 60, `${rows} rows are in the page`);
    assert.equal(requests("chat.history").length, 0);
    assert.equal(await thread.getAttribute("role"), "log");
    assert.ok(await page.locator(".chat-scroll-to-bottom").evaluate((button) => button.inert));
    await shot("end");
  },

  async "stays filled while the reader moves through a long conversation"({ page, openChat }) {
    const { thread } = await openChat({ all: true });
    await wheel(page, thread, -1500);
    await idle(thread);
    for (const delta of [-900, -2500, -400, -6000, 1200, -9000, 3000, 700]) {
      await wheel(page, thread, delta);
      await idle(thread);
      assertFilled(await visibleRows(thread), `after ${delta}`);
    }
    await thread.focus();
    await page.keyboard.press("Home");
    await until(
      "the first message",
      () => scrollTop(thread),
      (top) => top === 0,
    );
    await thread.getByText("Question 1?", { exact: false }).first().waitFor();
    await idle(thread);
    assertFilled(await visibleRows(thread), "at the start");
    await page.keyboard.press("End");
    await until(
      "the last message",
      () => distance(thread),
      (left) => left <= 4,
    );
    await idle(thread);
    assert.ok((await distance(thread)) <= 4, "stays at the end");
    assertFilled(await visibleRows(thread), "back at the end");
  },

  async "older pages come in above without moving the message that is read"(tools) {
    const { page, openChat, shot } = tools;
    const { thread, requests, hold } = await openChat();
    const first = hold("chat.history");
    await wheel(page, thread, -100_000);
    await until("a request for older messages", () => requests("chat.history").length === 1);
    assert.equal(requests("chat.history")[0].params.cursor, "400");
    await idle(thread);
    const boundary = page.locator(".chat-history-boundary");
    await boundary.waitFor();
    assert.equal((await boundary.boundingBox()).height, 44);
    assert.match(await boundary.getAttribute("class"), /--loading/u);
    await shot("older-loading");
    const movement = await movementOf(page, thread, "Question 401?", async () => {
      first.release();
      await until("the older page", () =>
        thread.evaluate((element) => element.scrollTop > element.clientHeight),
      );
    });
    assert.equal(movement.away, 0, "the message stayed in the page");
    assert.ok(movement.moved <= 2, `the message moved by ${movement.moved}px`);
    assertFilled(await visibleRows(thread), "after the older page");
    // On to the start, page by page.
    await until(
      "the first message",
      async () => {
        await wheel(page, thread, -100_000);
        await idle(thread);
        return boundary.count();
      },
      (count) => count === 0,
      40_000,
    );
    assert.deepEqual(
      requests("chat.history").map(({ params }) => params.cursor),
      ["400", "320", "240", "160", "80"],
    );
    await thread.focus();
    await page.keyboard.press("Home");
    await thread.getByText("Question 1?", { exact: false }).first().waitFor();
    await idle(thread);
    assertFilled(await visibleRows(thread), "at the first message");
  },

  async "a failed page can be read again, and the focus is not lost"(tools) {
    const { page, openChat, gateway, shot } = tools;
    const { thread, requests } = await openChat({ total: 90 });
    gateway.answer("chat.history", {
      error: { code: "UNAVAILABLE", message: "The gateway is busy" },
    });
    await wheel(page, thread, -100_000);
    await until("a request for older messages", () => requests("chat.history").length > 0);
    const action = page.locator(".chat-history-boundary__action");
    await page.locator(".chat-history-boundary--error").waitFor();
    await idle(thread);
    assert.equal(await action.getAttribute("aria-label"), "Retry earlier messages");
    assert.equal((await page.locator(".chat-history-boundary").boundingBox()).height, 44);
    await shot("older-failed");
    gateway.answer("chat.history", (params) => ({ result: history(params.cursor, 90) }));
    await action.focus();
    await page.keyboard.press("Enter");
    await until("no more boundary", async () => (await action.count()) === 0);
    await until("the focus of the conversation", () =>
      page.evaluate(() => document.activeElement?.matches(".chat-thread")),
    );
  },

  async "follows a reply that is written, until the reader scrolls up"(tools) {
    const { page, openChat, gateway, shot } = tools;
    const { thread } = await openChat();
    let text = "";
    let seq = 0;
    const write = (more) => {
      text += more;
      seq += 1;
      gateway.emit("chat", {
        sessionKey: SESSION,
        runId: "run-1",
        seq,
        state: "delta",
        message: { role: "assistant", content: [{ type: "text", text }], timestamp: Date.now() },
      });
    };
    for (let line = 1; line <= 40; line += 1) {
      write(`Line ${line} of the reply that is being written now.\n\n`);
      await page.waitForTimeout(40);
      if (line % 10 === 0) {
        const left = await until(
          `follows at line ${line}`,
          () => distance(thread),
          (value) => value <= 4,
          2000,
        );
        assert.ok(left <= 4);
      }
    }
    assertFilled(await visibleRows(thread), "while the reply is written");
    await shot("streaming");
    const button = page.locator(".chat-scroll-to-bottom");
    assert.ok(await button.evaluate((element) => element.inert));

    await wheel(page, thread, -700);
    await idle(thread);
    const movement = await movementOf(page, thread, "Line", async () => {
      for (let line = 41; line <= 60; line += 1) {
        write(`Line ${line} of the reply that is being written now.\n\n`);
        await page.waitForTimeout(30);
      }
    });
    assert.ok(movement.moved <= 2, `the reader was moved by ${movement.moved}px`);
    await until("the way to the newest message", () =>
      button.evaluate((element) => !element.inert && element.dataset.visible === "true"),
    );
    await shot("new-messages-below");
    const before = await scrollTop(thread);
    await button.hover();
    await page.mouse.wheel(0, -200);
    await until(
      "the wheel over the button scrolls the messages",
      () => scrollTop(thread),
      (top) => top < before - 100,
    );
    await button.click();
    await until(
      "back at the end",
      () => distance(thread),
      (left) => left <= 4,
    );
    await until("the button is gone", () => button.evaluate((element) => element.inert));

    write("The end.");
    gateway.emit("chat", {
      sessionKey: SESSION,
      runId: "run-1",
      seq: seq + 1,
      state: "final",
      message: {
        role: "assistant",
        content: [{ type: "text", text }],
        timestamp: Date.now(),
        __openclaw: { id: "entry-481", seq: 481 },
      },
    });
    await idle(thread);
    assert.ok((await distance(thread)) <= 4, "the finished reply is at the end");
    assert.equal(await thread.getByText("Line 60 of", { exact: false }).count(), 1);
  },

  async "searches the messages and gives the focus back"({ page, openChat, shot }) {
    const { thread } = await openChat();
    await page.locator("textarea").focus();
    await page.keyboard.press("ControlOrMeta+f");
    const field = page.locator(".agent-chat__search-bar input");
    await field.waitFor();
    await until("the focus of the field", () =>
      field.evaluate((element) => document.activeElement === element),
    );
    await page.keyboard.type("Answer 44");
    await thread.getByText("Answer 440.", { exact: false }).waitFor();
    await idle(thread);
    const found = await page.evaluate(() => ({
      ranges: CSS.highlights.get("openclaw-chat-search")?.size ?? 0,
      texts: [...document.querySelectorAll(".chat-bubble .chat-text")].map((text) =>
        text.textContent.slice(0, 10),
      ),
    }));
    assert.ok(found.ranges > 0, "the matches are marked");
    assert.ok(found.texts.every((text) => text.startsWith("Answer 44")));
    await shot("search");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("nothing like this");
    await page.locator(".agent-chat__empty").waitFor();
    await shot("search-empty");
    await page.keyboard.press("Escape");
    await field.waitFor({ state: "detached" });
    await until("the focus of the composer", () =>
      page.evaluate(() => document.activeElement?.matches("textarea")),
    );
    // The reader was at the end before, and is there again.
    await idle(thread);
    assert.ok((await distance(thread)) <= 2, "back at the end");
    assertFilled(await visibleRows(thread), "after the search");
  },

  async "gives the reading position back after a search"({ page, openChat }) {
    const { thread } = await openChat();
    await wheel(page, thread, -2300);
    await idle(thread);
    const reading = () => firstMessage(thread);
    const before = await reading();
    const field = page.locator(".agent-chat__search-bar input");
    for (const query of ["Answer 402", "nothing like this"]) {
      await page.locator("textarea").focus();
      await page.keyboard.press("ControlOrMeta+f");
      await field.fill(query);
      await idle(thread);
      await field.press("Escape");
      await field.waitFor({ state: "detached" });
      await idle(thread);
      const after = await reading();
      assert.equal(after.id, before.id, `after ${query}`);
      assert.ok(Math.abs(after.top - before.top) <= 2, `moved from ${before.top} to ${after.top}`);
    }
  },

  async "keeps the message that is read when the page gets another width"(tools) {
    const { page, openChat, width, expectProblems } = tools;
    const { thread } = await openChat();
    await wheel(page, thread, -2300);
    await idle(thread);
    const onScreen = (id) =>
      thread.evaluate((element, entry) => {
        const box = element.getBoundingClientRect();
        const rect = element
          .querySelector(`.chat-bubble[data-entry-id="${entry}"]`)
          ?.getBoundingClientRect();
        return Boolean(rect && rect.bottom > box.top && rect.top < box.bottom);
      }, id);
    const { id } = await firstMessage(thread);
    for (const next of [width - 40, width + 60, width]) {
      expectProblems(/the page is \d+px wide/u);
      await page.setViewportSize({ width: next, height: 900 });
      await idle(thread);
      assert.ok(await onScreen(id), `${id} left the screen at ${next}px`);
      assertFilled(await visibleRows(thread), `at ${next}px`);
    }
    // At the end, the end stays on screen.
    await thread.focus();
    await page.keyboard.press("End");
    await until(
      "the last message",
      () => distance(thread),
      (left) => left <= 4,
    );
    await idle(thread);
    await page.setViewportSize({ width: width - 40, height: 700 });
    await idle(thread);
    assert.ok((await distance(thread)) <= 4, "still at the end");
    await page.setViewportSize({ width, height: 900 });
  },

  async "the rail shows where the reader is, previews and jumps"(tools) {
    const { page, openChat, shot, width, expectProblems } = tools;
    const { thread } = await openChat({ all: true });
    const rail = page.locator(".chat-position-rail");
    // The source hides it in a transcript of up to 960px.
    assert.equal(await rail.isVisible(), false, "no room for the rail");
    if (width < 1280) return;
    expectProblems(/the page is 1440px wide/u);
    await page.setViewportSize({ width: 1440, height: 900 });
    await until("the rail", () =>
      rail.evaluate((element) => element.hasAttribute("data-overflow")),
    );
    const current = page.locator(".chat-position-rail__marker[aria-current='true']");
    await until("the current marker", async () => (await current.count()) === 1);
    const marker = page.locator("[aria-posinset='470'] .chat-position-rail__marker");
    const preview = page.locator(".chat-position-rail__preview");
    await marker.hover();
    await preview.waitFor();
    assert.match(await preview.textContent(), /Answer 470\./u);
    await shot("rail");
    await marker.click();
    await idle(thread);
    await page.keyboard.press("Escape");
    await thread.locator(".chat-bubble", { hasText: "Answer 470." }).waitFor();
    await preview.waitFor({ state: "detached" });
    await page.mouse.move(700, 400);

    // With the keys: Tab stop, Home, Enter, and Escape back to the conversation.
    await current.focus();
    await preview.waitFor();
    await page.keyboard.press("Home");
    await until(
      "the first marker",
      () =>
        page.evaluate(() =>
          document.activeElement?.closest("[role='listitem']")?.getAttribute("aria-posinset"),
        ),
      (position) => position === "1",
    );
    await page.keyboard.press("Enter");
    await thread.getByText("Question 1?", { exact: false }).first().waitFor();
    await idle(thread);
    assertFilled(await visibleRows(thread), "after the jump");
    assert.ok((await scrollTop(thread)) < 400);
    await page.keyboard.press("Escape");
    await until("the focus of the conversation", () =>
      page.evaluate(() => document.activeElement?.matches(".chat-thread")),
    );
    await preview.waitFor({ state: "detached" });
    await page.setViewportSize({ width, height: 900 });
  },

  async "offers to quote selected text"({ page, openChat, shot }) {
    const { thread } = await openChat();
    const text = thread.locator(".chat-bubble p", { hasText: "Answer 480." });
    await text.scrollIntoViewIfNeeded();
    const box = await text.boundingBox();
    await page.mouse.move(box.x + 2, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + 8, { steps: 6 });
    await page.mouse.up();
    const toolbar = page.locator(".chat-selection-popup, app-chat-selection-toolbar").first();
    await toolbar.waitFor();
    await shot("selection");
    await page.keyboard.press("Escape");
    await toolbar.waitFor({ state: "detached" });
  },

  async "opens the menu of a message and asks before a rewind"(tools) {
    const { page, openChat, gateway, shot } = tools;
    // The mock does not advertise it.
    await page.routeWebSocket(/./u, (socket) => {
      const server = socket.connectToServer();
      server.onMessage((frame) =>
        socket.send(
          typeof frame === "string"
            ? frame.replace('"sessions.fork"', '"sessions.fork","sessions.rewind"')
            : frame,
        ),
      );
    });
    const { thread, requests } = await openChat();
    const bubble = thread.locator(".chat-bubble", { hasText: "Question 479?" });
    await bubble.click({ button: "right", position: { x: 12, y: 12 } });
    const menu = page.locator("[role='menu']:visible, cds-menu[open]").first();
    await menu.waitFor();
    await shot("menu");
    await page.keyboard.press("Escape");
    await until("the menu is gone", async () => !(await menu.isVisible()));

    await bubble.hover();
    const rewind = thread
      .locator(".chat-group", { hasText: "Question 479?" })
      .getByRole("button", { name: /rewind/iu })
      .first();
    await rewind.click();
    const question = page.getByRole("dialog").or(page.getByRole("alertdialog")).first();
    await question.waitFor();
    // Longer than a tooltip needs to open: the question must not make it open again.
    await page.waitForTimeout(800);
    assert.equal(await page.getByRole("tooltip").count(), 0, "a tooltip covers the question");
    const [asked, button] = [await question.boundingBox(), await rewind.boundingBox()];
    assert.ok(
      asked.y + asked.height < button.y || asked.y > button.y + button.height,
      "the question covers its button",
    );
    await shot("rewind");
    await page.keyboard.press("Escape");
    await until("the question is gone", async () => (await question.count()) === 0);
    assert.equal(requests("sessions.rewind").length, 0);
    await until("the focus of the button", () =>
      rewind.evaluate((element) => element.contains(document.activeElement)),
    );
    gateway.answer("sessions.rewind", {
      error: { code: "UNAVAILABLE", message: "The gateway is busy" },
    });
    await rewind.click();
    await question.getByRole("button", { name: /rewind/iu }).click();
    await until("the request", () => requests("sessions.rewind").length === 1);
    assert.equal(requests("sessions.rewind")[0].params.entryId, "entry-479");
  },

  async "says that the history could not be read, and reads it again"(tools) {
    const { page, openChat, gateway, shot, expectProblems } = tools;
    expectProblems(/history|busy|UNAVAILABLE/iu);
    const failure = { error: { code: "UNAVAILABLE", message: "The gateway is busy" } };
    const { thread } = await openChat({ failure });
    const retry = page.locator(".chat-history-error__retry");
    await retry.waitFor({ timeout: 40_000 });
    await shot("history-error");
    gateway.answer("chat.startup", { result: history() });
    gateway.answer("chat.history", (params) => ({ result: history(params.cursor) }));
    await retry.focus();
    await page.keyboard.press("Enter");
    await thread.getByText("Answer 480.", { exact: false }).waitFor();
    await until(
      "the focus of the conversation",
      () => page.evaluate(() => document.activeElement?.className),
      (name) => name?.split(" ").includes("chat-thread"),
    );
  },
};

const wanted = (process.env.TRANSCRIPT_CHECKS ?? "").split(",").filter(Boolean);

export default async function transcript(tools) {
  const { page, gateway, open, width, mode } = tools;

  async function openChat({ total = TOTAL, all = false, failure } = {}) {
    const answer = (cursor) =>
      all
        ? { messages: range(1, total), hasMore: false, totalMessages: total, sessionId: "long" }
        : history(cursor, total);
    gateway.reset();
    gateway.answer("chat.startup", failure ?? { result: answer() });
    gateway.answer("chat.history", failure ?? ((params) => ({ result: answer(params.cursor) })));
    await page.evaluate(() => sessionStorage.clear());
    await open(failure ? UNREAD_ADDRESS : ADDRESS);
    const thread = page.locator(".chat-thread").first();
    if (!failure) {
      await thread.getByText(`Answer ${total}.`, { exact: false }).waitFor();
      await idle(thread);
      gateway.requests.length = 0;
    }
    return {
      thread,
      requests: (method) => gateway.requests.filter((request) => request.method === method),
      hold(method) {
        let release;
        const gate = new Promise((resolve) => (release = resolve));
        gateway.answer(method, async (params) => {
          await gate;
          return { result: history(params.cursor, total) };
        });
        return { release };
      },
    };
  }

  const failures = [];
  for (const [name, check] of Object.entries(checks)) {
    if (wanted.length > 0 && !wanted.some((word) => name.includes(word))) continue;
    try {
      await check({ ...tools, openChat });
      console.log(`ok   ${width} ${mode}: ${name}`);
    } catch (error) {
      console.log(`FAIL ${width} ${mode}: ${name}\n     ${error.message}`);
      await page.screenshot({
        path: `${process.env.TRANSCRIPT_FAILURES ?? "/tmp"}/failed-${name.replace(/\W+/gu, "-").slice(0, 40)}-${width}-${mode}.png`,
      });
      failures.push(name);
    }
  }
  assert.deepEqual(failures, [], "failed checks");
}
