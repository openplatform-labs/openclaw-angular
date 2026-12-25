import { t } from "@ui/lib/reactive/i18n.ts";
import { waitForSettled } from "../../agents/state/testing/page-root";
import { optionsOf, rowTitled } from "../security/testing/settings-rows";
import { commit, renderReadyTalk, renderTalk, type RenderedTalk } from "./testing/render-talk";

const COMMAND = "tts-local-cli";

const split = (provider?: string, providers?: Record<string, unknown>) => ({
  talk: { realtime: { mode: "stt-tts" }, provider, providers },
});

const option = (talk: RenderedTalk, value: string) =>
  talk
    .speechPicker()
    ?.options()
    .find((candidate) => candidate.value === value);

const providerField = (talk: RenderedTalk) =>
  talk.element.querySelector<HTMLInputElement>('app-talk-split-voice input[aria-label="Provider"]');

it("blocks the providers that the gateway would reject", async () => {
  const talk = await renderReadyTalk();
  talk.setConfig(split("a", { a: {}, b: {} }));
  expect(option(talk, "")?.disabled).toBe(true);
  expect(option(talk, COMMAND)?.disabled).not.toBe(true);
  talk.pick(talk.speechPicker(), COMMAND);
  expect(talk.patchForm.mock.calls).toEqual([
    [["talk", "providers", COMMAND], { args: [] }],
    [["talk", "provider"], COMMAND],
  ]);
  talk.patchForm.mockClear();

  talk.setConfig(split(undefined, { [COMMAND]: { command: "speak" } }));
  expect(option(talk, "a")).toBeUndefined();
  talk.pick(talk.speechPicker(), COMMAND);
  expect(talk.patchForm.mock.calls).toEqual([[["talk", "provider"], COMMAND]]);

  talk.setConfig(split(undefined, { a: {} }));
  expect(option(talk, "")?.disabled).toBe(false);
  expect(option(talk, "")?.description).toBeUndefined();
});

it("keeps empty arguments of the command", async () => {
  const talk = await renderReadyTalk();
  const args = ["--voice", "", "--text", "{{Text}}"];
  talk.setConfig(split(COMMAND, { [COMMAND]: { args } }));
  const editor = () =>
    talk.element.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Arguments (one per line)"]',
    );
  expect(editor()?.value).toBe(args.join("\n"));
  commit(editor(), args.join("\n"));
  expect(talk.patchForm).not.toHaveBeenCalled();
  commit(editor(), "--voice\n\n--text\nHello\n");
  expect(talk.patchForm).toHaveBeenCalledWith(
    ["talk", "providers", COMMAND, "args"],
    ["--voice", "", "--text", "Hello", ""],
  );
});

async function renderSplitProvider(provider: string): Promise<RenderedTalk> {
  const talk = await renderReadyTalk({
    catalogRequest: (_, catalog) => ({
      ...catalog,
      speech: {
        providers: [
          { id: "microsoft", label: "Microsoft", aliases: ["edge"], configured: true },
          { id: "openai", label: "OpenAI", configured: false },
        ],
      },
    }),
  });
  talk.setConfig(split(provider));
  return talk;
}

it("shows a stored alias as its provider without changing the draft", async () => {
  const talk = await renderSplitProvider("edge");
  expect(talk.speechPicker()?.value()).toBe("microsoft");
  expect(option(talk, "microsoft")).toMatchObject({
    label: "Microsoft",
    description: t("talkPage.status.configured"),
    disabled: false,
  });
  expect(talk.patchForm).not.toHaveBeenCalled();
  expect(talk.removeFormValue).not.toHaveBeenCalled();
});

it("keeps and edits a provider that the catalog does not have", async () => {
  const talk = await renderSplitProvider("example-voice");
  expect(option(talk, talk.speechPicker()?.value() ?? "")?.label).toBe("Custom…");
  expect(providerField(talk)?.value).toBe("example-voice");
  commit(providerField(talk), "example-voice-next");
  expect(talk.patchForm).toHaveBeenCalledWith(["talk", "provider"], "example-voice-next");
});

it("stores the chosen provider of the catalog", async () => {
  const talk = await renderSplitProvider("edge");
  talk.pick(talk.speechPicker(), "openai");
  expect(talk.patchForm).toHaveBeenCalledExactlyOnceWith(["talk", "provider"], "openai");
});

it("edits and clears the provider when the catalog fails, and keeps what is typed", async () => {
  const talk = renderTalk({
    catalogRequest: () => Promise.reject(new Error("catalog unavailable")),
  });
  talk.setConfig(split("elevenlabs"));
  await waitForSettled(() => expect(talk.text()).toContain("catalog unavailable"));
  const field = providerField(talk);
  expect(field).toMatchObject({ disabled: false, value: "elevenlabs", placeholder: "Default" });
  field!.value = "openai";
  talk.setConfig({ talk: { ...split("elevenlabs").talk, silenceTimeoutMs: 1500 } });
  expect(talk.field(t("talkPage.revamp.silenceBeforeSend"))?.value).toBe("1500");
  expect(providerField(talk)).toBe(field);
  expect(field?.value).toBe("openai");
  commit(field, "openai");
  expect(talk.patchForm).toHaveBeenCalledWith(["talk", "provider"], "openai");
  commit(field, "");
  expect(talk.removeFormValue).toHaveBeenCalledWith(["talk", "provider"]);
});

it("shows stored switches as On or Off, not Default", async () => {
  const talk = await renderReadyTalk();
  talk.setConfig({
    talk: { realtime: { mode: "stt-tts" }, interruptOnSpeech: false, consultFastMode: true },
  });
  const chosen = (label: string) =>
    optionsOf(rowTitled(talk.element, label)).find(({ selected }) => selected)?.value;
  expect(chosen(t("talkPage.revamp.interrupt"))).toBe("false");
  expect(chosen(t("talkPage.revamp.replyFast"))).toBe("true");
});
