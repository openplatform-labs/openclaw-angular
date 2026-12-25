import {
  createIosNativeDeviceSettingsSnapshot,
  createNativeDeviceSettingsSnapshot,
  createTauriDeviceSettingsSnapshot,
} from "@ui/test-helpers/native-device-settings.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { NativeDeviceSettingsSnapshot } from "@ui/app/native-device-settings.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { typeInto } from "../../shared/model/testing/carbon-fields";
import { createNativeDevice, openDevicePage } from "./testing/native-device";

prepareJsdomForCarbon();

type Page = Awaited<ReturnType<typeof openDevicePage>>;
type CookieSync = ReturnType<typeof createNativeDeviceSettingsSnapshot>["browser"]["cookieSync"];

const HOSTING = "Keep OpenClaw running when the app is closed";

beforeEach(() => i18n.setLocale("en"));
afterEach(() => vi.useRealTimers());

async function open(
  snapshot?: NativeDeviceSettingsSnapshot | null,
  routeId?: "device" | "device-permissions",
) {
  const native = createNativeDevice(snapshot);
  const page = await openDevicePage(native.capability, routeId);
  return {
    ...page,
    ...native,
    set: native.capability.set,
    async render(next: NativeDeviceSettingsSnapshot) {
      native.publish(next);
      await page.settled();
    },
  };
}

const isSaving = (page: Page, title: string) =>
  page.row(title).querySelector("app-switch")?.getAttribute("aria-busy") === "true";

const choose = async (page: Page, title: string, value: string) => {
  const list = page.row(title).querySelector("cds-select")!;
  const item = [...list.querySelectorAll("cds-select-item")].find(
    (candidate) => candidate.dataset["value"] === value,
  )!;
  list.value = item.value;
  list.dispatchEvent(
    new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: item.value } }),
  );
  await page.settled();
};

const selected = (page: Page, title: string) => {
  const list = page.row(title).querySelector("cds-select")!;
  return [...list.querySelectorAll("cds-select-item")].find((item) => item.value === list.value)
    ?.dataset["value"];
};

const visible = (element: Element | undefined) => {
  const copy = element?.cloneNode(true) as Element | undefined;
  copy?.querySelectorAll(".sr-only").forEach((hidden) => hidden.remove());
  return copy?.textContent?.trim();
};

describe("this device", () => {
  it.each(["device", "device-permissions"] as const)(
    "waits for the first answer of the app on %s",
    async (routeId) => {
      const { page, render } = await open(null, routeId);
      expect(page.textContent).toContain("Loading app settings…");
      expect(page.querySelector("cds-toggle")).toBeNull();
      await render(createNativeDeviceSettingsSnapshot());
      expect(page.textContent).not.toContain("Loading app settings…");
      expect(page.querySelector("cds-toggle")).not.toBeNull();
    },
  );

  it("says in a browser that only the app has these settings", async () => {
    const { page } = await openDevicePage(null);
    expect(page.querySelector('[role="status"]')?.textContent?.trim()).toBeTruthy();
    expect(page.querySelector("cds-toggle, cds-button")).toBeNull();
  });

  it.each([
    [createNativeDeviceSettingsSnapshot(), "macos"],
    [createIosNativeDeviceSettingsSnapshot(), "ios"],
    [createTauriDeviceSettingsSnapshot("windows"), "windows"],
  ])("leads to the documentation of its system", async (snapshot, platform) => {
    const { page } = await open(snapshot);
    const link = page.querySelector<HTMLElementTagNameMap["cds-link"]>(".page-subtitle cds-link");
    expect(link?.href).toBe(`https://docs.openclaw.ai/platforms/${platform}`);
    expect(page.querySelector("h1")?.textContent?.trim()).toBeTruthy();
  });

  it("follows what the app has stored", async () => {
    const { page, set, render, toggle, flip } = await open();
    const title = "Native experience (experimental)";
    const experience = toggle(title);
    expect(experience.toggled).toBe(false);
    await flip(title);
    expect(set).toHaveBeenCalledExactlyOnceWith("app.nativeExperienceEnabled", true);
    const saved = createNativeDeviceSettingsSnapshot();
    saved.app.nativeExperienceEnabled = true;
    await render(saved);
    expect(experience.toggled).toBe(true);
    await flip(title);
    expect(set).toHaveBeenLastCalledWith("app.nativeExperienceEnabled", false);
    // The app has refused it.
    await render(saved);
    expect(experience.toggled).toBe(true);
    delete saved.app.nativeExperienceEnabled;
    await render(saved);
    expect(page.textContent).not.toContain(title);
  });

  it("returns to the stored choice of a list when the app keeps it", async () => {
    const page = await open();
    await choose(page, "Dock icon", "origami");
    expect(page.set).toHaveBeenCalledExactlyOnceWith("app.iconStyle", "origami");
    expect(selected(page, "Dock icon")).toBe("origami");
    await page.render(createNativeDeviceSettingsSnapshot());
    expect(selected(page, "Dock icon")).toBe("paper");
  });

  it("explains why Launch at login could not be changed", async () => {
    const { set, settle, settled, toggle, flip, alert, row } = await open();
    const title = "Launch at login";
    const login = row(title);
    await flip(title);
    expect(set).toHaveBeenCalledExactlyOnceWith("app.launchAtLogin", true, expect.any(Function));
    settle(
      0,
      createNativeDeviceSettingsSnapshot(),
      new Error("Check OpenClaw in System Settings → General → Login Items and try again."),
    );
    await settled();
    expect(alert(title)).toContain("Login Items");
    expect(toggle(title).toggled).toBe(false);

    await flip(title);
    expect(alert(title)).toBe("");
    const enabled = createNativeDeviceSettingsSnapshot();
    enabled.app.launchAtLogin = true;
    settle(1, enabled);
    await settled();
    expect(alert(title)).toBe("");
    expect(toggle(title).toggled).toBe(true);
    expect(row(title)).toBe(login);
  });

  it.each(["Launch at login", "Show Dock icon"])(
    "goes back when the app refuses at once: %s",
    async (title) => {
      const { set, settle, toggle, flip } = await open();
      const before = toggle(title).toggled;
      set.mockImplementation(async () => settle(0, undefined, new Error("Refused")));
      await flip(title);
      expect(set).toHaveBeenCalledOnce();
      expect(toggle(title).toggled).toBe(before);
    },
  );

  it("holds the switch for the gateway until it has started or stopped", async () => {
    const page = await open();
    const { set, settle, settled, render, toggle, flip, alert } = page;
    const hosting = page.row(HOSTING);
    await flip(HOSTING);
    expect(set).toHaveBeenCalledExactlyOnceWith(
      "app.keepGatewayRunning",
      true,
      expect.any(Function),
    );
    expect(isSaving(page, HOSTING)).toBe(true);
    await flip(HOSTING);
    expect(set).toHaveBeenCalledOnce();

    const saved = createNativeDeviceSettingsSnapshot();
    saved.app.keepGatewayRunning = true;
    settle(0, saved);
    await settled();
    expect(isSaving(page, HOSTING)).toBe(false);
    expect(toggle(HOSTING).toggled).toBe(true);

    await flip(HOSTING);
    expect(set).toHaveBeenLastCalledWith("app.keepGatewayRunning", false, expect.any(Function));
    settle(1, saved, new Error("Gateway did not become ready."));
    await settled();
    expect(isSaving(page, HOSTING)).toBe(false);
    expect(toggle(HOSTING).toggled).toBe(true);
    expect(alert(HOSTING)).toBe("Gateway did not become ready.");

    await flip(HOSTING);
    expect(alert(HOSTING)).toBe("");
    expect(isSaving(page, HOSTING)).toBe(true);
    settle(2, saved);
    await settled();
    expect(toggle(HOSTING).toggled).toBe(true);
    expect(page.row(HOSTING)).toBe(hosting);

    saved.app.keepGatewayRunningAvailable = false;
    await render(saved);
    expect(toggle(HOSTING).disabled).toBe(true);
    set.mockClear();
    hosting.click();
    expect(set).not.toHaveBeenCalled();
    delete saved.app.keepGatewayRunning;
    await render(saved);
    expect(page.page.textContent).not.toContain(HOSTING);
  });

  it("leaves an open question about the gateway behind, but not what was typed", async () => {
    const first = await open();
    await first.flip(HOSTING);
    typeInto(first.field("Target profile"), "pending-profile");
    first.destroy();
    expect(first.set).toHaveBeenLastCalledWith(
      "browser.cookieSync.targetProfile",
      "pending-profile",
      expect.any(Function),
    );
    const next = await openDevicePage(first.capability);
    first.settle(0, createNativeDeviceSettingsSnapshot(), new Error("Retired confirmation"));
    await next.settled();
    expect(isSaving(next, HOSTING)).toBe(false);
    expect(next.alert(HOSTING)).toBe("");
  });

  it("shows the state of the desktop beside Keep computer awake", async () => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    snapshot.desktopAvailability = { state: "locked" };
    const { page, set, render, row, toggle, flip } = await open(snapshot);
    const title = "Keep computer awake";
    expect(row(title).textContent).toContain("Manual lock and logout");
    expect(row("Desktop availability").textContent).toContain("Locked");
    await flip(title);
    expect(set).toHaveBeenCalledExactlyOnceWith("capabilities.unattendedDesktopEnabled", true);
    await render({ ...snapshot, desktopAvailability: { state: "unknown" } });
    expect(toggle(title).toggled).toBe(false);
    expect(row("Desktop availability").textContent).toContain("Unknown");
    delete snapshot.capabilities.unattendedDesktopEnabled;
    await render({ ...snapshot, desktopAvailability: { state: "unlocked" } });
    expect(row("Desktop availability").textContent).toContain("Unlocked");
    expect(page.textContent).not.toContain(title);
  });

  it("shows why the desktop is not shared, and no controls that the system lacks", async () => {
    const { page, row, capability } = await open({
      ...createTauriDeviceSettingsSnapshot("windows"),
      desktopSharing: { state: "error", detail: "Install the OpenClaw CLI to share this desktop." },
    });
    expect(row("Desktop sharing").textContent).toContain("authenticated local VNC server");
    expect(page.textContent).not.toContain("Computer Control");
    expect(row("Desktop sharing status").textContent).toContain("Unavailable");
    expect(page.textContent).toContain("Install the OpenClaw CLI");
    const permissions = await openDevicePage(capability, "device-permissions");
    expect(permissions.page.querySelector("cds-toggle")).toBeNull();
    expect(permissions.page.textContent).not.toContain("Location access");
  });

  it("blocks what is not available and opens the windows of the app", async () => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    snapshot.app.debugPaneEnabled = true;
    snapshot.app.quickChatShortcut = null;
    snapshot.app.launchAtLoginAvailable = false;
    const { capability, row, toggle, buttons } = await open(snapshot);
    expect(row("Quick chat shortcut").textContent).toContain("Not set");
    expect(toggle("Launch at login").disabled).toBe(true);
    expect(row("Launch at login").textContent).toContain("requires a bundled app");
    const cua = row("Computer control provider").querySelector<
      HTMLElementTagNameMap["cds-select-item"]
    >('cds-select-item[data-value="cua"]');
    expect(cua?.disabled).toBe(true);
    expect(row("Allow computer control").textContent).toContain(
      "without per-action confirmation. High risk.",
    );
    for (const [title, panel] of [
      ["Quick chat shortcut", "quick-chat-shortcut"],
      ["Browser logins", "browser-import"],
      ["Debug window", "debug"],
    ] as const) {
      buttons(title)[0]!.click();
      expect(capability.openPanel).toHaveBeenLastCalledWith(panel);
    }
  });

  it("removes controls that the app no longer has", async () => {
    const { page, render, row, toggle } = await open();
    const next = createNativeDeviceSettingsSnapshot();
    next.app.iconStyle = { selectedId: "origami", available: [{ id: "origami", name: "Origami" }] };
    await render(next);
    expect(row("Dock icon").querySelectorAll("cds-select-item")).toHaveLength(1);
    delete next.app.iconStyle;
    next.capabilities.computerControlEnabled = false;
    next.browser.importAvailable = false;
    next.browser.cookieSync.available = false;
    await render(next);
    expect(toggle("Enable Peekaboo Bridge").disabled).toBe(true);
    expect(page.querySelector("cds-select")).toBeNull();
    for (const text of [
      "Computer control provider",
      "Import browser logins…",
      "Target profile",
      "Open Debug window…",
    ]) {
      expect(page.textContent).not.toContain(text);
    }
    expect(row("Cookie sync").textContent).toContain(
      "Cookie sync requires a remote Gateway connection and the OpenClaw CLI on this Mac.",
    );
  });

  it("has the switches and windows of an iPhone", async () => {
    const { capability, set, flip, buttons } = await open({
      ...createIosNativeDeviceSettingsSnapshot(),
      app: { appearance: "system", notificationsEnabled: false },
    });
    for (const [title, key] of [
      ["Notifications", "app.notificationsEnabled"],
      ["Keep awake", "capabilities.keepAwakeEnabled"],
      ["Health summaries", "capabilities.healthSummaryEnabled"],
    ] as const) {
      await flip(title);
      expect(set).toHaveBeenLastCalledWith(key, true);
    }
    for (const [title, panel] of [
      ["Diagnostics", "diagnostics"],
      ["Licenses", "licenses"],
      ["About", "about"],
      ["Apple Watch", "watch"],
    ] as const) {
      const [button] = buttons(title);
      expect(button!.textContent?.replace(/\s+/gu, " ").trim()).toBe(`Open… ${title}`);
      button!.click();
      expect(capability.openPanel).toHaveBeenLastCalledWith(panel);
    }
  });

  it("removes whole groups that the app no longer has", async () => {
    const { page, render, row, toggle } = await open(createIosNativeDeviceSettingsSnapshot());
    const next: NativeDeviceSettingsSnapshot = {
      ...createIosNativeDeviceSettingsSnapshot(),
      app: { notificationsEnabled: false },
      capabilities: { healthSummaryAvailable: false, healthSummaryEnabled: true },
    };
    await render(next);
    expect(page.textContent).not.toContain("Appearance");
    expect(page.textContent).not.toContain("Health summaries");
    expect(toggle("Notifications").toggled).toBe(false);
    delete next.app;
    delete next.capabilities;
    await render(next);
    expect(page.querySelector("cds-select, cds-toggle, cds-text-input")).toBeNull();
    expect(page.querySelectorAll(".settings-group")).toHaveLength(1);
    expect(row("Diagnostics").querySelector("cds-button")).not.toBeNull();
  });
});

describe("cookie sync", () => {
  function cookies(values: Partial<CookieSync>) {
    const snapshot = createNativeDeviceSettingsSnapshot();
    Object.assign(snapshot.browser.cookieSync, values);
    return snapshot;
  }

  const domains = (page: Page) =>
    [...page.row("Domains").querySelectorAll(".device-domain-entry app-settings-value")].map(
      (value) => value.textContent?.trim(),
    );

  async function add(page: Page, domain: string) {
    typeInto(page.field("Domains"), domain);
    await page.settled();
    page
      .field("Domains")
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await page.settled();
  }

  async function openProfile() {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const native = createNativeDevice();
    const opening = openDevicePage(native.capability);
    await vi.advanceTimersByTimeAsync(100);
    const page = await opening;
    const field = page.field("Target profile");
    return {
      ...native,
      ...page,
      field,
      set: native.capability.set,
      type: async (value: string, delay = 400) => {
        typeInto(field, value);
        await vi.advanceTimersByTimeAsync(delay);
      },
      async reply(index: number, targetProfile: string) {
        native.settle(index, cookies({ targetProfile }));
        await vi.advanceTimersByTimeAsync(50);
        return field.value;
      },
    };
  }

  it("names a failure and keeps what the app says about it", async () => {
    const detail = "Cookie sync exited with status 12 (simulated).";
    const { row } = await open(cookies({ enabled: true, state: "error", detail }));
    const status = row("Cookie sync status");
    expect(status.querySelector('[data-kind="danger"]')?.textContent?.trim()).toBe("Sync failed");
    expect(status.querySelector(".settings-row__desc")?.textContent?.trim()).toBe(detail);
  });

  it("keeps newer hosts on the way to another page and through late answers", async () => {
    const first = await open();
    await add(first, " EXAMPLE.COM ");
    await add(first, " A.EXAMPLE.COM ");
    expect(first.field("Domains").value).toBe("");
    first.destroy();
    const page = await openDevicePage(first.capability);
    await add(page, " B.EXAMPLE.COM ");
    const expectSent = (...hosts: string[]) =>
      expect(first.set).toHaveBeenLastCalledWith(
        "browser.cookieSync.domains",
        hosts,
        expect.any(Function),
      );
    expectSent("example.com", "a.example.com", "b.example.com");
    first.settle(1, cookies({ domains: ["example.com", "a.example.com"] }));
    await page.settled();
    expect(domains(page)).toEqual(["example.com", "a.example.com", "b.example.com"]);
    const remove = page.buttons("Domains")[0]!;
    expect(remove.querySelector(".sr-only")?.textContent).toBe("Remove example.com");
    remove.click();
    expectSent("a.example.com", "b.example.com");

    first.settle(3, cookies({ domains: ["a.example.com", "b.example.com"] }));
    first.publish(cookies({ domains: ["external.example.com"] }));
    await page.settled();
    expect(domains(page)).toEqual(["external.example.com"]);
    page.destroy();
    const next = await openDevicePage(first.capability);
    expect(domains(next)).toEqual(["external.example.com"]);
  });

  it("sends a profile when typing stops, and the last one when the page closes", async () => {
    const { set, type, field, destroy } = await openProfile();
    await type("work", 200);
    await type("work-browser", 200);
    expect(set).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    const sent = (value: string) =>
      ["browser.cookieSync.targetProfile", value, expect.any(Function)] as const;
    expect(set).toHaveBeenCalledExactlyOnceWith(...sent("work-browser"));
    typeInto(field, "personal-browser");
    destroy();
    expect(set).toHaveBeenLastCalledWith(...sent("personal-browser"));
    await vi.advanceTimersByTimeAsync(500);
    expect(set).toHaveBeenCalledTimes(2);
  });

  it("sends a profile at once when its field is left", async () => {
    const { set, type, field } = await openProfile();
    await type("work", 0);
    field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(set).toHaveBeenCalledOnce();
  });

  it("takes a corrected profile, but not over something newer", async () => {
    const { type, field, reply } = await openProfile();
    await type(" work ");
    expect(await reply(0, "work")).toBe("work");
    await type("older");
    typeInto(field, "newer");
    expect(await reply(1, "work")).toBe("newer");
    await vi.advanceTimersByTimeAsync(400);
    expect(await reply(2, "work")).toBe("work");
  });

  it("does not take the answer to an older edit with the same text for the last one", async () => {
    const { type, reply } = await openProfile();
    for (const value of ["first", "middle", "first"]) {
      await type(value);
    }
    await reply(0, "first");
    expect(await reply(1, "default")).toBe("first");
    expect(await reply(2, "default")).toBe("default");
  });
});

describe("permissions of the system", () => {
  const permissions = (snapshot?: NativeDeviceSettingsSnapshot) =>
    open(snapshot, "device-permissions");
  const macWith = (...entries: NativeDeviceSettingsSnapshot["permissions"]["entries"]) => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    snapshot.permissions.entries = entries;
    return snapshot;
  };

  it.each([
    ["screenRecording", "Screen Recording"],
    ["accessibility", "Accessibility"],
    ["eventPosting", "Mouse and keyboard control"],
  ] as const)("are requested, with the settings as another way: %s", async (id, title) => {
    const { capability, row, buttons, render } = await permissions(
      macWith({ id, status: "notDetermined" }),
    );
    expect(row(title).textContent).toContain("Not granted");
    const [grant, recovery] = buttons(title);
    expect(visible(grant)).toBe("Grant…");
    expect(grant!.textContent?.trim()).toBe(`Grant…: ${title}`);
    grant!.click();
    expect(capability.requestPermission).toHaveBeenCalledExactlyOnceWith(id);
    expect(capability.openSystemSettings).not.toHaveBeenCalled();
    expect(recovery!.classList).toContain("settings-permission-recovery");
    expect(visible(recovery)).toBe("Open System Settings…");
    recovery!.click();
    expect(capability.openSystemSettings).toHaveBeenCalledExactlyOnceWith(id);
    expect(capability.requestPermission).toHaveBeenCalledOnce();
    await render(macWith({ id, status: "granted" }));
    expect(row(title).textContent).toContain("Granted");
    expect(buttons(title)).toEqual([]);
  });

  it("show mouse and keyboard control only when it needs its own step", async () => {
    const title = "Mouse and keyboard control";
    const { capability, page, row, buttons, render } = await permissions(
      macWith(
        { id: "accessibility", status: "notDetermined" },
        { id: "eventPosting", status: "notDetermined" },
      ),
    );
    expect(page.textContent).not.toContain(title);

    const granted = { id: "accessibility", status: "granted" } as const;
    await render(macWith(granted, { id: "eventPosting", status: "notDetermined" }));
    expect(row(title).textContent).toContain("Not granted");
    expect(page.textContent).toContain("quit and reopen OpenClaw");

    await render(macWith(granted, { id: "eventPosting", status: "limited" }));
    expect(row(title).textContent).toContain("Limited");
    expect(page.textContent).toContain("click in approved apps");
    expect(page.textContent).not.toContain("quit and reopen OpenClaw");
    buttons(title)[0]!.click();
    expect(capability.openSystemSettings).toHaveBeenCalledExactlyOnceWith("eventPosting");

    await render(macWith(granted, { id: "eventPosting", status: "granted" }));
    expect(row("Accessibility").textContent).toContain("Granted");
    expect(page.textContent).not.toContain(title);
  });

  it.each([false, undefined])(
    "keep the order of iOS, which owns the precision (editable: %s)",
    async (preciseEditable) => {
      const snapshot = createIosNativeDeviceSettingsSnapshot();
      snapshot.permissions.location.preciseEditable = preciseEditable;
      snapshot.permissions.entries = [
        { id: "photos", status: "limited" },
        { id: "contacts", status: "limited" },
        { id: "calendars", status: "notDetermined" },
        { id: "reminders", status: "denied" },
      ];
      snapshot.permissions.location.precise = false;
      const { capability, page, set, render, row, buttons } = await permissions(snapshot);
      const group = page.querySelector(".settings-group")!;
      expect(
        [...group.querySelectorAll(".settings-row__title")].map((title) =>
          title.textContent?.trim(),
        ),
      ).toEqual(["Photos", "Contacts", "Calendars", "Reminders"]);
      expect(row("Photos").textContent).toContain("Limited");
      expect(buttons("Photos")).toEqual([]);
      expect(buttons("Calendars")).toHaveLength(1);
      buttons("Calendars")[0]!.click();
      expect(capability.requestPermission).toHaveBeenCalledExactlyOnceWith("calendars");
      buttons("Reminders")[0]!.click();
      expect(capability.openSystemSettings).toHaveBeenCalledExactlyOnceWith("reminders");
      expect(page.textContent).not.toContain("System-wide presence detection");

      const precise = "Precise location";
      expect(row(precise).querySelector("cds-toggle")).toBeNull();
      expect(row(precise).textContent).toContain("Disabled");
      expect(visible(buttons(precise)[0])).toBe("Open Settings");
      buttons(precise)[0]!.click();
      expect(capability.openSystemSettings).toHaveBeenLastCalledWith("location");
      expect(set).not.toHaveBeenCalled();
      snapshot.permissions.location.precise = true;
      await render(snapshot);
      expect(row(precise).textContent).toContain("Enabled");
    },
  );

  it("switch the location, its precision and the activity on a Mac", async () => {
    const { page, set, settled, render, row, toggle, flip } = await permissions();
    const precise = "Precise location";
    expect(toggle(precise).disabled).toBe(true);
    const mode = row("Location access").querySelector<HTMLElementTagNameMap["cds-radio-button"]>(
      'cds-radio-button[value="whileUsing"]',
    )!;
    mode.shadowRoot!.querySelector("input")!.click();
    await settled();
    expect(set).toHaveBeenCalledExactlyOnceWith("permissions.location.mode", "whileUsing");
    const next = createNativeDeviceSettingsSnapshot();
    next.permissions.location.mode = "whileUsing";
    await render(next);
    expect(toggle(precise).disabled).toBe(false);
    await flip(precise);
    expect(set).toHaveBeenLastCalledWith("permissions.location.precise", true);
    const presence = "System-wide presence detection";
    await flip(presence);
    expect(set).toHaveBeenLastCalledWith("capabilities.activeComputerPresenceEnabled", true);
    expect(page.textContent).toContain(
      "Shares only idle duration, never keys, pointer positions, app names, or window titles.",
    );
  });
});
