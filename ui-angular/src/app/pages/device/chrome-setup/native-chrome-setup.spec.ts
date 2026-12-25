import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { NativeChromeExtensionSetupAction as Action } from "@ui/app/native-chrome-setup.ts";
import {
  createNativeDeviceSettingsCapability,
  type NativeDeviceSettingsCapability,
} from "@ui/app/native-device-settings.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createChromeExtensionSetupResult as result } from "@ui/test-helpers/chrome-extension-setup.ts";
import { createNativeDeviceSettingsSnapshot } from "@ui/test-helpers/native-device-settings.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { NativeChromeSetup } from "./native-chrome-setup";

prepareJsdomForCarbon();

const LABELS = {
  install: "Set up Chrome on this device",
  inspect: "Refresh setup status",
  verify: "Verify connection",
};
const connected = {
  action: "verify",
  phase: "ready",
  connection: { state: "connected" },
  nextAction: "none",
} as const;
const capabilities = new Set<NativeDeviceSettingsCapability>();

type Message = { type: string; action?: Action };

/** The bridge that the app puts into the page. */
function nativeBridge(
  postMessage: (message: Message) => Promise<unknown>,
  snapshot = createNativeDeviceSettingsSnapshot(),
) {
  vi.stubGlobal("__OPENCLAW_NATIVE_DEVICE_SETTINGS__", snapshot);
  vi.stubGlobal("webkit", { messageHandlers: { openclawDeviceSettings: { postMessage } } });
  const capability = createNativeDeviceSettingsCapability()!;
  capabilities.add(capability);
  return capability;
}

function bridge(answer: (message: { action: Action }) => Promise<unknown>) {
  const snapshot = createNativeDeviceSettingsSnapshot();
  return nativeBridge(
    ({ type, action }) =>
      type === "chrome-extension-setup" && action ? answer({ action }) : Promise.resolve(snapshot),
    snapshot,
  );
}

async function mount(nativeDeviceSettings: NativeDeviceSettingsCapability | null = null) {
  TestBed.resetTestingModule();
  TestBed.overrideProvider(APPLICATION_CONTEXT, { useValue: { nativeDeviceSettings } });
  const fixture = TestBed.createComponent(NativeChromeSetup);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  const setup: HTMLElement = fixture.nativeElement;
  const buttons = () => [...setup.querySelectorAll("cds-button")];
  return {
    setup,
    buttons,
    destroy: () => fixture.destroy(),
    settled: () => fixture.whenStable(),
    click: (action: Action) =>
      buttons()
        .find((button) => button.textContent?.trim() === LABELS[action])!
        .click(),
    shows: (text: string) => vi.waitFor(() => expect(setup.textContent).toContain(text)),
    labels: () => buttons().map((button) => button.textContent?.trim()),
  };
}

beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  capabilities.forEach((capability) => capability.dispose());
  capabilities.clear();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("Chrome on this device", () => {
  it("does something only when it is asked to", async () => {
    const post = vi.fn(async ({ action }: { action: Action }) =>
      result({ action, ...(action === "verify" ? connected : {}) }),
    );
    const { setup, buttons, click, shows, settled } = await mount(bridge(post));
    window.dispatchEvent(new Event("focus"));
    expect(post).not.toHaveBeenCalled();
    expect(setup.textContent).toContain("This does not install on a remote Gateway");
    click("inspect");
    await shows("Setup required on this device.");
    expect(post.mock.calls).toEqual([[{ action: "inspect" }]]);
    click("install");
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    await settled();
    await vi.waitFor(() => expect(buttons().some((button) => button.disabled)).toBe(false));
    click("verify");
    await shows("Extension connected on this device.");
    for (const text of ["Example Mac", "chrome", "18792", "does not mean eligible tabs"]) {
      expect(setup.textContent).toContain(text);
    }
    expect(post.mock.calls).toEqual(["inspect", "install", "verify"].map((action) => [{ action }]));
  });

  it("offers nothing in a browser", async () => {
    const { setup } = await mount();
    expect(setup.textContent?.trim()).toBe("");
  });

  it("does one thing at a time, and recovers from a failure", async () => {
    const pending = createDeferred<unknown>();
    const retry = createDeferred<unknown>();
    const post = vi.fn().mockReturnValueOnce(pending.promise).mockReturnValueOnce(retry.promise);
    const { setup, buttons, click, shows, settled } = await mount(bridge(post));
    click("inspect");
    click("inspect");
    expect(post).toHaveBeenCalledExactlyOnceWith({ action: "inspect" });
    await settled();
    expect(buttons().every((button) => button.disabled)).toBe(true);
    expect(setup.querySelector('[role="status"]')?.textContent).toContain(
      "Working on this device…",
    );

    pending.reject(new Error("Native setup unavailable"));
    await shows("Couldn’t finish setup.");
    click("verify");
    await settled();
    expect(setup.textContent).toContain("Working on this device…");
    expect(setup.textContent).not.toContain("Couldn’t finish setup.");
    retry.resolve(result(connected));
    await shows("Extension connected on this device.");
    expect(buttons().some((button) => button.disabled)).toBe(false);
  });

  it.each([{ actions: [] }, { actions: ["inspect"] }] as const)(
    "offers only $actions",
    async ({ actions }) => {
      const snapshot = createNativeDeviceSettingsSnapshot();
      snapshot.browser.chromeSetupActions = [...actions];
      const { labels } = await mount(nativeBridge(async () => snapshot, snapshot));
      expect(labels()).toEqual(actions.map((action) => LABELS[action]));
    },
  );

  it("does not claim a connection after the installation of an older app", async () => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    delete snapshot.browser.chromeSetupActions;
    const post = vi.fn(async ({ type }: Message) =>
      type === "install-chrome-extension"
        ? { nativeHostRegistered: true, installRequested: true, discoveredProfiles: 0 }
        : snapshot,
    );
    const { setup, labels, click, shows } = await mount(nativeBridge(post, snapshot));
    expect(labels()).toEqual([LABELS.install]);
    click("install");
    await shows("Connection has not been verified on this device.");
    expect(post).toHaveBeenCalledWith({ type: "install-chrome-extension" });
    expect(post).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "chrome-extension-setup" }),
    );
    expect(setup.textContent).not.toContain("Extension connected on this device.");
  });

  it("drops an answer that arrives on another page", async () => {
    const old = createDeferred<unknown>();
    const post = vi.fn().mockReturnValueOnce(old.promise).mockResolvedValue(result(connected));
    const capability = bridge(post);
    const first = await mount(capability);
    first.click("inspect");
    first.destroy();
    const { setup, click, shows } = await mount(capability);
    click("verify");
    await shows("Extension connected on this device.");
    old.resolve(result());
    await old.promise;
    await Promise.resolve();
    expect(setup.textContent).toContain("Extension connected on this device.");
    expect(setup.textContent).not.toContain("Setup required");
  });

  it.each(["replaced handler", "mismatched action", "malformed phase"])(
    "rejects an answer with %s",
    async (reason) => {
      const pending = createDeferred<unknown>();
      const { setup, click, shows } = await mount(bridge(() => pending.promise));
      click("inspect");
      const replacement = vi.fn();
      if (reason === "replaced handler") {
        bridge(replacement);
      }
      pending.resolve({
        ...result(),
        ...(reason === "mismatched action" ? { action: "verify" } : {}),
        ...(reason === "malformed phase" ? { phase: "unknown" } : {}),
      });
      await shows("Couldn’t finish setup.");
      expect(setup.textContent).not.toContain("Example Mac");
      if (reason === "replaced handler") {
        click("install");
        await shows("Couldn’t finish setup.");
        expect(replacement).not.toHaveBeenCalled();
      }
    },
  );
});
