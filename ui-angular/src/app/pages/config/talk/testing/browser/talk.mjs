// The Talk settings in the built app, in Chromium, against the mock gateway:
//   node mock/screens.mjs config <output folder> --path /settings/talk \
//     --script src/app/pages/config/talk/testing/browser/talk.mjs
// After ui/src/e2e/talk-settings-redesign.e2e.test.ts, with the keyboard, failures and a lost
// connection. TALK_CHECKS=mode,wake runs only the checks with these words.
import assert from "node:assert/strict";
import { catalog, configOf, createConfig, refused, until } from "./support.mjs";

const MODES = {
  realtime: { label: "Live", heading: "Live voice" },
  "stt-tts": { label: "Speech to text + voice", heading: "Voice" },
  transcription: { label: "Speech to text", heading: "Speech to text" },
};

const checks = {
  ...Object.fromEntries(
    Object.keys(MODES).map((mode) => [
      `the mode ${mode} shows its own settings first`,
      (tools) => showsMode(tools, mode),
    ]),
  ),

  async "the mode is chosen by keyboard and stored with everything else"(tools) {
    const { page, talk, start, shot } = tools;
    const config = await start("realtime");
    const mode = talk.getByRole("combobox", { name: "Mode", exact: true });
    await mode.focus();
    await page.keyboard.type("Speech to text + v");
    const change = await config.change();
    const wanted = configOf("stt-tts");
    assert.deepEqual(change.config, wanted);
    await shot("saving");
    const parts = await heights(talk);
    change.store();
    await until("a free list", () => mode.isEnabled());
    await until(
      "the focus on the list",
      () => focusedLabel(page),
      (label) => label === "Mode",
    );
    assert.deepEqual(await heights(talk), parts, "saving moves nothing");
    await tools.open("/settings/talk");
    await talk.getByRole("heading", { name: "Voice", exact: true }).waitFor();
    assert.equal(config.sent(), 1);
  },

  async "a number is checked, and a refused change can be made again"(tools) {
    const { page, talk, start, shot, expectProblems } = tools;
    expectProblems(/UNAVAILABLE|disk/u);
    const config = await start("stt-tts");
    const silence = talk.getByRole("spinbutton", {
      name: "Silence before sending (ms)",
      exact: true,
    });
    assert.equal(await silence.inputValue(), "1700");
    await silence.fill("0");
    await silence.press("Enter");
    await until("a marked number", () => silence.getAttribute("aria-invalid"));
    await page.waitForTimeout(300);
    assert.equal(config.sent(), 0);
    await silence.fill("2500");
    await silence.press("Enter");
    const first = await config.change();
    assert.equal(first.config.talk.silenceTimeoutMs, 2500);
    first.refuse("The disk of the gateway is full.");
    await page.getByText("The disk of the gateway is full.").first().waitFor();
    await until("a free field", () => silence.isEnabled());
    await shot("refused");
    await until(
      "the focus on the field",
      () => focusedLabel(page),
      (label) => label === "Silence before sending (ms)",
    );
  },

  async "the catalog loads, fails and comes back without moving the page"(tools) {
    const { page, gateway, talk, start, shot, expectProblems } = tools;
    expectProblems(/Synthetic/u);
    await start("realtime", () => gateway.answer("talk.catalog", { pending: true }));
    const readiness = talk.locator("app-talk-readiness-row");
    await readiness.getByText("Loading").waitFor();
    assert.doesNotMatch(await readiness.textContent(), /Not configured/u);
    const card = talk.locator(".settings-section").first();
    const { height } = await card.boundingBox();
    const again = () => page.evaluate(() => window.dispatchEvent(new Event("focus")));
    gateway.answer("talk.catalog", refused("Synthetic Talk catalog failure"));
    await again();
    await readiness.getByText("Synthetic Talk catalog failure").waitFor();
    assert.match(await readiness.textContent(), /Unavailable/u);
    await shot("catalog-failed");
    gateway.answer("talk.catalog", { result: catalog });
    await again();
    await readiness.getByText("OpenAI · Ready").waitFor();
    const ready = (await card.boundingBox()).height;
    assert.ok(Math.abs(ready - height) <= 1, `loading ${height}, ready ${ready}`);
  },

  async "without a connection it says so, and reads again afterwards"(tools) {
    const { gateway, talk, start, shot, expectProblems } = tools;
    expectProblems(/WebSocket connection to/u);
    await start("realtime");
    const readiness = talk.locator("app-talk-readiness-row");
    const reads = () => gateway.requests.filter(({ method }) => method === "talk.catalog").length;
    const before = reads();
    gateway.drop();
    await readiness.getByText("Connect to the Gateway").waitFor();
    assert.doesNotMatch(await readiness.textContent(), /Not configured/u);
    await shot("offline");
    gateway.restore();
    await readiness.getByText("OpenAI · Ready").waitFor({ timeout: 20_000 });
    assert.ok(reads() > before);
  },

  async "wake words are saved while typing, refused, and kept without a connection"(tools) {
    const { page, gateway, talk, start, shot, expectProblems } = tools;
    expectProblems(/WebSocket connection to|UNAVAILABLE|Too many/u);
    await start("realtime");
    const words = talk.getByRole("textbox", { name: "Trigger words", exact: true });
    const editor = talk.locator("app-wake-words-editor");
    await until(
      "the words",
      () => words.inputValue(),
      (value) => value === "openclaw",
    );
    const sent = () =>
      gateway.requests
        .filter(({ method }) => method === "voicewake.set")
        .map(({ params }) => params.triggers);
    let finish;
    gateway.answer("voicewake.set", () => new Promise((resolve) => (finish = resolve)));
    await words.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type("\nhey molty");
    await until("one request", sent, (all) => all.length === 1);
    assert.deepEqual(sent()[0], ["openclaw", "hey molty"]);
    // What is typed while it saves follows in one request.
    await page.keyboard.type("!");
    await page.waitForTimeout(600);
    assert.equal(sent().length, 1);
    finish({ result: { triggers: ["openclaw", "hey molty"] } });
    await until("the next request", sent, (all) => all.length === 2);
    assert.deepEqual(sent()[1], ["openclaw", "hey molty!"]);
    assert.equal(await words.inputValue(), "openclaw\nhey molty!");
    finish(refused("Too many wake words."));
    const alert = editor.locator("app-inline-alert");
    await alert.getByText("Too many wake words.").waitFor();
    assert.equal(await words.inputValue(), "openclaw\nhey molty!", "the text stays");
    await shot("wake-words-refused");

    gateway.answer("voicewake.set", ({ triggers }) => ({ result: { triggers } }));
    await alert.getByRole("button", { name: "Retry" }).focus();
    await page.keyboard.press("Enter");
    await alert.waitFor({ state: "detached" });
    await until(
      "the focus in the field",
      () => focusedLabel(page),
      (label) => label === "Trigger words",
    );
    assert.equal(sent().length, 3);

    await words.press("ControlOrMeta+End");
    await page.keyboard.type("?");
    gateway.drop();
    const retry = alert.getByRole("button", { name: "Retry" });
    await retry.waitFor();
    assert.equal(await retry.isDisabled(), true, "nothing can be sent without a connection");
    assert.equal(await words.inputValue(), "openclaw\nhey molty!?");
    gateway.restore();
    await until("a way to send it", () => retry.isEnabled(), Boolean, 20_000);
    assert.equal(sent().length, 3, "nothing is sent by itself");
    await retry.click();
    await alert.waitFor({ state: "detached" });
    assert.deepEqual(sent()[3], ["openclaw", "hey molty!?"]);
  },

  async "leaving the page ends its reads"(tools) {
    const { page, gateway, start } = tools;
    await start("realtime");
    await page.evaluate(() => {
      history.pushState(null, "", "/activity");
      window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    });
    await page.locator(".talk-page").waitFor({ state: "detached" });
    await page.waitForTimeout(300);
    const reads = () => gateway.requests.filter(({ method }) => method === "talk.catalog").length;
    const before = reads();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(400);
    assert.equal(reads(), before);
  },
};

async function showsMode({ page, talk, start, shot, width }, mode) {
  const config = await start(mode);
  assert.equal(await talk.getByRole("heading", { name: "Conversation mode" }).count(), 1);
  const list = talk.getByRole("combobox", { name: "Mode", exact: true });
  const chosen = await list.evaluate((element) =>
    (element.selectedOptions?.[0]?.textContent ?? element.textContent).trim(),
  );
  assert.equal(chosen, MODES[mode].label);
  const heading = (name) => talk.getByRole("heading", { name, exact: true });
  const live = talk.locator("app-talk-live-voice");
  const other = talk.locator("details").filter({
    has: page.locator("summary", {
      hasText: mode === "realtime" ? MODES["stt-tts"].label : MODES.realtime.heading,
    }),
  });
  await heading(MODES[mode].heading).first().waitFor();
  assert.equal(await other.getAttribute("open"), null);
  assert.equal(await live.locator(".settings-section").isVisible(), mode === "realtime");
  if (mode === "transcription") assert.equal(await heading("Voice").count(), 0);
  if (mode === "realtime") assert.equal(await heading("Voice").isVisible(), false);
  await shot(mode);
  if (mode !== "realtime") {
    await other.locator(":scope > summary").focus();
    await page.keyboard.press("Enter");
  }
  await until(
    "the stored live voice",
    () => live.innerText(),
    (text) => text.includes("saved-live-model") && text.includes("OpenAI"),
  );
  const route = live.getByText("ChatGPT sign-in · saved-live-model", { exact: true });
  await route.waitFor();
  assert.equal(await route.locator("input, select, button").count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  assert.equal(config.sent(), 0, "looking changes nothing");
}

/** Without what a closed disclosure hides, which may have any size. */
const heights = (talk) =>
  talk
    .locator(".settings-section, .settings-disclosure")
    .evaluateAll((parts) =>
      parts
        .filter((part) => part.checkVisibility())
        .map((part) => Math.round(part.getBoundingClientRect().height)),
    );

/** The name of the field with the focus, also inside a Carbon element. */
const focusedLabel = (page) =>
  page.evaluate(() => {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
    const label = element?.getAttribute("aria-label") ?? element?.labels?.[0]?.textContent;
    return label?.trim() ?? element?.tagName;
  });

export default async function run(tools) {
  const { page, gateway, open } = tools;
  const talk = page.locator(".talk-page");
  const words = process.env.TALK_CHECKS?.split(",");
  const failed = [];
  for (const [name, check] of Object.entries(checks)) {
    if (words && !words.some((word) => name.includes(word))) continue;
    gateway.reset();
    const start = async (mode, before = () => {}) => {
      const config = createConfig(gateway, mode);
      before();
      await open("/settings/talk");
      await talk.getByRole("heading").first().waitFor();
      return config;
    };
    try {
      await check({ ...tools, talk, start });
      console.log(`ok   ${name}`);
    } catch (error) {
      console.log(`FAIL ${name}\n     ${error.message.slice(0, 900)}`);
      failed.push(name);
      await tools.shot(`failed-${Object.keys(checks).indexOf(name)}`).catch(() => {});
    }
  }
  if (failed.length > 0) throw new Error(`${failed.length} checks failed: ${failed.join("; ")}`);
}
