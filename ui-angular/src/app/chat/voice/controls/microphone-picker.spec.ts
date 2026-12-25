import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { i18n, t } from "@ui/i18n/index.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { focused, press, renderPage } from "../../../shared/floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { MicrophonePicker } from "./microphone-picker";
import { pickerFixture } from "./testing/voice-fixture";

registerEnglishCatalog(registerChatComposerEnglish);
prepareJsdomForPopovers();
beforeEach(() => i18n.setLocale("en"));

const copy = (key: string) => t(`chat.composer.${key}`);
const studio = { deviceId: "studio-mic", label: "Studio microphone" };
const headset = { deviceId: "headset", label: "USB headset" };

@Component({
  imports: [MicrophonePicker],
  template: `<app-microphone-picker [picker]="picker()" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly picker = signal<MicrophonePickerProps>(pickerFixture());
}

/** Opens and closes as the owner of the microphones does. */
async function render(overrides: Partial<MicrophonePickerProps> = {}) {
  const page = await renderPage(Host);
  const update = async (next: Partial<MicrophonePickerProps>) => {
    page.host.picker.update((picker) => ({ ...picker, ...next }));
    await page.settle();
  };
  const onOpen = vi.fn(() => page.host.picker.update((picker) => ({ ...picker, open: true })));
  const onClose = vi.fn(() => page.host.picker.update((picker) => ({ ...picker, open: false })));
  const onSelect = vi.fn();
  await update({ onOpen, onClose, onSelect, ...overrides });
  const trigger = page.get(".chat-talk-input-picker__trigger");
  const picker = page.get("app-microphone-picker");
  const items = () => [...picker.querySelectorAll<HTMLElement>(".chat-talk-input-picker__item")];
  const capabilities = () => [
    ...picker.querySelectorAll<HTMLButtonElement>(".chat-talk-input-picker__capability"),
  ];
  /** The rows are a chunk of their own. */
  const loaded = async () => {
    await vi.waitFor(async () => {
      await page.settle();
      expect(picker.textContent).toContain(copy("microphoneInput"));
    });
    await page.settle();
  };
  return {
    ...page,
    capabilities,
    items,
    loaded,
    onClose,
    onOpen,
    onSelect,
    picker,
    trigger,
    update,
    async open() {
      trigger.click();
      await loaded();
    },
    text: (name: string) =>
      picker.querySelector(`.chat-talk-input-picker__${name}`)?.textContent?.trim(),
  };
}

it("lets the focus follow into the rows once they are loaded, and back to the arrow", async () => {
  const view = await render({ devices: [studio] });
  view.trigger.focus();
  press("ArrowDown");
  expect(view.onOpen).toHaveBeenCalledOnce();
  await view.loaded();
  expect(view.picker.hasAttribute("open")).toBe(true);
  expect(view.items().map((item) => item.getAttribute("role"))).toEqual([
    "menuitemradio",
    "menuitemradio",
  ]);
  await vi.waitFor(() => expect(focused()).toBe(view.items()[0]));
  press("Escape");
  await view.settle();
  expect(view.onClose).toHaveBeenCalledOnce();
  expect(view.picker.hasAttribute("open")).toBe(false);
  expect(focused()).toBe(view.trigger);
});

it("marks the chosen microphone, keeps the focused row, and reports another choice", async () => {
  const view = await render({ devices: [studio, headset], selectedDeviceId: studio.deviceId });
  await view.open();
  expect(view.items().map((item) => item.textContent?.trim())).toEqual([
    copy("systemDefaultMicrophone"),
    studio.label,
    headset.label,
  ]);
  const checked = () => view.items().map((item) => item.getAttribute("aria-checked"));
  expect(checked()).toEqual(["false", "true", "false"]);
  const row = view.items()[1];
  row?.focus();
  await view.update({ selectedDeviceId: headset.deviceId });
  expect(view.items()[1]).toBe(row);
  expect(focused()).toBe(row);
  expect(checked()).toEqual(["false", "false", "true"]);
  view.items()[0]?.click();
  await view.settle();
  expect(view.onSelect).toHaveBeenCalledExactlyOnceWith("");
  expect(view.onClose).toHaveBeenCalled();
});

describe("what Talk and dictation need", () => {
  it.each([
    [undefined, "realtimeTalkProviderUnavailable"],
    ["speech", "splitTalkSpeechUnavailable"],
    ["transcription", "dictationProviderUnavailableShort"],
    ["both", "splitTalkProvidersUnavailable"],
  ] as const)("says why Talk is unavailable (%s)", async (splitTalkMissing, reason) => {
    const view = await render({
      issue: "none-found",
      realtimeStatus: "unavailable",
      splitTalkMissing,
    });
    await view.open();
    const [row] = view.capabilities();
    expect(row?.textContent).toContain(copy("realtimeTalkCapability"));
    expect(row?.textContent).toContain(copy(reason));
    expect(row?.disabled).toBe(true);
    expect(row?.querySelector(".chat-talk-input-picker__capability-alert")).not.toBeNull();
    expect(view.text("settings")).toBeUndefined();
  });

  it("opens the settings of each and stays open", async () => {
    const onOpenTalkSettings = vi.fn();
    const onOpenDictationSettings = vi.fn();
    const view = await render({
      devices: [studio],
      realtimeStatus: "unavailable",
      dictationStatus: "unavailable",
      onOpenTalkSettings,
      onOpenDictationSettings,
    });
    await view.open();
    const [talk, dictation] = view.capabilities();
    expect(view.capabilities().map((row) => row.getAttribute("role"))).toEqual([
      "menuitem",
      "menuitem",
    ]);
    expect(talk?.textContent).toContain(copy("configureCapability"));
    talk?.click();
    expect(onOpenTalkSettings).toHaveBeenCalledOnce();
    expect(onOpenDictationSettings).not.toHaveBeenCalled();
    dictation?.click();
    expect(onOpenDictationSettings).toHaveBeenCalledOnce();
    await view.settle();
    expect(view.picker.hasAttribute("open")).toBe(true);
    expect(view.onSelect).not.toHaveBeenCalled();
  });

  it("asks once for a key that both need", async () => {
    const onConfigureApiKey = vi.fn();
    const view = await render({
      realtimeStatus: "unavailable",
      dictationStatus: "unavailable",
      apiKeyProviders: { talk: "openai", dictation: "openai" },
      onConfigureApiKey,
    });
    await view.open();
    expect(view.capabilities()).toHaveLength(1);
    expect(view.capabilities()[0]?.textContent).toContain(
      "Talk and Dictation need an OpenAI API key.",
    );
    view.capabilities()[0]?.click();
    expect(onConfigureApiKey).toHaveBeenCalledExactlyOnceWith("openai");
  });

  it("starts a Talk when a run took the place of its button", async () => {
    const onStartTalk = vi.fn();
    const view = await render({ devices: [studio], onStartTalk });
    await view.open();
    const row = [...view.picker.querySelectorAll<HTMLElement>("[role=menuitem]")].find(
      (item) => item.textContent?.trim() === copy("realtimeTalkCapability"),
    );
    row?.click();
    expect(onStartTalk).toHaveBeenCalledOnce();
  });
});

describe("microphones that cannot be used", () => {
  it.each([
    ["none-found", "microphoneNoneFound", "note"],
    ["list-unsupported", "microphoneListUnsupported", "note"],
    ["permission-blocked", "microphonePermissionBlocked", "alert"],
    ["busy", "microphoneBusy", "alert"],
    ["page-inactive", "microphonePageInactive", "alert"],
    ["failed", "microphoneAccessFailed", "alert"],
  ] as const)("says %s instead of a list", async (issue, message, place) => {
    const view = await render({ issue, voiceActive: true });
    await view.open();
    expect(view.items()).toHaveLength(0);
    const element = view.picker.querySelector(`.chat-talk-input-picker__${place}`);
    expect(element?.textContent?.trim()).toBe(copy(message));
    expect(element?.getAttribute("role")).toBe("status");
    // Without a row the menu would close at once.
    expect(element?.closest<HTMLButtonElement>('[role="menuitem"]')?.disabled).toBe(true);
    expect(view.host.picker().open).toBe(true);
    expect(view.picker.textContent).not.toContain(copy("microphoneAppliesNextSession"));
  });

  it("keeps the list beside a problem, and says when a choice takes effect", async () => {
    const view = await render({ devices: [headset], issue: "busy", voiceActive: true });
    await view.open();
    expect(view.items()).toHaveLength(2);
    expect(view.text("alert")).toBe(copy("microphoneBusy"));
    expect(view.text("note")).toBe(copy("microphoneAppliesNextSession"));
    await view.update({ loading: true });
    expect(view.items()).toHaveLength(1);
    expect(view.picker.textContent).toContain(t("common.loading"));
  });
});
