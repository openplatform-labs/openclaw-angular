import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { expect, it, vi } from "vitest";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  button,
  choose,
  enterText,
  required,
  selectedValue,
  selectValue,
} from "../appearance-preferences/testing/appearance-fixture";
import { descriptionOf, errorOf, flip, switchIn } from "../security/testing/settings-rows";
import type { ConfigPageProps } from "../appearance-preferences/config-props";
import { accountPreferences, renderWebPush, webPush } from "./testing/web-push-fixture";

const MENTIONED = "notifications.account.categories.humanMentioned";
const DEVICE_MENTIONED = "notifications.device.categories.humanMentioned";
const STATUS = "notifications.pushSubscription";
const UNAVAILABLE = "Couldn’t load notification preferences. Reload this page to try again.";
const held = (row: Element) => row.classList.contains("settings-row--held");

it("saves account mentions with pending gating and a per-browser override", async () => {
  const completion = createDeferred();
  const onWebPushSetUserPreferences = vi.fn(() => completion.promise);
  const onWebPushSetDevicePreferences = vi.fn(async () => undefined);
  const view = renderWebPush({ onWebPushSetUserPreferences, onWebPushSetDevicePreferences });
  const toggle = switchIn(view.row(MENTIONED));
  expect(toggle.toggled).toBe(false);
  toggle.focus();
  flip(toggle);
  expect(onWebPushSetUserPreferences).toHaveBeenCalledWith({
    ...accountPreferences,
    categories: { ...accountPreferences.categories, humanMentioned: true },
  });

  expect(toggle.toggled).toBe(true);
  expect(held(view.row(MENTIONED))).toBe(true);
  // Disabled controls lose the focus, so the row that is saved only refuses changes.
  expect(toggle.disabled).toBe(false);
  expect(switchIn(view.row("notifications.account.categories.agentFinished")).disabled).toBe(true);
  expect(required(view.row(DEVICE_MENTIONED), "cds-select")).toHaveProperty("disabled", true);
  completion.resolve();
  await waitForSettled(() => expect(held(view.row(MENTIONED))).toBe(false));
  expect(toggle.toggled).toBe(false);

  await view.settled();
  expect(selectedValue(view.row(DEVICE_MENTIONED))).toBe("inherit");
  selectValue(view.row(DEVICE_MENTIONED), "off");
  expect(onWebPushSetDevicePreferences).toHaveBeenLastCalledWith({
    enabled: true,
    label: "phone",
    categories: { humanMentioned: false },
  });
});

it("follows the account again when a category of the device is set back", () => {
  const onWebPushSetDevicePreferences = vi.fn(async () => undefined);
  const view = renderWebPush({
    webPush: webPush(accountPreferences, {
      enabled: true,
      label: "phone",
      categories: { humanMentioned: false, agentFinished: true },
    }),
    onWebPushSetDevicePreferences,
  });
  selectValue(view.row(DEVICE_MENTIONED), "inherit");
  expect(onWebPushSetDevicePreferences).toHaveBeenLastCalledWith({
    enabled: true,
    label: "phone",
    categories: { agentFinished: true },
  });
});

it("retires a rejected read when a replacement finishes", async () => {
  const failed = createDeferred();
  const replacement = createDeferred();
  const view = renderWebPush({ webPush: { ...webPush(), read: failed.promise } });
  const sections = () => view.element.querySelectorAll(".settings-section").length;
  expect(sections()).toBe(1);
  failed.reject(new Error("Example preferences unavailable"));
  await waitForSettled(() => expect(view.element.textContent).toContain(UNAVAILABLE));
  expect(sections()).toBe(1);
  view.update({ webPush: { ...webPush(), read: replacement.promise } });
  replacement.resolve();
  await waitForSettled(() => expect(sections()).toBe(3));
  expect(view.element.textContent).not.toContain(UNAVAILABLE);
});

it("keeps the preferences on the page while they are read again", async () => {
  const refresh = createDeferred();
  const view = renderWebPush();
  const row = view.row(MENTIONED);
  view.update({ webPush: { ...webPush(), read: refresh.promise } });
  expect(view.row(MENTIONED)).toBe(row);
  expect(switchIn(row).disabled).toBe(true);
  refresh.resolve();
  await waitForSettled(() => expect(switchIn(row).disabled).toBe(false));
});

it("keeps settings available after an admitted command rejects", async () => {
  const completion = createDeferred();
  const onWebPushTest = vi.fn(() => completion.promise);
  const view = renderWebPush({ onWebPushTest });
  const send = button(view.element, "Test all browsers");
  expect(descriptionOf(view.row(STATUS))).toBe(
    "Tests include browsers registered by other people on this Gateway.",
  );
  send.click();
  flush();
  expect(send.getAttribute("aria-busy")).toBe("true");
  expect(button(view.element, "Unsubscribe")).toHaveProperty("disabled", true);
  send.click();
  expect(onWebPushTest).toHaveBeenCalledOnce();
  completion.reject(new Error("Example notification service is unavailable."));
  await waitForSettled(() => expect(send.getAttribute("aria-busy")).toBeNull());
  expect(button(view.element, "Unsubscribe")).toHaveProperty("disabled", false);
  expect(errorOf(view.row(STATUS))).toBe("");
  expect(switchIn(view.row(MENTIONED)).disabled).toBe(false);
});

it.each<[string, Partial<ConfigPageProps["webPush"]>, boolean, string, string, string[]]>([
  ["unsupported", { supported: false, permission: "unsupported" }, true, "Unsupported", "", []],
  [
    "blocked",
    { permission: "denied", subscription: "missing" },
    true,
    "Blocked",
    "Allow notifications in this site’s browser permissions.",
    [],
  ],
  ["ready", { subscription: "missing" }, true, "Ready", "", ["Enable notifications"]],
  [
    "local",
    { subscription: "local", canManage: false },
    true,
    "Browser subscription only",
    "You need write access to this Gateway to manage browser notifications.",
    ["Unsubscribe"],
  ],
  [
    "disconnected",
    { subscription: "unknown", canManage: false },
    false,
    "Unavailable",
    "Reconnect to manage browser notifications.",
    [],
  ],
  ["another key", { subscription: "vapid-mismatch" }, true, "Unavailable", "", ["Unsubscribe"]],
])("explains the state of this browser: %s", (_, push, connected, label, hint, actions) => {
  const view = renderWebPush({ webPush: { ...webPush(), ...push }, connected });
  const row = view.row(STATUS);
  expect(required(row, ".settings-status").textContent.trim()).toBe(label);
  expect(descriptionOf(row)).toBe(hint);
  expect([...row.querySelectorAll("button")].map((entry) => entry.textContent.trim())).toEqual(
    actions,
  );
});

it("asks for the installation on an iPhone", () => {
  const view = renderWebPush({
    webPush: { ...webPush(), supported: false, permission: "install-required" },
  });
  expect(view.element.textContent).toContain("use Share > Add to Home Screen");
});

it("reports a failure of the browser in the row", () => {
  const view = renderWebPush({ webPush: { ...webPush(), error: "Push service failed" } });
  expect(errorOf(view.row(STATUS))).toContain("Push service failed");
  expect(required(view.row(STATUS), '[role="alert"]').textContent).toContain("Push service failed");
});

it("lets nobody change what the gateway would refuse", () => {
  const view = renderWebPush({ webPush: { ...webPush(), canManage: false } });
  expect(switchIn(view.row(MENTIONED)).disabled).toBe(true);
  expect(required(view.row(DEVICE_MENTIONED), "cds-select")).toHaveProperty("disabled", true);
});

const quietAccount = (timeZone: string) => ({
  ...accountPreferences,
  quietHours: { ...accountPreferences.quietHours, enabled: true, timeZone },
});

it("preserves a saved timezone alias and saves another one", () => {
  const onWebPushSetUserPreferences = vi.fn(async () => undefined);
  const view = renderWebPush({
    webPush: webPush(quietAccount("US/Pacific")),
    onWebPushSetUserPreferences,
  });
  const row = view.row("notifications.account.timeZone");
  const trigger = required(row, ".picker-select__trigger");
  expect(trigger.textContent.trim()).toBe("US/Pacific");
  choose(row, "Europe/London");
  view.update({ webPush: webPush(quietAccount("Europe/London")) });
  expect(trigger.textContent.trim()).toBe("Europe/London");
  expect(required(row, ".picker-select__trigger")).toBe(trigger);
  expect(onWebPushSetUserPreferences).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ quietHours: expect.objectContaining({ timeZone: "Europe/London" }) }),
  );
});

it("saves a typed time once the field is left", () => {
  const onWebPushSetUserPreferences = vi.fn(async () => undefined);
  const view = renderWebPush({
    webPush: webPush(quietAccount("UTC")),
    onWebPushSetUserPreferences,
  });
  const start = required<HTMLInputElement>(view.element, '[aria-label="Quiet hours start"]');
  expect(start.value).toBe("22:00");
  start.value = "21:30";
  start.dispatchEvent(new Event("change"));
  expect(onWebPushSetUserPreferences).not.toHaveBeenCalled();
  start.dispatchEvent(new FocusEvent("blur"));
  flush();
  expect(onWebPushSetUserPreferences).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ quietHours: expect.objectContaining({ startMinute: 1290 }) }),
  );

  const end = required<HTMLInputElement>(view.element, '[aria-label="Quiet hours end"]');
  end.value = "";
  end.dispatchEvent(new FocusEvent("blur"));
  expect(end.value).toBe("07:00");
  expect(onWebPushSetUserPreferences).toHaveBeenCalledOnce();
});

it("patches device preferences and leaves the others as they are", async () => {
  const onWebPushSetDevicePreferences = vi.fn(async () => undefined);
  const view = renderWebPush({
    webPush: webPush(accountPreferences, { enabled: true, label: "phone", agentIds: ["main"] }),
    onWebPushSetDevicePreferences,
  });
  const idle = () =>
    waitForSettled(() =>
      expect(switchIn(view.row("notifications.device.enabled")).disabled).toBe(false),
    );
  flip(switchIn(view.row("notifications.device.enabled")));
  expect(onWebPushSetDevicePreferences).toHaveBeenLastCalledWith(
    expect.objectContaining({ enabled: false, label: "phone", agentIds: ["main"] }),
  );
  await idle();
  selectValue(view.row("notifications.device.detailLevel"), "detailed");
  expect(onWebPushSetDevicePreferences).toHaveBeenLastCalledWith(
    expect.objectContaining({ detailLevel: "detailed" }),
  );
  await idle();
  selectValue(view.row("notifications.device.quietHours"), "on");
  expect(onWebPushSetDevicePreferences).toHaveBeenLastCalledWith(
    expect.objectContaining({
      quietHours: { enabled: true, startMinute: 1320, endMinute: 420, timeZone: "UTC" },
    }),
  );
  await idle();
  enterText(required(view.row("notifications.device.label"), "cds-text-input"), "Desk");
  expect(onWebPushSetDevicePreferences).toHaveBeenLastCalledWith(
    expect.objectContaining({ enabled: true, label: "Desk", agentIds: ["main"] }),
  );
});
