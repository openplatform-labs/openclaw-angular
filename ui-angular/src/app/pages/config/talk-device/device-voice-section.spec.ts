import {
  createNativeDeviceSettingsCapability,
  type NativeDeviceSettingsCapability,
  type NativeDeviceSettingsSnapshot,
} from "@ui/app/native-device-settings.ts";
import {
  createIosNativeDeviceSettingsSnapshot,
  createNativeDeviceSettingsSnapshot,
} from "@ui/test-helpers/native-device-settings.ts";
import { onTestFinished, vi } from "vitest";
import { flush, installToasts, waitForSettled } from "../../agents/state/testing/page-root";
import { createNativeDevice } from "../../device/testing/native-device";
import { DeviceVoiceSection } from "./device-voice-section";
import { renderTalkDevice } from "./testing/talk-device-fixture";

const MICROPHONE = "Microphone";
const PRIMARY = "Primary language";
const ADDITIONAL = "Additional languages";
const LISTENS = "Voice wake";

// A message without a host waits for the next one, which would be the one of another test.
let toasts: ReturnType<typeof installToasts>;
beforeEach(() => {
  toasts = installToasts();
});

const show = (nativeDeviceSettings: NativeDeviceSettingsCapability) =>
  renderTalkDevice(DeviceVoiceSection, { nativeDeviceSettings });

/** The real bridge, with the app on the other side of it. */
function installBridge(snapshot: NativeDeviceSettingsSnapshot | null = null) {
  const post = vi
    .fn<(message: { type: string }) => Promise<unknown>>()
    .mockResolvedValue(undefined);
  vi.stubGlobal("webkit", { messageHandlers: { openclawDeviceSettings: { postMessage: post } } });
  vi.stubGlobal("__OPENCLAW_NATIVE_DEVICE_SETTINGS__", snapshot);
  const capability = createNativeDeviceSettingsCapability()!;
  onTestFinished(() => {
    capability.dispose();
    vi.unstubAllGlobals();
  });
  return { capability, post };
}

function publish(snapshot: unknown) {
  window.dispatchEvent(
    new CustomEvent("openclaw:native-device-settings-changed", { detail: snapshot }),
  );
}

describe("the first answer of the app", () => {
  it.each(["event", "edit"])("shows its settings, sent by an %s", async (source) => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    const { capability, post } = installBridge();
    const page = show(capability);
    expect(page.titles()).toEqual(["Loading…"]);
    publish({ contract: 0 });
    flush();
    expect(page.element.querySelector("cds-toggle")).toBeNull();
    if (source === "event") {
      publish(snapshot);
    } else {
      post.mockResolvedValueOnce(snapshot);
      await capability.set("voice.wakeEnabled", false);
    }
    await waitForSettled(() => expect(page.titles()).toContain(LISTENS));
    expect(page.titles()).not.toContain("Loading…");
    expect(page.element.querySelector("h2")?.textContent.trim()).toBe("This Mac");
  });

  it("does not come from an app that is gone", async () => {
    const previous = installBridge();
    const reply = Promise.withResolvers<unknown>();
    previous.post.mockReturnValueOnce(reply.promise);
    void previous.capability.set("voice.wakeEnabled", true);
    previous.capability.dispose();

    const page = show(installBridge().capability);
    reply.resolve(createNativeDeviceSettingsSnapshot());
    await reply.promise;
    flush();
    expect(page.titles()).toEqual(["Loading…"]);

    publish(createNativeDeviceSettingsSnapshot());
    await waitForSettled(() => expect(page.titles()).toContain(LISTENS));
  });
});

describe("the settings of the app", () => {
  it("are only those that it has told about", async () => {
    const snapshot = createIosNativeDeviceSettingsSnapshot();
    snapshot.voice = { supported: true, wakeEnabled: false };
    const { capability } = createNativeDevice(snapshot);
    const page = show(capability);
    expect(page.element.querySelector("h2")?.textContent.trim()).toBe("This iPhone");
    expect(page.titles()).toEqual([LISTENS]);
    page.row(LISTENS).click();
    expect(capability.set).toHaveBeenCalledExactlyOnceWith(
      "voice.wakeEnabled",
      true,
      expect.any(Function),
    );
    expect(page.element.querySelector("cds-select, cds-button")).toBeNull();
  });

  it("say why voice wake is missing, and let it only be turned off", async () => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    snapshot.voice.supported = false;
    const { capability, publish: answer } = createNativeDevice(snapshot);
    const page = show(capability);
    expect(page.toggle(LISTENS).disabled).toBe(true);
    expect(page.row(LISTENS).textContent).toContain("macOS 26");
    page.row(LISTENS).click();
    expect(capability.set).not.toHaveBeenCalled();

    snapshot.voice.wakeEnabled = true;
    answer(snapshot);
    flush();
    expect(page.toggle(LISTENS).disabled).toBe(false);
    page.row(LISTENS).click();
    expect(capability.set).toHaveBeenCalledExactlyOnceWith(
      "voice.wakeEnabled",
      false,
      expect.any(Function),
    );

    snapshot.voice.wakeEnabled = false;
    snapshot.voice.supported = true;
    answer(snapshot);
    flush();
    expect(page.row(LISTENS).textContent).not.toContain("macOS 26");
    const phone = createIosNativeDeviceSettingsSnapshot();
    phone.voice.supported = false;
    expect(show(createNativeDevice(phone).capability).row(LISTENS).textContent).toContain(
      "Voice wake is unavailable on this device.",
    );
  });

  it("offer the chime for a reply only where the app has a moment for it", () => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    Object.assign(snapshot.voice, {
      talkStartChimeEnabled: true,
      talkEndChimeEnabled: false,
      talkReplyChimeEnabled: true,
      talkReplyChimeAvailable: false,
    });
    const { capability, publish: answer } = createNativeDevice(snapshot);
    const page = show(capability);
    const chimes = page.element.querySelector('[role="group"][aria-label="Status chimes"]')!;
    expect(
      [...chimes.querySelectorAll(".settings-subrows .settings-row__title")].map((title) =>
        title.textContent.trim(),
      ),
    ).toEqual(["Listening", "Call end", "Ready for reply"]);
    expect(page.toggle("Listening").toggled).toBe(true);
    expect(page.toggle("Call end").toggled).toBe(false);
    const reply = page.toggle("Ready for reply");
    expect([reply.toggled, reply.disabled]).toEqual([false, true]);
    expect(page.row("Ready for reply").textContent).toContain("Live is always listening");

    Object.assign(snapshot.voice, { talkReplyChimeAvailable: true });
    answer(snapshot);
    flush();
    expect([reply.toggled, reply.disabled]).toEqual([true, false]);
  });

  it("open the microphone test of the app", () => {
    const { capability } = createNativeDevice();
    const page = show(capability);
    page.button("Test microphone…", page.row("Test microphone…")).click();
    expect(capability.openPanel).toHaveBeenCalledExactlyOnceWith("microphone-test");
  });
});

describe("a change of a voice setting", () => {
  it("keeps the controls open for the next one", async () => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    snapshot.revision = 1;
    snapshot.voice.microphone.devices.push({ id: "usb", name: "USB Microphone" });
    const { capability, post } = installBridge(snapshot);
    const [first, second, third] = [0, 1, 2].map(() => Promise.withResolvers<unknown>());
    post
      .mockReturnValueOnce(first!.promise)
      .mockReturnValueOnce(second!.promise)
      .mockReturnValueOnce(third!.promise);
    const page = show(capability);
    const microphone = page.list(MICROPHONE);
    const wake = page.toggle(LISTENS);
    page.choose(MICROPHONE, "builtin");
    flush();
    expect(page.status(MICROPHONE)).toBe("saving");
    expect([page.chosen(MICROPHONE), microphone.disabled]).toEqual(["builtin", false]);
    page.choose(MICROPHONE, "usb");
    flush();
    expect(page.chosen(MICROPHONE)).toBe("usb");

    const accepted = structuredClone(snapshot);
    accepted.revision = 3;
    accepted.voice.microphone.selectedId = "usb";
    second!.resolve(accepted);
    await waitForSettled(() => expect(page.status(MICROPHONE)).toBeUndefined());
    expect(capability.snapshot?.revision).toBe(3);
    expect(page.chosen(MICROPHONE)).toBe("usb");
    expect(page.list(MICROPHONE)).toBe(microphone);

    const stale = structuredClone(snapshot);
    stale.revision = 2;
    stale.voice.microphone.selectedId = "builtin";
    first!.resolve(stale);
    page.row(LISTENS).click();
    flush();
    expect([wake.toggled, wake.disabled, page.status(LISTENS)]).toEqual([true, false, "saving"]);
    const withWake = structuredClone(accepted);
    withWake.revision = 4;
    withWake.voice.wakeEnabled = true;
    third!.resolve(withWake);
    await waitForSettled(() => expect(page.status(LISTENS)).toBeUndefined());
    expect([page.chosen(MICROPHONE), wake.toggled]).toEqual(["usb", true]);
    expect(capability.snapshot?.revision).toBe(4);
  });

  it.each([
    ["rejected", "Synthetic microphone unavailable"],
    ["unacknowledged", "OpenClaw couldn’t confirm that the app saved this setting."],
  ])("goes back when it is %s, with a message", async (outcome, message) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const snapshot = createNativeDeviceSettingsSnapshot();
    const { capability, post } = installBridge(snapshot);
    const failed = Promise.withResolvers<unknown>();
    const retry = Promise.withResolvers<unknown>();
    post.mockReturnValueOnce(failed.promise).mockReturnValueOnce(retry.promise);
    const page = show(capability);
    page.choose(MICROPHONE, "builtin");
    flush();
    expect([page.chosen(MICROPHONE), page.status(MICROPHONE)]).toEqual(["builtin", "saving"]);
    if (outcome === "rejected") {
      failed.reject(new Error(message));
    } else {
      failed.resolve({ contract: 0 });
    }
    await waitForSettled(() => expect(page.status(MICROPHONE)).toBeUndefined());
    expect(toasts()).toMatchObject([{ severity: "error", message }]);
    expect(page.chosen(MICROPHONE)).toBe("");
    expect(page.element.querySelector('[role="alert"]')).toBeNull();

    page.choose(MICROPHONE, "builtin");
    flush();
    expect([page.chosen(MICROPHONE), page.status(MICROPHONE)]).toEqual(["builtin", "saving"]);
    const accepted = structuredClone(snapshot);
    accepted.voice.microphone.selectedId = "builtin";
    retry.resolve(accepted);
    await waitForSettled(() => expect(page.status(MICROPHONE)).toBeUndefined());
    expect(page.chosen(MICROPHONE)).toBe("builtin");
    expect(toasts()).toHaveLength(1);
  });

  it("goes back also when the app refuses it before it was drawn", async () => {
    const { capability } = createNativeDevice();
    capability.set.mockImplementation(async (_key, _value, settled) => {
      settled?.(new Error("No"));
    });
    const page = show(capability);
    page.choose(MICROPHONE, "builtin");
    page.row("Send chime").click();
    await waitForSettled(() => expect(page.status(MICROPHONE)).toBeUndefined());
    expect(page.chosen(MICROPHONE)).toBe("");
    await waitForSettled(() => expect(page.toggle("Send chime").toggled).toBe(true));
  });

  it("no longer reports here after the page was left", async () => {
    const { capability, settle } = createNativeDevice();
    const page = show(capability);
    page.choose(MICROPHONE, "builtin");
    page.choose(PRIMARY, "de-DE");
    flush();
    page.destroy();
    settle(0, createNativeDeviceSettingsSnapshot(), new Error("Too late"));
    settle(1, createNativeDeviceSettingsSnapshot(), new Error("Too late"));
    await new Promise((resolve) => setTimeout(resolve));
    expect(toasts()).toEqual([]);
  });

  it("lists a chosen microphone that is not connected", () => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    snapshot.voice.microphone.selectedId = "usb-7";
    const page = show(createNativeDevice(snapshot).capability);
    expect(page.options(MICROPHONE)).toEqual(["", "builtin", "usb-7"]);
    expect(page.chosen(MICROPHONE)).toBe("usb-7");
    expect(page.row(MICROPHONE).textContent).toContain("usb-7 (disconnected)");
  });
});

describe("the languages", () => {
  it("make one of the others the primary one", () => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    snapshot.voice.locale.additional = ["de-DE"];
    const { capability } = createNativeDevice(snapshot);
    const page = show(capability);
    expect(page.options(ADDITIONAL)).toEqual([""]);
    page.choose(PRIMARY, "de-DE");
    expect(capability.set.mock.calls.map(([key, value]) => [key, value])).toEqual([
      ["voice.locale.additional", []],
      ["voice.locale.primary", "de-DE"],
    ]);
  });

  it("keep a refused choice, its reason and Retry, also after a new read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const snapshot = createNativeDeviceSettingsSnapshot();
    const { capability, post } = installBridge(snapshot);
    const page = show(capability);
    const failed = Promise.withResolvers<unknown>();
    post.mockReturnValueOnce(failed.promise);
    page.choose(PRIMARY, "de-DE");
    failed.reject(new Error("Native language write unavailable"));
    const note = () => page.element.querySelector('[role="note"]');
    await waitForSettled(() =>
      expect(note()?.textContent).toContain("Native language write unavailable"),
    );
    expect(toasts()).toMatchObject([
      { severity: "error", message: "Native language write unavailable" },
    ]);
    expect(page.element.querySelector('[role="alert"]')).toBeNull();
    expect(capability.snapshot?.voice.locale?.primary).toBe("en-US");
    capability.refresh();
    publish(snapshot);
    flush();
    expect(post).toHaveBeenLastCalledWith({ type: "status" });
    expect(page.chosen(PRIMARY)).toBe("de-DE");
    expect(note()).not.toBeNull();
    expect(toasts()).toHaveLength(1);

    const accepted = structuredClone(snapshot);
    accepted.voice.locale.primary = "de-DE";
    post.mockResolvedValueOnce(accepted);
    page.button("Retry", note()!).click();
    expect(post).toHaveBeenLastCalledWith({
      type: "set",
      key: "voice.locale.primary",
      value: "de-DE",
    });
    flush();
    expect(note()).toBeNull();
    await waitForSettled(() => expect(capability.snapshot?.voice.locale?.primary).toBe("de-DE"));
    expect([page.chosen(PRIMARY), note()]).toEqual(["de-DE", null]);
  });

  it("keep what was added across an older answer and the next change", async () => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    snapshot.voice.locale.available.push(
      { id: "fr-FR", name: "French" },
      { id: "es-ES", name: "Spanish" },
      { id: "it-IT", name: "Italian" },
    );
    const { capability, settle } = createNativeDevice(snapshot);
    const page = show(capability);
    const add = (id: string) => {
      page.choose(ADDITIONAL, id);
      flush();
    };
    const sent = (key: string) =>
      capability.set.mock.calls.filter(([name]) => name === key).at(-1)?.[1];
    const removal = (name: string) =>
      [...page.element.querySelectorAll("li cds-button")].find((button) =>
        button.textContent.includes(`Remove ${name}`),
      );
    add("de-DE");
    expect(page.chosen(ADDITIONAL)).toBe("");
    add("fr-FR");
    expect(sent("voice.locale.additional")).toEqual(["de-DE", "fr-FR"]);
    expect(removal("French")).toBeDefined();

    snapshot.voice.locale.additional = ["de-DE"];
    settle(0, snapshot);
    flush();
    add("es-ES");
    expect(sent("voice.locale.additional")).toEqual(["de-DE", "fr-FR", "es-ES"]);
    page.choose(PRIMARY, "fr-FR");
    flush();
    expect(sent("voice.locale.additional")).toEqual(["de-DE", "es-ES"]);
    snapshot.voice.locale.additional = ["de-DE", "fr-FR"];
    settle(1, snapshot);
    flush();
    expect(page.chosen(PRIMARY)).toBe("fr-FR");
    add("it-IT");
    expect(sent("voice.locale.additional")).toEqual(["de-DE", "es-ES", "it-IT"]);
    settle(capability.set.mock.calls.length - 1, snapshot, new Error("Native edit failed"));
    flush();
    expect(toasts()).toMatchObject([{ severity: "error", message: "Native edit failed" }]);
    expect([removal("Spanish"), removal("Italian")]).not.toContain(undefined);

    (removal("Italian") as HTMLElement).click();
    expect(sent("voice.locale.additional")).toEqual(["de-DE", "es-ES"]);
  });

  it("move the focus on when one is removed", async () => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    snapshot.voice.locale.available.push({ id: "fr-FR", name: "French" });
    snapshot.voice.locale.additional = ["de-DE", "fr-FR"];
    const page = show(createNativeDevice(snapshot).capability);
    const buttons = () => [...page.element.querySelectorAll<HTMLElement>("li cds-button")];
    const next = vi.spyOn(buttons()[1]!, "focus");
    buttons()[0]!.click();
    flush();
    expect(buttons()).toHaveLength(1);
    expect(next).toHaveBeenCalledOnce();
    await page.list(ADDITIONAL).updateComplete;
    const list = vi.spyOn(page.list(ADDITIONAL), "focus");
    buttons()[0]!.click();
    flush();
    expect(buttons()).toHaveLength(0);
    expect(list).toHaveBeenCalledOnce();
  });

  it("are missing when the app has none", () => {
    const snapshot: NativeDeviceSettingsSnapshot = createNativeDeviceSettingsSnapshot();
    delete snapshot.voice.locale;
    const page = show(createNativeDevice(snapshot).capability);
    expect(page.titles()).not.toContain(PRIMARY);
    expect(page.titles()).toContain(MICROPHONE);
  });
});
