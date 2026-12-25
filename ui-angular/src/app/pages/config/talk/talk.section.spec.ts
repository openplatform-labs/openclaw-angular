import { t } from "@ui/lib/reactive/i18n.ts";
import {
  choose,
  controlText,
  descriptionOf,
  optionsOf,
  press,
  rowTitled,
  textOf,
} from "../security/testing/settings-rows";
import { waitForSettled } from "../../agents/state/testing/page-root";
import { realtime, renderReadyTalk, renderTalk, TRANSCRIPTION_SCHEMA } from "./testing/render-talk";

const titlesIn = (container: ParentNode) =>
  [...container.querySelectorAll(".settings-row__title")].map(textOf);

function disclosure(container: ParentNode, title: string) {
  const summary = [...container.querySelectorAll("summary")].find((line) => textOf(line) === title);
  return summary?.parentElement instanceof HTMLDetailsElement ? summary.parentElement : undefined;
}

/** What is on the page while everything is closed. */
function visibleTitles(page: HTMLElement) {
  const copy = page.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("details").forEach((details) => details.remove());
  return titlesIn(copy);
}

const section = (page: HTMLElement, title: string) =>
  [...page.querySelectorAll(".settings-section")].find(
    (candidate) => textOf(candidate.querySelector("h2")) === title,
  );

it("locks every list while the configuration is being saved", async () => {
  const talk = await renderReadyTalk({ saving: true, speakerVoice: "marin" });
  const lists = [...talk.element.querySelectorAll("cds-select")];
  expect(lists.length).toBeGreaterThan(0);
  expect(lists.every((list) => list.disabled)).toBe(true);
  for (const picker of [talk.modelPicker(), talk.liveProviderPicker(), talk.agentPicker()]) {
    expect(picker?.disabled()).toBe(true);
  }
  const fields = [
    ...talk.element.querySelectorAll<HTMLInputElement>("app-talk-field .settings-input"),
  ];
  expect(fields.length).toBeGreaterThan(0);
  expect(fields.every((field) => field.disabled)).toBe(true);
});

it.each(["realtime", "stt-tts", "transcription"])(
  "keeps the stored mode %s and offers every mode",
  async (stored) => {
    const talk = await renderReadyTalk();
    talk.setRealtime({ mode: stored });
    const row = rowTitled(talk.element, t("talkPage.revamp.mode"));
    expect(optionsOf(row)).toEqual(
      [
        ["realtime", "Live"],
        ["stt-tts", "Speech to text + voice"],
        ["transcription", "Speech to text"],
      ].map(([value, label]) => ({ value, label, selected: value === stored })),
    );
    expect(talk.patchForm).not.toHaveBeenCalled();
    const next = stored === "stt-tts" ? "transcription" : "stt-tts";
    choose(row, next);
    expect(talk.patchForm).toHaveBeenCalledWith(realtime("mode"), next);
  },
);

it.each(["realtime", "stt-tts"])("names the settings of the agent in the mode %s", async (mode) => {
  const talk = await renderReadyTalk();
  talk.setRealtime({ mode, brain: "none" });
  const rows = titlesIn(section(talk.element, "Talk agent")!);
  expect(rows).toEqual(
    mode === "stt-tts"
      ? ["Talk agent", "Talk reply thinking level", "Talk reply fast mode"]
      : ["Talk agent", "Thinking level", "Fast mode"],
  );
});

it("keeps voice notes in live mode, and moves the settings of the other modes to a closed line", async () => {
  const talk = await renderReadyTalk({ schema: TRANSCRIPTION_SCHEMA });
  const { element } = talk;
  const voiceNotes = t("talkPage.transcription.voiceNotesTitle");
  const locale = t("talkPage.revamp.speechLocale");
  expect(visibleTitles(element)).toContain(voiceNotes);
  expect(visibleTitles(element)).not.toContain(locale);
  const split = disclosure(element, t("talkPage.revamp.split"));
  expect(split?.open).toBe(false);
  expect(titlesIn(split!)).toContain(locale);

  talk.setRealtime({ mode: "stt-tts" });
  expect(visibleTitles(element)).toEqual(expect.arrayContaining([locale, voiceNotes]));
  expect(disclosure(element, t("talkPage.revamp.split"))).toBeUndefined();
  const live = disclosure(element, t("talkPage.voiceSection.title"));
  expect(titlesIn(live!)).toContain(t("talkPage.voice.title"));
  expect(titlesIn(live!)).not.toContain(voiceNotes);
  expect(section(element, t("talkPage.revamp.voice"))).toBeDefined();

  talk.setRealtime({ mode: "transcription" });
  expect(visibleTitles(element)).toEqual(expect.arrayContaining([locale, voiceNotes]));
  expect(section(element, t("talkPage.revamp.voice"))).toBeUndefined();
});

it("shows what is ready beside the mode, and names the default agent", async () => {
  const talk = await renderReadyTalk();
  const card = () => section(talk.element, t("talkPage.revamp.modeSection"))!;
  expect(titlesIn(card())).toEqual(["Mode", "Hearing and voice"]);
  expect(controlText(rowTitled(card(), "Hearing and voice"))).toBe("OpenAI · Ready");

  talk.setRealtime({ mode: "stt-tts" });
  expect(titlesIn(card())).toEqual(["Mode", "Speech to text", "Voice"]);
  expect(controlText(rowTitled(card(), "Speech to text"))).toBe("Not configured");
  expect(controlText(rowTitled(card(), "Voice"))).toBe("General text-to-speech");

  expect(
    talk
      .agentPicker()
      ?.options()
      .map(({ label }) => label),
  ).toEqual(["Main (default)", "Main", "Helper"]);
  talk.pick(talk.agentPicker(), "helper");
  expect(talk.patchForm).toHaveBeenCalledWith(["talk", "agentId"], "helper");
});

it("keeps an agent in the list that the gateway no longer has", async () => {
  const talk = await renderReadyTalk();
  talk.setConfig({ talk: { agentId: "gone" } });
  expect(talk.agentPicker()?.value()).toBe("gone");
  talk.pick(talk.agentPicker(), "");
  expect(talk.removeFormValue).toHaveBeenCalledWith(["talk", "agentId"]);
});

it("says that the connection is missing, and asks again once it is back", async () => {
  const talk = await renderReadyTalk();
  talk.setConnection(false);
  const row = () => rowTitled(talk.element, "Hearing and voice");
  expect(controlText(row())).toBe(t("talkPage.status.unavailable"));
  expect(descriptionOf(row())).toBe(t("talkPage.status.unavailableHint"));
  talk.setConnection(true);
  expect(controlText(row())).toBe(t("common.loading"));
  await waitForSettled(() => expect(controlText(row())).toBe("OpenAI · Ready"));
  expect(talk.catalogRequest).toHaveBeenCalledTimes(2);
});

it("shows only the parts of this device while the configuration may not be read", async () => {
  const talk = renderTalk({ scopes: ["operator.read"] });
  await talk.catalogCalls(1);
  expect(talk.text()).toContain(t("configView.readRestricted"));
  expect(titlesIn(talk.element)).toEqual(
    expect.arrayContaining([t("talkPage.chimeStart"), t("talkPage.chimeEnd")]),
  );
  expect(titlesIn(talk.element)).not.toContain(t("talkPage.revamp.mode"));
  expect(talk.element.querySelector("details")).toBeNull();
});

it.each(["realtime", "stt-tts"])(
  "reveals the voice id among the rest in the mode %s",
  async (mode) => {
    const talk = await renderReadyTalk({
      schema: {
        type: "object",
        properties: {
          talk: {
            type: "object",
            properties: {
              realtime: { type: "object", properties: { speakerVoiceId: { type: "string" } } },
            },
          },
        },
      },
    });
    talk.setRealtime({ mode, speakerVoiceId: "legacy-voice" });
    const details = disclosure(talk.element, t("talkPage.revamp.advanced"))!;
    const content = details.querySelector("summary")!.nextElementSibling!;
    const scroll = vi.fn();
    Object.assign(content, { scrollIntoView: scroll });
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: mode === "realtime" })),
    );
    try {
      press(details.querySelector("summary")!);
      await waitForSettled(() =>
        expect(scroll).toHaveBeenCalledExactlyOnceWith({
          block: "nearest",
          behavior: mode === "realtime" ? "instant" : "smooth",
        }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
    await waitForSettled(() =>
      expect([...content.querySelectorAll("input")].map(({ value }) => value)).toContain(
        "legacy-voice",
      ),
    );
    expect(content.querySelector(".config-advanced-disclosure")).toBeNull();
  },
);
