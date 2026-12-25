import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { startNativeLinkRouting } from "@ui/app/native-link-routing.ts";
import { BROWSER_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openModals, press } from "../../../../shared/dialogs/testing/dialog-dom";
import { openClawIdAccount, signOutOfOpenClawId } from "../substitutes/account";
import { hasButton, openClawIdPage } from "../testing/dialog-fixture";
import { showDeviceSignInDialog } from "./device-sign-in-dialog";

const verificationUrl = "https://id.example.test/device?user_code=ABCD-EFGH";
const started = {
  state: "state",
  userCode: "ABCD-EFGH",
  verificationUri: "https://id.example.test/device",
  verificationUriComplete: verificationUrl,
  expiresAt: 4_102_444_800_000,
  interval: 600,
};
const account = {
  sub: "never-display-this-id",
  email: "owner@example.test",
  name: "Owner",
  exp: 4_102_444_800,
};

const clientOf = (answer: (action: unknown) => unknown): GatewayBrowserClient =>
  createTestGatewayClient(async (method, params) => {
    expect(method).toBe("openclawId.account");
    return answer((params as { action?: unknown }).action);
  });

/** The Gateway is asked for the account right away. */
const quick = { ...started, interval: 0 };

function link(): HTMLAnchorElement {
  const anchor = document.querySelector<HTMLAnchorElement>(`a[href="${verificationUrl}"]`);
  if (!anchor) {
    throw new Error("There is no link to OpenClaw ID.");
  }
  return anchor;
}

describe("showDeviceSignInDialog", () => {
  beforeEach(() => void vi.stubGlobal("localStorage", createStorageMock()));

  afterEach(() => {
    signOutOfOpenClawId();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // Port of ui/src/components/openclaw-id/device-sign-in-dialog.test.tsx.
  it("opens OpenClaw ID in the system browser, not the in-app browser panel", async () => {
    const page = await openClawIdPage();
    const postLink = vi.fn();
    vi.stubGlobal("webkit", {
      messageHandlers: {
        openclawLink: { postMessage: postLink },
        openclawBrowser: { postMessage: vi.fn() },
      },
    });
    const routing = startNativeLinkRouting();
    const panelRequests = vi.fn();
    window.addEventListener(BROWSER_PANEL_TOGGLE_EVENT, panelRequests);
    try {
      const closed = showDeviceSignInDialog({ client: clientOf(() => started), basePath: "" });
      await page.settled(link);

      const click = new MouseEvent("click", { bubbles: true, cancelable: true, composed: true });
      link().dispatchEvent(click);

      expect(click.defaultPrevented).toBe(true);
      expect(postLink).toHaveBeenCalledExactlyOnceWith({
        type: "open-link",
        url: verificationUrl,
        target: "external",
      });
      expect(panelRequests).not.toHaveBeenCalled();
      page.endFeature();
      await expect(closed).resolves.toBeNull();
    } finally {
      window.removeEventListener(BROWSER_PANEL_TOGGLE_EVENT, panelRequests);
      routing.dispose();
    }
  });

  it("shows the code once it is there and drops it when the person cancels", async () => {
    const page = await openClawIdPage();
    const begun = Promise.withResolvers<unknown>();
    const closed = showDeviceSignInDialog({ client: clientOf(() => begun.promise), basePath: "" });
    await page.shows("Cancel");
    expect(document.querySelector("app-openclaw-id-code app-spinner")).not.toBeNull();
    expect(document.querySelector("app-openclaw-id-code")?.getAttribute("aria-live")).toBe(
      "polite",
    );
    begun.resolve(started);
    await page.shows(started.userCode);
    expect(link().rel).toBe("noopener noreferrer");
    expect(link().target).toBe("_blank");
    await page.click("Cancel");
    await expect(closed).resolves.toBeNull();
    await page.settled(() => expect(openModals()).toHaveLength(0));
    expect(document.body.textContent).not.toContain(started.userCode);
    expect(document.activeElement).toBe(page.trigger);
  });

  it("signs in and says so", async () => {
    const page = await openClawIdPage();
    const result = await Promise.all([
      showDeviceSignInDialog({
        client: clientOf((action) =>
          action === "device_begin" ? quick : { account, idToken: "test-token" },
        ),
        basePath: "",
      }),
      page.settled(() => expect(openClawIdAccount()?.email).toBe(account.email)),
    ]);
    expect(result[0]?.signedIn.email).toBe(account.email);
    expect(page.toasts()).toEqual([
      { severity: "success", message: expect.stringContaining(account.email) },
    ]);
  });

  it("leaves the message to the page that links the account", async () => {
    const page = await openClawIdPage();
    const actions: unknown[] = [];
    const [result] = await Promise.all([
      showDeviceSignInDialog({
        client: clientOf((action) => {
          actions.push(action);
          return action === "device_begin"
            ? quick
            : { account, idToken: "test-token", link: "linked" };
        }),
        basePath: "",
        link: true,
      }),
      page.settled(() => expect(openClawIdAccount()).not.toBeNull()),
    ]);
    expect(result?.link).toBe("linked");
    expect(actions[0]).toBe("device_begin");
    expect(page.toasts()).toEqual([]);
  });

  it("explains a failure and closes with Escape", async () => {
    const page = await openClawIdPage();
    const closed = showDeviceSignInDialog({
      client: clientOf(() => {
        throw new Error("issuer unavailable");
      }),
      basePath: "",
    });
    await page.settled(() => expect(document.querySelector('[role="alert"]')).not.toBeNull());
    expect(document.querySelector("app-openclaw-id-code")).toBeNull();
    expect(hasButton("Cancel")).toBe(false);
    expect(hasButton("Close")).toBe(true);
    press("Escape", openModals()[0]);
    await page.settle();
    await expect(closed).resolves.toBeNull();
  });

  it("keeps the focus in the dialog when the sign-in fails and the link goes away", async () => {
    const page = await openClawIdPage();
    const poll = Promise.withResolvers<unknown>();
    void showDeviceSignInDialog({
      client: clientOf((action) => (action === "device_begin" ? quick : poll.promise)),
      basePath: "",
    });
    await page.settled(link);
    await page.settled(() => expect(document.activeElement).toBe(link()));
    poll.reject(new Error("issuer unavailable"));
    await page.settled(() => expect(document.querySelector('[role="alert"]')).not.toBeNull());
    await page.settled(() => expect(openModals()[0]?.contains(document.activeElement)).toBe(true));
  });

  it("stays closed while the feature is off, unless the caller gives a lifetime", async () => {
    const page = await openClawIdPage({ feature: false });
    const client = clientOf(() => started);
    await expect(showDeviceSignInDialog({ client, basePath: "" })).resolves.toBeNull();
    const owner = new AbortController();
    const closed = showDeviceSignInDialog({ client, basePath: "", signal: owner.signal });
    await page.shows(started.userCode);
    owner.abort();
    await expect(closed).resolves.toBeNull();
  });
});
