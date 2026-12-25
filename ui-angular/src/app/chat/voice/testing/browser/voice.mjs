// Dictation, Talk and the camera in the built app, in Chromium, against the mock gateway:
//   node mock/screens.mjs terminal <output folder> --path /terminal \
//     --component src/app/chat/voice/testing/browser/fixture.page.ts \
//     --script src/app/chat/voice/testing/browser/voice.mjs
// The fixture takes the place of a page. What the browser opens for voice has to be closed again,
// whatever ends it. VOICE_CHECKS=camera,left runs only the checks with these words.
import assert from "node:assert/strict";
import { installMedia, OFFER_URL, openMedia, requestsOf, scriptVoice, until } from "./support.mjs";

/** After a Talk the page keeps one audio context for its chimes, however many Talks follow. */
const closed = (page, contexts = 0) =>
  until(
    "everything is closed",
    () => openMedia(page),
    (open) => JSON.stringify(open) === JSON.stringify({ tracks: 0, contexts, peers: 0, sounds: 0 }),
  );
const CHIMES = 1;

const checks = {
  async "dictation writes what it hears and closes the microphone"(tools) {
    const { page, field, dictate, gateway, shot } = tools;
    await field.fill("Draft:");
    await dictate.focus();
    await page.keyboard.press("Enter");
    const status = page.locator(".agent-chat__dictation-status");
    await status.getByText("Listening…").waitFor();
    await until("the meter", () => status.locator("canvas").count());
    await shot("dictation");
    await page.getByRole("button", { name: "Stop and keep text" }).click();
    await until(
      "the words",
      () => field.inputValue(),
      (text) => text === "Draft: Please write the release notes.",
    );
    await status.waitFor({ state: "detached" });
    await closed(page);
    assert.equal(requestsOf(gateway, "talk.session.close").length, 1);
    await until("the button", () => dictate.isEnabled());
  },

  async "a page that is left while it writes closes the microphone"(tools) {
    const { page, dictate, gateway } = tools;
    await dictate.click();
    await page.locator(".agent-chat__dictation-status").getByText("Listening…").waitFor();
    assert.equal((await openMedia(page)).tracks, 1);
    await tools.leave();
    await closed(page);
    await until(
      "the end of the session",
      () => requestsOf(gateway, "talk.session.close").length,
      (count) => count === 1,
    );
    const heard = requestsOf(gateway, "talk.session.appendAudio").length;
    await page.waitForTimeout(400);
    assert.equal(
      requestsOf(gateway, "talk.session.appendAudio").length,
      heard,
      "it sends no sound",
    );
  },

  async "a microphone that is granted after the page was left is closed at once"(tools) {
    const { page, dictate, talk, gateway } = tools;
    await page.evaluate(() => (window.media.hold = true));
    await dictate.click();
    const status = page.locator(".agent-chat__dictation-status");
    await status.getByText("Starting microphone…").waitFor();
    await status.getByText("Waiting for microphone access.").waitFor();
    await tools.leave();
    await tools.comeBack();
    await talk.click();
    const asked = () => page.evaluate(() => window.media.held.length);
    await until("the second question", asked, (count) => count === 2);
    await tools.leave();
    await page.evaluate(() => window.media.held.forEach((grant) => grant()));
    await until(
      "both answers",
      () => page.evaluate(() => window.media.tracks.length),
      (count) => count === 2,
    );
    await closed(page, CHIMES);
    // A dictation asks for its session first, and gives it back. A Talk waits for the microphone.
    assert.equal(requestsOf(gateway, "talk.session.create").length, 1);
    await until("the end of the session", () => requestsOf(gateway, "talk.session.close").length);
    assert.equal(requestsOf(gateway, "talk.client.create").length, 0);
  },

  async "a refused microphone gives the reason and frees the buttons"(tools) {
    const { page, dictate, talk, shot } = tools;
    await page.evaluate(() => (window.media.refuse = "NotAllowedError"));
    await dictate.click();
    await page.getByRole("alert").getByText("Microphone access is blocked.").waitFor();
    await until("the button", () => dictate.isEnabled());
    await talk.click();
    const reason = page.locator("app-composer-voice-alerts app-inline-alert");
    await reason.getByText("Microphone access is blocked.").waitFor();
    await shot("refused");
    await reason.getByRole("button", { name: "Dismiss" }).click();
    await reason.waitFor({ state: "detached" });
    await page.evaluate(() => (window.media.refuse = undefined));
    await talk.click();
    await tools.listening();
    await tools.leave();
    await closed(page, CHIMES);
  },

  async "a Talk over the gateway ends with its page"(tools) {
    const { page, talk, gateway, shot } = tools;
    await talk.focus();
    await page.keyboard.press("Enter");
    await tools.listening();
    const meter = page.locator("openclaw-microphone-activity");
    await until("the level", async () => Number(await meter.getAttribute("data-level")));
    await until("sound", () => requestsOf(gateway, "talk.session.appendAudio").length);
    await shot("talk");
    const open = await openMedia(page);
    assert.ok(open.tracks === 1 && open.contexts > 0, JSON.stringify(open));
    await tools.leave();
    await closed(page, CHIMES);
    await until("the end of the session", () => requestsOf(gateway, "talk.session.close").length);
    await tools.comeBack();
    await talk.click();
    await tools.listening();
    await page.getByRole("button", { name: "Stop voice input" }).focus();
    await page.keyboard.press("Enter");
    await talk.waitFor();
    await closed(page, CHIMES);
  },

  async "a Talk that breaks says why and closes everything"(tools) {
    const { page, talk, voice } = tools;
    await talk.click();
    await tools.listening();
    const relaySessionId = voice.session();
    voice.emit({ relaySessionId, type: "error", message: "The provider ended it. token=secret-1" });
    voice.emit({ relaySessionId, type: "close", reason: "error" });
    const reason = page.locator("app-composer-voice-alerts app-inline-alert");
    await reason.getByText("The provider ended it.").waitFor();
    assert.doesNotMatch(await reason.textContent(), /secret-1/u);
    await closed(page, CHIMES);
  },

  async "the camera of a Talk is shown, changed, and closed with it"(tools) {
    const { page, talk, gateway, shot } = tools;
    tools.useProvider("webrtc");
    await talk.click();
    await tools.listening();
    const camera = page.getByRole("button", { name: "Turn camera on" });
    await camera.focus();
    await page.keyboard.press("Enter");
    const preview = page.locator(".agent-chat__video-preview video");
    const playing = () =>
      preview.evaluate(({ videoWidth, paused, muted }) => videoWidth > 0 && !paused && muted);
    await preview.waitFor();
    await until("the picture", playing);
    await shot("camera");
    const shown = () =>
      preview.evaluate(({ srcObject }) => srcObject.getVideoTracks()[0].getSettings().deviceId);
    assert.equal(await shown(), "front");
    await page.getByRole("button", { name: "Switch camera" }).click();
    await until("the other camera", shown, (device) => device === "back");
    await until("its picture", playing);
    assert.equal((await openMedia(page)).tracks, 2, "the first camera is closed");
    await page.getByRole("button", { name: "Turn camera off" }).click();
    await preview.waitFor({ state: "detached" });
    assert.equal((await openMedia(page)).tracks, 1, "only the microphone is open");
    await camera.click();
    await preview.waitFor();
    const live = await openMedia(page);
    assert.ok(live.peers === 1 && live.sounds === 1, JSON.stringify(live));
    await tools.leave();
    await closed(page, CHIMES);
    await until("the end of the session", () => requestsOf(gateway, "talk.client.close").length);
  },

  async "a camera that is refused leaves the Talk on"(tools) {
    const { page, talk } = tools;
    tools.useProvider("webrtc");
    await talk.click();
    await tools.listening();
    await page.evaluate(() => (window.media.refuse = "NotAllowedError"));
    const camera = page.getByRole("button", { name: "Turn camera on" });
    await camera.click();
    await page
      .locator("app-composer-voice-alerts app-inline-alert")
      .getByText("Camera access is blocked.")
      .waitFor();
    await until("the button", () => camera.isEnabled());
    assert.equal((await openMedia(page)).tracks, 1);
    await tools.leave();
    await closed(page, CHIMES);
  },

  async "a microphone that goes away during a Talk is reported"(tools) {
    const { page, talk, shot } = tools;
    tools.useProvider("webrtc");
    await talk.click();
    await tools.listening();
    await page.evaluate(() => window.media.tracks.at(-1).dispatchEvent(new Event("ended")));
    await page
      .locator("app-composer-voice-alerts app-inline-alert")
      .getByText("Microphone input stopped.")
      .waitFor();
    await closed(page, CHIMES);
    await shot("microphone-lost");
  },
};

const tooLong = () =>
  new Promise((_, reject) => {
    setTimeout(() => reject(new Error("The check took more than a minute.")), 60_000).unref();
  });

export default async function run(tools) {
  const { page, context, gateway, open, expectProblems } = tools;
  // The source reads sound with a ScriptProcessorNode, which Chromium calls deprecated.
  expectProblems(/ScriptProcessorNode is deprecated/u);
  await context.addInitScript(installMedia, OFFER_URL);
  const words = process.env.VOICE_CHECKS?.split(",");
  const failed = [];
  for (const [name, check] of Object.entries(checks)) {
    if (words && !words.some((word) => name.includes(word))) continue;
    gateway.reset();
    const given = {
      ...tools,
      voice: scriptVoice(gateway),
      field: page.getByRole("textbox", { name: "Message" }),
      dictate: page.getByRole("button", { name: "Dictation", exact: true }),
      talk: page.getByRole("button", { name: "Tap to talk" }),
      useProvider: (provider) => scriptVoice(gateway, provider),
      listening: () =>
        page.locator('openclaw-microphone-activity[data-status="listening"]').waitFor(),
      async leave() {
        await page.getByRole("button", { name: "Leave", exact: true }).click();
        await page.locator("app-voice-fixture-composer").waitFor({ state: "detached" });
      },
      comeBack: () => page.getByRole("button", { name: "Come back" }).click(),
    };
    try {
      // The camera of a check would be on in the next one.
      await page.evaluate(() => {
        for (const key of Object.keys(localStorage))
          if (key.startsWith("openclaw.control.settings.v1")) localStorage.removeItem(key);
      });
      await open("/terminal");
      await given.field.waitFor();
      await Promise.race([check(given), tooLong()]);
      assert.equal(await page.locator("canvas").count(), 0, "no meter is left");
      console.log(`ok   ${name}`);
    } catch (error) {
      console.log(`FAIL ${name}\n     ${error.message.slice(0, 900)}`);
      failed.push(name);
      await tools.shot(`failed-${Object.keys(checks).indexOf(name)}`).catch(() => {});
    }
  }
  if (failed.length > 0) throw new Error(`${failed.length} checks failed: ${failed.join("; ")}`);
}
