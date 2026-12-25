import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { createWebPushCapability } from "@ui/app/web-push.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { restorePropertyDescriptor } from "@ui/test-helpers/property-descriptor.ts";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { installToasts, waitForSettled } from "../../agents/state/testing/page-root";
import { buttonNamed } from "../security/testing/settings-rows";
import { renderConfigPage } from "../shell/testing/config-section-fixture";
import { accountPreferences } from "./testing/web-push-fixture";

const originalServiceWorker = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");

afterEach(() => {
  vi.unstubAllGlobals();
  restorePropertyDescriptor(navigator, "serviceWorker", originalServiceWorker);
});

function subscribedBrowser(testAnswer: Promise<unknown>) {
  const vapidKey = Uint8Array.from([4, 1, 2, 3]);
  const endpoint = "https://push.example.test/subscription";
  const subscription = {
    endpoint,
    options: { applicationServerKey: vapidKey.buffer, userVisibleOnly: true },
    toJSON: () => ({ endpoint, keys: { p256dh: "p256dh", auth: "auth" } }),
  };
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistration: async () => ({
        pushManager: { getSubscription: async () => subscription },
      }),
    },
  });
  vi.stubGlobal("PushManager", vi.fn());
  vi.stubGlobal("Notification", { permission: "granted" });
  const device = { enabled: true, label: "Synthetic browser" };
  const request = vi.fn(async (method: string) => {
    switch (method) {
      case "push.web.vapidPublicKey":
        return { vapidPublicKey: btoa(String.fromCharCode(...vapidKey)).replace(/=+$/u, "") };
      case "push.web.preferences.get":
        return {
          durableIdentity: true,
          user: accountPreferences,
          device,
          effective: { ...accountPreferences, ...device },
        };
      case "push.web.test":
        return testAnswer;
      case "channels.status":
        return { channelOrder: [], channelLabels: {}, channelAccounts: {} };
      case "users.prefs.get":
        return { status: "ok", entries: {} };
      default:
        return { subscriptionId: "subscription-1" };
    }
  });
  const { gateway } = createApplicationGateway();
  Object.assign(gateway.snapshot, {
    phase: "connected",
    client: createTestGatewayClient(request),
    selfUser: { id: "profile-owner" },
    hello: { auth: { role: "operator", scopes: ["operator.admin"] } },
  });
  const webPush = createWebPushCapability(gateway);
  onTestFinished(() => webPush.dispose());
  return { gateway, request, webPush };
}

it("leaves the page before an admitted command settles", async () => {
  const pending = createDeferred<unknown>();
  const toasts = installToasts();
  const { gateway, request, webPush } = subscribedBrowser(pending.promise);
  const page = renderConfigPage({ pageId: "notifications", context: { gateway, webPush } });
  await waitForSettled(() => {
    expect(page.element.textContent).toContain("Account defaults");
    expect(page.element.textContent).toContain("No linked chat accounts");
    expect(buttonNamed(page.element, "Test all browsers")).toHaveProperty("disabled", false);
  });
  expect(page.element.querySelector("#settings-communications-notifications")).not.toBeNull();
  buttonNamed(page.element, "Test all browsers").click();
  await waitForSettled(() => expect(request).toHaveBeenCalledWith("push.web.test", {}));
  expect(webPush.snapshot.loading).toBe(true);

  page.fixture.destroy();
  expect(webPush.snapshot.loading).toBe(true);
  pending.reject(new Error("The push service returned a synthetic failure."));
  await vi.waitFor(() => {
    expect(toasts()).toMatchObject([
      { severity: "error", message: "Couldn’t send the test notification. Try again." },
    ]);
    expect(webPush.snapshot.loading).toBe(false);
  });
});
