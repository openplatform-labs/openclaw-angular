// The Logbook in the built app, in Chromium, against the mock gateway:
//   node mock/screens.mjs plugin <output folder> --path "/plugin?plugin=logbook&id=logbook" \
//     --script src/app/pages/plugin/logbook/testing/browser/logbook.mjs
// It has the checks of ui/src/e2e/logbook-*.e2e.test.ts, logbook-recovery.e2e.test.ts and
// logbook-view.browser.test.tsx that need a real browser: focus, sizes, reconnect.
// LOGBOOK_CHECKS=ask,refresh runs only the checks with these words.
import assert from "node:assert/strict";

const ADDRESS = "/plugin?plugin=logbook&id=logbook";
const DAY = "2026-11-18";
const PREVIOUS = "2026-11-17";
const NODE_ID = "7a94c6d0b81e52f34d0739ab96f2c1850de793a481b65f023c9a784e50b216df";
const MINUTE = 60_000;
const START = Date.parse(`${DAY}T09:00:00Z`);

const status = (more = {}) => ({
  captureEnabled: true,
  capturePaused: false,
  captureIntervalSeconds: 30,
  analysisIntervalMinutes: 15,
  retentionDays: 30,
  pendingFrames: 0,
  analysisRunning: false,
  visionModelSource: "config",
  today: DAY,
  todayCards: 2,
  timeZone: "UTC",
  ...more,
});
const card = (id, title, more = {}) => ({
  id,
  day: DAY,
  startMs: START + (id - 1) * 45 * MINUTE,
  endMs: START + id * 45 * MINUTE,
  title,
  summary: "Checked the changes for the next release.",
  detail: "",
  category: "Planning",
  distractions: [],
  ...more,
});
const CARDS = [
  card(1, "Review the release notes", { detail: "Prepared the summary." }),
  card(2, "Update the project guide", { category: "Writing" }),
];
const timeline = (day, cards = CARDS, stats = {}) => ({
  day,
  cards,
  stats: {
    trackedMs: cards.length * 45 * MINUTE,
    distractionMs: 0,
    categories: [],
    apps: [],
    ...stats,
  },
});

async function until(what, read, wanted = true) {
  const end = Date.now() + 8000;
  let value;
  do {
    value = await read();
    try {
      assert.deepEqual(value, wanted);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  } while (Date.now() < end);
  assert.deepEqual(value, wanted, what);
}

const checks = {
  async "a refresh keeps the timeline, another day does not"({ view, slot, button, hold, answer }) {
    await view.locator(".logbook-card__header").first().click();
    await slot.getByText("Prepared the summary.").waitFor();
    const settled = [await slot.textContent(), await slot.boundingBox()];
    const node = await view.locator(".logbook-card").first().elementHandle();
    const refresh = hold("logbook.timeline");
    await button("Refresh").click();
    await refresh.asked();
    await until("the button waits", () => button("Refresh").isDisabled());
    assert.deepEqual([await slot.textContent(), await slot.boundingBox()], settled);
    refresh.resolve(timeline(DAY));
    await until("the button is free", () => button("Refresh").isDisabled(), false);
    assert.deepEqual([await slot.textContent(), await slot.boundingBox()], settled);
    assert.ok(await node.evaluate((element) => element.isConnected));

    const previous = hold("logbook.timeline");
    await button("Previous day").click();
    assert.deepEqual(await previous.asked(), { day: PREVIOUS });
    await slot.getByText("Loading…", { exact: true }).waitFor();
    assert.equal(await slot.locator(".logbook-card, .logbook__empty").count(), 0);
    assert.equal(await view.locator(".logbook__day").textContent(), PREVIOUS);
    answer("logbook.timeline", timeline(DAY));
    await button("Next day").click();
    await slot.locator(".logbook-card").first().waitFor();
    previous.resolve(timeline(PREVIOUS, [card(9, "Stale previous day")]));
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(await view.locator(".logbook__day").textContent(), DAY);
    assert.equal(await slot.getByText("Stale previous day").count(), 0);
  },

  async "a new connection starts again"({ slot, button, hold, gateway, shot, expectProblems }) {
    expectProblems(/WebSocket/u);
    const old = hold("logbook.timeline");
    await button("Refresh").click();
    await old.asked();
    const current = hold("logbook.timeline");
    gateway.drop();
    await until("the cards are gone", () => slot.locator(".logbook-card").count(), 0);
    await shot("disconnected");
    gateway.restore();
    await current.asked();
    await slot.getByText("Loading…", { exact: true }).waitFor();
    await shot("loading");
    old.resolve(timeline(DAY, [card(9, "Retired connection result")]));
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(await slot.locator(".logbook-card").count(), 0);
    current.resolve(timeline(DAY));
    await slot.getByText("Review the release notes").waitFor();
    assert.equal(await slot.getByText("Retired connection result").count(), 0);
  },

  async "Analyze keeps the focus, and its errors stay apart from those of the refresh"(tools) {
    const { page, view, button, hold, answer, hasFocus, shot } = tools;
    const analyze = button("Analyze now");
    const described = () => analyze.getAttribute("aria-describedby");
    await button("Pause capture").focus();
    await page.keyboard.press("Tab");
    assert.ok(await hasFocus(analyze));
    const first = hold("logbook.analyze.now");
    await page.keyboard.press("Enter");
    assert.deepEqual(await first.asked(), {});
    await until("it waits", () => analyze.getAttribute("aria-busy"), "true");
    await page.keyboard.press("Space");
    assert.equal(first.count(), 1);
    const reason = "analysis already running";
    first.resolve({ started: false, reason });
    await view.getByText(reason, { exact: true }).waitFor();
    assert.equal(await described(), "logbook-analysis-error");
    assert.ok(await hasFocus(analyze));
    await shot("analyze-refused");

    const second = hold("logbook.analyze.now");
    await page.keyboard.press("Space");
    await second.asked();
    await page.keyboard.press("Tab");
    assert.ok(await hasFocus(button("Refresh")));
    answer("logbook.timeline", undefined, "Logbook could not refresh.");
    second.reject("The acknowledgement is missing.");
    const toast = page.locator('openclaw-toast-host [role="alert"]');
    await toast.filter({ hasText: "Couldn’t confirm that analysis started." }).waitFor();
    const failure = view.getByText("Logbook could not refresh.", { exact: true });
    await failure.waitFor();
    assert.equal(await view.getByText(reason, { exact: true }).count(), 0);
    assert.equal(await described(), null);
    assert.ok(await hasFocus(button("Refresh")));
    assert.equal(await view.locator(".logbook-card").count(), 2, "the cards stay");
    await shot("analyze-unconfirmed");

    answer("logbook.timeline", timeline(DAY));
    answer("logbook.status", status({ analysisRunning: true }));
    answer("logbook.analyze.now", { started: true });
    await analyze.click();
    await view.getByText("Analyzing…", { exact: true }).waitFor();
    await failure.waitFor({ state: "detached" });
  },

  async "capture changes while the analysis starts, without moving the row"(tools) {
    const { view, button, hold, answer, shot, hasFocus } = tools;
    const toggle = view.locator(".logbook__actions button").first();
    const chip = () => view.locator(".logbook__chip").first().textContent();
    const boxes = () =>
      view.locator(".logbook__actions button").evaluateAll((buttons) =>
        buttons.map((item) => {
          const { width, height } = item.getBoundingClientRect();
          return [width, height];
        }),
      );
    const idle = await boxes();
    const analysis = hold("logbook.analyze.now");
    await button("Analyze now").click();
    await analysis.asked();
    assert.ok(await button("Pause capture").isEnabled());
    const change = hold("logbook.capture.set");
    await toggle.click();
    assert.deepEqual(await change.asked(), { paused: true });
    await until("the change shows", chip, "Pausing capture…");
    assert.deepEqual(await boxes(), idle);
    assert.ok(await hasFocus(toggle));
    await shot("pausing");
    const paused = status({ capturePaused: true });
    answer("logbook.status", paused);
    change.resolve(paused);
    await until("the change is done", chip, "Capture paused");
    assert.deepEqual(await boxes(), idle);
    analysis.resolve({ started: true });
    await until("the analysis is on", () =>
      button("Analyze now").evaluate((item) => item.getAttribute("aria-busy") === null),
    );
    assert.ok(await button("Resume capture").isEnabled());
    answer("logbook.status", status({ captureEnabled: false }));
    answer("logbook.timeline", timeline(DAY, []));
    await button("Refresh").click();
    await until("the capture is off", chip, "Capture off");
    assert.ok(await toggle.isDisabled());
    await view.locator(".logbook__empty").waitFor();
    await shot("off");
  },

  async "an id of a device opens in place"({ page, view, button, answer, shot }) {
    answer("logbook.status", status({ nodeId: NODE_ID }));
    await button("Refresh").click();
    const device = view.locator(".logbook__device-details summary");
    await device.waitFor();
    assert.equal((await device.textContent()).trim(), "7a94c6d0…50b216df");
    assert.ok((await device.boundingBox()).height < 30);
    await device.press("Enter");
    const code = view.locator(".logbook__device-details code");
    assert.equal(await code.textContent(), NODE_ID);
    const { x, width } = await code.boundingBox();
    assert.ok(x + width <= (await page.evaluate(() => innerWidth)));
    await shot("device");
    await device.press("Enter");
    assert.equal(await code.isVisible(), false);
  },

  async "a question goes out once, and the button keeps the focus"(tools) {
    const { page, view, button, hold, answer, hasFocus, shot } = tools;
    const input = view.locator(".logbook-ask__form input");
    const submit = button("Ask");
    assert.ok(await submit.isDisabled());
    await input.fill("What did I work on today?");
    const boxes = await view.locator(".logbook-ask__form").evaluate((form) => {
      const box = (element) => element.getBoundingClientRect().toJSON();
      return [form.querySelector("cds-text-input"), form.querySelector("button"), form].map(box);
    });
    const [field, send, form] = boxes;
    assert.equal(field.height, send.height);
    assert.equal(Math.round(send.x - field.right), 6);
    assert.ok(send.right <= form.right + 0.5);
    assert.ok(field.width > 100);
    const first = hold("logbook.ask");
    await input.press("Enter");
    assert.deepEqual(await first.asked(), { day: DAY, question: "What did I work on today?" });
    await until("it waits", () => submit.getAttribute("aria-busy"), "true");
    await input.press("Enter");
    assert.equal(first.count(), 1);
    first.resolve({ answer: "You reviewed the release notes." });
    await view.getByText("You reviewed the release notes.", { exact: true }).waitFor();
    await input.fill("   ");
    assert.ok(await submit.isDisabled());
    await input.press("Enter");
    assert.equal(first.count(), 1);

    await input.fill("Review this date");
    const refused = hold("logbook.ask");
    await submit.click();
    await refused.asked();
    await until("it waits", () => submit.getAttribute("aria-busy"), "true");
    assert.ok(await hasFocus(submit));
    await page.keyboard.press("Enter");
    assert.equal(refused.count(), 1);
    refused.reject("Cannot answer yet.");
    await view.getByText("Cannot answer yet.", { exact: true }).waitFor();
    assert.ok(await hasFocus(submit));
    await page.keyboard.press("Shift+Tab");
    assert.ok(await input.evaluate((element) => element.matches(":focus")));
    await page.keyboard.press("Tab");
    assert.ok(await hasFocus(submit));

    const old = hold("logbook.ask");
    await page.keyboard.press("Enter");
    await old.asked();
    await button("Previous day").click();
    await until("the day changes", () => view.locator(".logbook__day").textContent(), PREVIOUS);
    await input.fill("Unsent replacement");
    await input.evaluate((element) => element.setSelectionRange(0, 0));
    old.resolve({ answer: "Retired answer" });
    await until("the button is free", () => submit.isEnabled());
    assert.equal(await view.getByText("Retired answer").count(), 0);
    assert.deepEqual(await input.evaluate((element) => [element.value, element.selectionStart]), [
      "Unsent replacement",
      0,
    ]);
    answer("logbook.ask", { answer: "Prior date result" });
    await submit.click();
    await view.getByText("Prior date result", { exact: true }).waitFor();
    await shot("answered");
  },

  async "bars and domains show the difference"({ view, button, answer }) {
    const domain = "exhibitionaccessibilityreview.previewcollection.museum.example";
    const domains = [domain, domain.replace("museum", "gallery"), "studio.example"];
    answer(
      "logbook.timeline",
      timeline(DAY, CARDS, {
        categories: [
          { category: "writing", ms: 61 * MINUTE },
          { category: "design", ms: 60 * MINUTE },
        ],
        apps: domains.map((name) => ({ domain: name, ms: MINUTE })),
      }),
    );
    await button("Refresh").click();
    const fills = view.locator(".logbook-stats__category-fill");
    await fills.first().waitFor();
    const [longer, shorter] = await fills.evaluateAll((bars) =>
      bars.map((bar) => bar.getBoundingClientRect().width),
    );
    assert.ok(shorter > 0 && longer > shorter);
    const chips = await view.locator(".logbook-stats__app").evaluateAll((nodes) =>
      nodes.map((node) => ({
        title: node.title,
        text: node.textContent.trim(),
        height: node.getBoundingClientRect().height,
        inside:
          node.getBoundingClientRect().right <=
          node.parentElement.getBoundingClientRect().right + 1,
      })),
    );
    assert.deepEqual(
      chips.map(({ title, text }) => [title, text]),
      domains.map((name) => [name, name]),
    );
    assert.ok(chips.every(({ height, inside }) => inside && height === chips[0].height));
  },

  async "a long card is cut while it is closed, and shows all of it open"(tools) {
    const { page, view, button, answer, width, shot } = tools;
    const long = card(1, "Reviewing the synthetic project and its notes ".repeat(4), {
      startMs: Date.parse(`${DAY}T00:00:00Z`),
      endMs: Date.parse(`${DAY}T00:10:00Z`),
      appPrimary: "international-catalogue.review-and-publication.gallery.example.org",
      detail: `Archive: ${"PreservationCatalogue".repeat(6)}.pdf`,
    });
    answer("logbook.timeline", timeline(DAY, [long]));
    await button("Refresh").click();
    const header = view.locator(".logbook-card__header");
    await until("the card", () => view.locator(".logbook-card").count(), 1);
    const measure = () =>
      header.evaluate((element) => {
        const box = (name) =>
          element.querySelector(`.logbook-card__${name}`).getBoundingClientRect().toJSON();
        const title = element.querySelector(".logbook-card__title");
        return {
          time: box("time"),
          stripe: box("stripe"),
          title: box("title"),
          right: element.getBoundingClientRect().right,
          cut: title.scrollWidth > title.clientWidth,
        };
      });
    const closed = await measure();
    assert.ok(closed.cut);
    assert.ok(closed.title.width > 200);
    assert.ok(closed.title.left > closed.stripe.right && closed.title.right <= closed.right);
    if (width <= 768) assert.equal(closed.time.width, 0);
    else assert.ok(closed.time.width > 0 && closed.time.right <= closed.stripe.left);
    await header.focus();
    await page.keyboard.press("Enter");
    const detail = await view.locator(".logbook-card__detail").boundingBox();
    const open = await measure();
    assert.equal(open.cut, false);
    assert.equal(Math.round(detail.x), Math.round((width <= 768 ? open.stripe : open.title).left));
    assert.ok(detail.x + detail.width <= open.right);
    await shot("long-card");
    await page.keyboard.press("Space");
    await until("the title is cut again", async () => (await measure()).cut);
  },

  async "German times stay apart from the title"(tools) {
    const { view, open, answer, width, shot } = tools;
    const midnight = Date.parse(`${DAY}T00:00:00Z`);
    const early = card(1, "Review", { startMs: midnight, endMs: midnight + 10 * MINUTE });
    answer("logbook.timeline", timeline(DAY, [early]));
    // The configuration of the gateway decides the language.
    const config = { ui: { prefs: { locale: "de" } } };
    answer("config.get", { exists: true, valid: true, hash: "german", config });
    await open(ADDRESS);
    const time = view.locator(".logbook-card__time");
    await until("the range", async () => (await time.textContent()).trim(), "00:00–00:10");
    const [range, stripe] = await view
      .locator(".logbook-card__time, .logbook-card__stripe")
      .evaluateAll((parts) => parts.map((part) => part.getBoundingClientRect().toJSON()));
    if (width <= 768) assert.equal(range.width, 0);
    else assert.ok(range.width > 0 && range.right <= stripe.left);
    await shot("german");
  },
};

export default async function run(tools) {
  const { page, gateway, open, shot, width } = tools;
  const view = page.locator(".logbook");
  /** The next answers wait for the check. */
  const hold = (method) => {
    const { promise, resolve } = Promise.withResolvers();
    const before = gateway.requests.length;
    const asked = () =>
      gateway.requests.slice(before).filter((request) => request.method === method);
    gateway.answer(method, () => promise);
    return {
      count: () => asked().length,
      async asked() {
        await until(`a request for ${method}`, () => asked().length > 0);
        return asked()[0].params;
      },
      resolve: (result) => resolve({ result }),
      reject: (message) => resolve({ error: { code: "UNAVAILABLE", message } }),
    };
  };
  const given = {
    ...tools,
    view,
    slot: view.locator(".logbook__timeline"),
    button: (name) => view.getByRole("button", { name, exact: true }),
    hold,
    hasFocus: (locator) => locator.evaluate((element) => element === document.activeElement),
    answer: (method, result, error) =>
      gateway.answer(
        method,
        error ? { error: { code: "UNAVAILABLE", message: error } } : { result },
      ),
  };
  const words = process.env.LOGBOOK_CHECKS?.split(",");
  const failed = [];
  for (const [name, check] of Object.entries(checks)) {
    if (words && !words.some((word) => name.includes(word))) continue;
    gateway.reset();
    gateway.answer("logbook.status", { result: status() });
    gateway.answer("logbook.timeline", ({ day }) => ({ result: timeline(day) }));
    try {
      await open(ADDRESS);
      await view.locator(".logbook-card").first().waitFor();
      await check(given);
      console.log(`ok   ${name}`);
    } catch (error) {
      console.log(`FAIL ${name}\n     ${error.stack.slice(0, 900)}`);
      failed.push(name);
      await shot(`failed-${Object.keys(checks).indexOf(name)}`).catch(() => {});
    }
  }
  if (failed.length > 0) {
    throw new Error(`${width}: ${failed.length} checks failed: ${failed.join("; ")}`);
  }
}
