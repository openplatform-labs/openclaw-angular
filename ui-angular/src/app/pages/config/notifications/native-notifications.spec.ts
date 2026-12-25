import { Component } from "@angular/core";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { createNativeNotificationsCapability } from "@ui/app/native-notifications.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { flush, installToasts, waitForSettled } from "../../agents/state/testing/page-root";
import { type ConfigPageProps, injectConfigProps } from "../appearance-preferences/config-props";
import {
  button,
  renderAppearancePart,
  required,
} from "../appearance-preferences/testing/appearance-fixture";
import { buttonsNamed, descriptionOf } from "../security/testing/settings-rows";
import { NativeNotificationsSection } from "./native-notifications";

type Native = NonNullable<ConfigPageProps["nativeNotifications"]>;

@Component({
  imports: [NativeNotificationsSection],
  template: `
    @if (props().nativeNotifications; as native) {
      <app-native-notifications [native]="native" />
    }
  `,
})
class Host {
  protected readonly props = injectConfigProps();
}

function render(native: Native, overrides: Partial<ConfigPageProps> = {}) {
  const view = renderAppearancePart(Host, {
    nativeNotifications: native,
    onNativeNotificationsRequestPermission: vi.fn(),
    onNativeNotificationsSendTest: vi.fn(() => undefined),
    ...overrides,
  });
  return {
    ...view,
    live: required(view.element, '.sr-only[role="status"][aria-live="polite"]'),
    /** What the row about the test says, or null without one. */
    outcome: () => view.element.querySelectorAll(".settings-status")[1]?.textContent.trim() ?? null,
  };
}

it("keeps the send affordance pending until the command settles", async () => {
  const completion = createDeferred<Native | undefined>();
  const onNativeNotificationsSendTest = vi.fn(() => completion.promise);
  const { element, outcome } = render(
    { permission: "granted", test: null },
    { onNativeNotificationsSendTest },
  );
  const send = button(element, "Send test");
  send.click();
  flush();
  expect(send.getAttribute("aria-busy")).toBe("true");
  expect(send.textContent).toContain("Sending test");
  expect(outcome()).toBe("Sending test…");
  expect(element.textContent).toContain("Test notification");
  expect(element.querySelector(".settings-row[role]")).toBeNull();
  send.click();
  expect(onNativeNotificationsSendTest).toHaveBeenCalledOnce();
  completion.resolve(undefined);
  await waitForSettled(() => {
    expect(send.getAttribute("aria-busy")).toBeNull();
    expect(send.textContent).toContain("Send test");
  });
  expect(outcome()).toBeNull();
});

it("does not replay a failure from a status snapshot", () => {
  const message = "Open System Settings and try again.";
  const { element, live } = render({ permission: "granted", test: { state: "error", message } });
  expect(element.querySelector('[role="alert"]')).toBeNull();
  expect(element.textContent).not.toContain(message);
  expect(live.textContent).toBe("");
});

it("asks the system for permission, or opens its settings", () => {
  const onNativeNotificationsRequestPermission = vi.fn();
  const view = render(
    { permission: "notDetermined", test: null },
    { onNativeNotificationsRequestPermission },
  );
  button(view.element, "Enable notifications").click();
  view.update({ nativeNotifications: { permission: "denied", test: null } });
  button(view.element, "Open System Settings").click();
  expect(onNativeNotificationsRequestPermission).toHaveBeenCalledTimes(2);
  view.update({ nativeNotifications: { permission: "unknown", test: null } });
  expect(view.element.querySelector("button")).toBeNull();
  expect(view.element.textContent).toContain("Checking notification access…");
});

it("announces newly blocked notifications through the row instead of a toast", async () => {
  const postMessage = vi.fn();
  vi.stubGlobal("webkit", { messageHandlers: { openclawNotifications: { postMessage } } });
  const bridge = createNativeNotificationsCapability();
  if (!bridge) {
    throw new Error("Missing native bridge");
  }
  onTestFinished(() => {
    bridge.dispose();
    vi.unstubAllGlobals();
  });
  const publish = (detail: Native) =>
    window.dispatchEvent(new CustomEvent("openclaw:native-notifications-status", { detail }));
  publish({ permission: "granted", test: null });
  const toasts = installToasts();
  const view = render(bridge.snapshot, { onNativeNotificationsSendTest: bridge.sendTest });
  bridge.subscribe((nativeNotifications) => view.update({ nativeNotifications }));
  const send = button(view.element, "Send test");
  send.click();
  publish({ permission: "granted", test: { state: "pending" } });
  expect(send.getAttribute("aria-busy")).toBe("true");
  publish({ permission: "denied", test: { state: "error", message: "Synthetic native failure" } });
  const hint = "Allow OpenClaw in macOS System Settings > Notifications.";
  await waitForSettled(() => expect(view.outcome()).toBeNull());
  expect(buttonsNamed(view.element, "Send test")).toEqual([]);
  expect(buttonsNamed(view.element, "Open System Settings")).toHaveLength(1);
  expect(view.element.textContent).toContain("Denied");
  expect(descriptionOf(view.row("notifications.permission"))).toBe(hint);
  expect(view.live.textContent).toBe(hint);
  expect(toasts()).toEqual([]);
  expect(postMessage.mock.calls).toEqual([[{ type: "status" }], [{ type: "send-test" }]]);
});

it("establishes the polite live region before it announces a sent test", () => {
  const view = render({ permission: "granted", test: { state: "pending" } });
  expect(view.live.textContent).toBe("");
  view.update({ nativeNotifications: { permission: "granted", test: { state: "sent" } } });
  expect(view.live.textContent).toContain("Test notification queued");
  expect(required(view.element, '.sr-only[role="status"][aria-live="polite"]')).toBe(view.live);
  expect(view.element.querySelector(".settings-row[role]")).toBeNull();
});

it("reports a failed test without forwarding its message, and can send again", async () => {
  const message = "Synthetic private native error detail. Check System Settings and try again.";
  const toasts = installToasts();
  let completion = createDeferred<Native>();
  const view = render(
    { permission: "granted", test: null },
    {
      onNativeNotificationsSendTest: () => {
        view.update({ nativeNotifications: { permission: "granted", test: { state: "pending" } } });
        return completion.promise;
      },
    },
  );
  const send = button(view.element, "Send test");
  for (const test of [{ state: "error", message }, { state: "sent" }] as const) {
    send.click();
    flush();
    expect(view.outcome()).toBe("Sending test…");
    const result: Native = { permission: "granted", test };
    view.update({ nativeNotifications: result });
    completion.resolve(result);
    await waitForSettled(() => expect(send.getAttribute("aria-busy")).toBeNull());
    expect(toasts()).toMatchObject([
      { severity: "error", message: "Couldn’t send the test notification. Try again." },
    ]);
    expect(view.element.textContent).not.toContain(message);
    expect(view.outcome()).toBe(test.state === "sent" ? "Test notification queued" : null);
    expect(view.live.textContent).toBe(test.state === "sent" ? "Test notification queued" : "");
    expect(button(view.element, "Send test")).toBe(send);
    completion = createDeferred<Native>();
  }
});

it("does not report a test to the page that came after it", async () => {
  const toasts = installToasts();
  const completion = createDeferred<Native>();
  const retired = createDeferred<void>();
  const next = createDeferred<void>();
  const view = render(
    { permission: "granted", test: null },
    {
      presentationRetired: () => retired.promise,
      onNativeNotificationsSendTest: () => completion.promise,
    },
  );
  const send = button(view.element, "Send test");
  send.click();
  flush();
  view.update({ presentationRetired: () => next.promise });
  retired.resolve();
  expect(send.getAttribute("aria-busy")).toBeNull();
  completion.resolve({ permission: "granted", test: { state: "error", message: "Late" } });
  await completion.promise;
  await Promise.resolve();
  flush();
  expect(toasts()).toEqual([]);
});
