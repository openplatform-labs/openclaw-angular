import { CONTROL_UI_BASE_PATH_ATTRIBUTE } from "@openclaw-src/gateway/control-ui-bootstrap-contract.js";
import type { OwnerApproval, OwnerApprovalRequest } from "@ui/lib/openclaw-id/owner-approval.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { button, openModals } from "../../../shared/dialogs/testing/dialog-dom";
import { hasButton, isDisabled, openClawIdPage } from "../account/testing/dialog-fixture";
import { openOwnerApproval, showOwnerApprovalDialog } from "./owner-approval-dialog";
import { showOwnerDevicesDialog } from "./owner-devices-dialog";

const alice = { name: "Alice", email: "alice@example.test", location: null };

async function open(
  first: Partial<OwnerApprovalRequest> = {},
  onDevices: () => void = () => {},
  decide: OwnerApproval["decide"] = async () => null,
) {
  const page = await openClawIdPage();
  const listeners = new Set<() => void>();
  const state: { request: OwnerApprovalRequest; error: string | null } = {
    request: { id: "request", label: "Firefox on Linux", busy: false, ...first },
    error: null,
  };
  const decisions = vi.fn(decide);
  const retry = vi.fn();
  const owner = {
    read: () => ({ ready: true, error: state.error, requests: [{ ...state.request }] }),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    decide: decisions,
    retry,
  };
  // SAFETY: the dialog reads, follows, decides and retries, and nothing else.
  const result = openOwnerApproval(owner as unknown as OwnerApproval, onDevices);
  await page.shows("Firefox on Linux");
  return {
    ...page,
    listeners,
    decisions,
    retry,
    result,
    async change(next: Partial<OwnerApprovalRequest>, error = state.error) {
      Object.assign(state.request, next);
      state.error = error;
      listeners.forEach((listener) => listener());
      await page.settle();
    },
    async type(selector: string, value: string) {
      const field = document.querySelector<HTMLElement>(selector);
      const input = field?.shadowRoot?.querySelector("input");
      expect(input).toBeTruthy();
      if (input) {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      }
      await page.settle();
    },
    async leave() {
      document.querySelector<HTMLElement>('button[aria-label="Close"]')?.click();
      await page.settle();
      await result;
    },
  };
}
const text = () => document.body.textContent;
const alerts = () => [...document.querySelectorAll('app-inline-alert[role="alert"]')];

// Port of owner-approval-dialog.test.tsx and owner-member-approval.browser.test.tsx in
// ui/src/components/openclaw-id.
describe("owner approval dialog", () => {
  it("lists overlapping capabilities and commands once without hiding distinct commands", async () => {
    const dialog = await open({
      tools: {
        caps: ["canvas", "screen", "camera", "computer", "location", "browser", "system"],
        commands: ["canvas", "canvas.present", "canvas.hide", "canvas.navigate", "system.run"],
      },
    });
    await dialog.shows(
      "Firefox on Linux will also be able to run tools for your claw: canvas, screen, camera, computer, location, browser, system, canvas.present, canvas.hide, canvas.navigate, system.run. Its own permissions still apply.",
    );
    await dialog.leave();
  });

  it("updates without refresh and defaults to no expiry before explicit approval", async () => {
    const dialog = await open();
    expect(isDisabled(button("The numbers match"))).toBe(true);
    expect(text()).toContain("Waiting for the other device’s verification number");
    expect(text()).not.toContain("verified");
    await dialog.change({ code: "004210" });
    expect(text()).toContain("004 210");
    expect(text()).not.toContain("Waiting for the other device’s");
    expect(document.querySelector("cds-number-input")?.value).toBe("");
    await dialog.click("The numbers match");
    expect(dialog.decisions).toHaveBeenCalledWith("request", true, null, "");
    await dialog.leave();
    expect(dialog.listeners.size).toBe(0);
  });

  it("ends the access after the days that were typed, and refuses other values", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    onTestFinished(() => void vi.restoreAllMocks());
    const dialog = await open({ code: "004210" });
    for (const days of ["0", "3651", "1.5"]) {
      await dialog.type("cds-number-input", days);
      expect(isDisabled(button("The numbers match"))).toBe(true);
    }
    await dialog.type("cds-number-input", "30");
    await dialog.click("The numbers match");
    expect(dialog.decisions).toHaveBeenCalledWith("request", true, 1_800_000_000 + 30 * 86_400, "");
    await dialog.click("They do not match");
    expect(dialog.decisions).toHaveBeenLastCalledWith("request", false);
    await dialog.leave();
  });

  it("shows an unconfirmed approval once as a toast and keeps the recovery action", async () => {
    const onDevices = vi.fn();
    const dialog = await open({ code: "004210" }, onDevices, async () => ({
      error: new Error("Request timed out"),
      uncertain: true,
      member: undefined,
    }));
    await dialog.click("The numbers match");
    await dialog.change({ uncertain: true, busy: true });
    expect(dialog.toasts()).toEqual([
      { severity: "error", message: expect.stringContaining("Could not confirm the approval.") },
    ]);
    expect(alerts()).toHaveLength(0);
    expect(hasButton("The numbers match")).toBe(false);
    await dialog.click("Signed-in devices");
    await dialog.result;
    expect(onDevices).toHaveBeenCalledOnce();
  });

  it("takes the code of a member only from the member, and never shows it", async () => {
    const dialog = await open({
      code: "482917",
      member: { name: "Alice Example", email: "alice@example.test", location: "Example City" },
    });
    expect(text()).toContain("This request says it’s from Alice Example");
    expect(text()).toContain("alice@example.test");
    expect(text()).toContain("Example City");
    expect(
      [...document.querySelectorAll("openclaw-modal-actions cds-button")].map((action) =>
        action.textContent?.trim(),
      ),
    ).toEqual(["Deny request", "Approve browser"]);
    expect(text()).not.toMatch(/482\s?917/);
    expect(document.querySelector("app-openclaw-id-code, cds-number-input")).toBeNull();
    const field = document.querySelector("cds-text-input");
    const input = field?.shadowRoot?.querySelector("input");
    expect(input?.inputMode ?? input?.getAttribute("inputmode")).toBe("numeric");
    expect(input?.getAttribute("maxlength")).toBe("6");
    expect(isDisabled(button("Approve browser"))).toBe(true);
    await dialog.type("cds-text-input", "000000");
    expect(isDisabled(button("Approve browser"))).toBe(true);
    button("Approve browser").click();
    expect(dialog.decisions).not.toHaveBeenCalled();
    await dialog.type("cds-text-input", "482917");
    await dialog.click("Approve browser");
    expect(dialog.decisions).toHaveBeenCalledWith("request", true, null, "482917");
    await dialog.leave();
  });

  it("toasts the uncertain result of approving a member’s browser", async () => {
    const dialog = await open(
      { code: "004210", member: alice },
      () => {},
      async () => ({
        error: new Error("Request timed out"),
        uncertain: true,
        member: alice,
      }),
    );
    await dialog.type("cds-text-input", "004210");
    await dialog.click("Approve browser");
    expect(dialog.toasts()).toEqual([
      {
        severity: "error",
        message:
          "Couldn’t confirm access for the requested browser. Check Alice’s devices in Access. If that browser is listed, use Remove device before the member starts a new request.",
      },
    ]);
    await dialog.leave();
  });

  it.each(["", "/settings"])(
    "links an uncertain member approval inside mount %s to the requested browser in Access",
    async (basePath) => {
      document.documentElement.setAttribute(CONTROL_UI_BASE_PATH_ATTRIBUTE, basePath);
      window.history.replaceState(null, "", `${basePath}/new`);
      onTestFinished(() => {
        document.documentElement.removeAttribute(CONTROL_UI_BASE_PATH_ATTRIBUTE);
        window.history.replaceState(null, "", "/");
      });
      const onDevices = vi.fn();
      const dialog = await open(
        {
          member: alice,
          uncertain: true,
          busy: true,
          memberDevice: { accountId: "member+example", peerKey: "iroh:example" },
        },
        onDevices,
      );
      expect(dialog.toasts()).toEqual([]);
      const link = document.querySelector<HTMLAnchorElement>("openclaw-modal-actions a");
      expect(link?.getAttribute("href")).toBe(
        `${basePath}/access?member=member%2Bexample&device=iroh%3Aexample`,
      );
      expect(link?.textContent?.trim()).toBe("Member devices in Access");
      // jsdom cannot follow a link.
      const stay = (event: Event) => event.preventDefault();
      window.addEventListener("click", stay);
      onTestFinished(() => window.removeEventListener("click", stay));
      const follow = async (init: MouseEventInit) => {
        link?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
        await dialog.settle();
      };
      await follow({ ctrlKey: true });
      expect(openModals()).toHaveLength(1);
      await follow({});
      await dialog.result;
      expect(openModals()).toHaveLength(0);
      expect(onDevices).not.toHaveBeenCalled();
    },
  );

  it("removes confirmation for expired or uncertain requests and opens Signed-in devices", async () => {
    const request = vi.fn(async (method: string): Promise<unknown> =>
      method === "openclawId.people"
        ? { link: { linked: true, ownerDevices: [] } }
        : { channel: "local_operator" },
    );
    const client = createTestGatewayClient(request);
    const dialog = await open({ code: "482917" }, () => void showOwnerDevicesDialog({ client }));
    expect(text()).toContain("482 917");
    await dialog.change({}, "Owner-device mail failed (HTTP 504).");
    expect(alerts()[0]?.textContent).toContain("Could not reach OpenClaw ID. Try again shortly.");
    await dialog.click("Retry");
    expect(dialog.retry).toHaveBeenCalledOnce();
    await dialog.change({ expired: true, error: "This device request expired." }, null);
    expect(text()).not.toContain("The numbers match");
    expect(text()).toContain(
      "This access request expired or was canceled. Start a new request on the device that asked for access.",
    );
    expect(dialog.toasts()).toEqual([]);
    expect(document.querySelector("cds-text-input, cds-number-input")).toBeNull();
    expect(dialog.decisions).not.toHaveBeenCalled();
    await dialog.change({ code: undefined });
    expect(text()).not.toContain("Waiting for the other device’s");
    await dialog.change({ code: "482917", uncertain: true });
    expect(hasButton("Retry")).toBe(false);
    await dialog.click("Signed-in devices");
    await dialog.result;
    await dialog.settled(() =>
      expect(document.querySelector("h2")?.textContent).toBe("Signed-in devices"),
    );
  });

  it("says what helps when this browser holds no owner key", async () => {
    const page = await openClawIdPage();
    const client = createTestGatewayClient(async () => ({}));
    const result = showOwnerApprovalDialog({ client, onDevices: () => {} });
    await page.shows("Use your recovery kit or another approved owner device");
    page.endFeature();
    await result;
  });
});
