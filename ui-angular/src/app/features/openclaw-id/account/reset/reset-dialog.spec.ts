import type { ResetStatus } from "@openclaw-src/shared/openclaw-id-reset.ts";
import { createGatewayHarness } from "@ui/app/overlays-access.test-support.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { button, openModals, press } from "../../../../shared/dialogs/testing/dialog-dom";
import { hasButton, isDisabled, openClawIdPage, watchClipboard } from "../testing/dialog-fixture";
import { showResetDialog } from "./reset-dialog";

const approval = {
  code: "2345ABCD",
  approveUrl: "https://id.example.test/reset",
  expiresAtMs: 1800000000000,
};
const impact = {
  hostname: "studio.example.test",
  members: null,
  ownerDevices: 3,
  memberDevices: 4,
  nodes: 0,
  openInvites: 1,
  pendingApprovals: 2,
  scheduledWork: null,
};

async function open(initial: ResetStatus = { state: "idle" }, cancel = true) {
  let status = initial;
  let preview = impact;
  const actions: string[] = [];
  const request = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
    if (method === "cron.listSuspended") {
      return {
        jobs: [{ id: "digest", name: "Morning digest", revision: "one", wasEnabled: false }],
      };
    }
    expect(method).toBe("openclawId.reset");
    const { action } = params as { action: string };
    actions.push(action);
    switch (action) {
      case "status":
        return status;
      case "preview":
        return { impact: { ...preview } };
      case "start":
        status = { state: "waiting_keys" };
        return { requestId: "request", ...approval };
      case "cancel":
        status = { state: cancel ? "cancelled" : "committing" };
        return { cancelled: cancel };
      default:
        throw new Error("Unexpected reset action");
    }
  });
  const client = createTestGatewayClient(request);
  const h = createGatewayHarness(client);
  const page = await openClawIdPage({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: h.gateway }],
  });
  const result = showResetDialog({
    gateway: h.gateway,
    client,
    revision: h.gateway.connectionRevision,
  });
  return {
    ...page,
    actions,
    result,
    request,
    h,
    async agree() {
      const checkbox = document.querySelector<HTMLElement & { checked: boolean }>("cds-checkbox");
      const native = checkbox?.shadowRoot?.querySelector<HTMLInputElement>("input");
      expect(native).toBeTruthy();
      native?.click();
      await page.settle();
    },
    change(next: ResetStatus, nextImpact = impact) {
      preview = nextImpact;
      status = next;
      h.emitEvent("openclawId.people.changed", {});
    },
  };
}
const totals = () => [...document.querySelectorAll("dd")].map((item) => item.textContent);
const startDisabled = () => isDisabled(button("Start reset"));

// Port of ui/src/components/openclaw-id/reset-dialog.test.tsx.
describe("showResetDialog", () => {
  afterEach(() => vi.restoreAllMocks());

  it("requires consent, keeps unknown totals distinct from zero and copies the approval address and code", async () => {
    const copied = watchClipboard();
    const dialog = await open();
    await dialog.shows(impact.hostname);
    expect(totals()).toEqual(["unknown", "0", "3", "4", "1", "2", "unknown", "unknown"]);
    expect(startDisabled()).toBe(true);
    await dialog.agree();
    await dialog.click("Start reset");
    await dialog.shows(approval.code);
    expect(dialog.actions).toEqual(["status", "preview", "start"]);
    expect(document.querySelector("svg.qr-code")).not.toBeNull();
    expect(document.body.textContent).toContain("another device");
    await dialog.click("Copy address");
    await dialog.click("Copy code");
    expect(copied).toEqual([approval.approveUrl, approval.code]);
    await dialog.shows("Copied");
    dialog.change({ state: "waiting_keys" });
    await dialog.settled(() => {
      expect(dialog.actions).toHaveLength(4);
      expect(isDisabled(button("Cancel reset"))).toBe(false);
    });
    await dialog.shows(approval.code);
    await dialog.click("Cancel reset");
    await dialog.shows("reset was cancelled");
    expect(dialog.actions.at(-1)).toBe("cancel");
    expect(document.body.textContent).not.toContain(approval.code);
    await dialog.click("Retry");
    await dialog.shows(impact.hostname);
    expect(startDisabled()).toBe(true);
  });

  it("keeps consent across unrelated updates but requires it again when impact changes", async () => {
    const dialog = await open();
    await dialog.shows(impact.hostname);
    await dialog.agree();
    expect(startDisabled()).toBe(false);
    dialog.change({ state: "idle" });
    await dialog.settled(() => {
      expect(dialog.actions).toHaveLength(4);
      expect(startDisabled()).toBe(false);
    });
    dialog.change({ state: "idle" }, { ...impact, ownerDevices: 7 });
    await dialog.settled(() => expect(totals()[2]).toBe("7"));
    expect(startDisabled()).toBe(true);
    expect(
      document.querySelector<HTMLElement & { checked: boolean }>("cds-checkbox")?.checked,
    ).toBe(false);
  });

  it.each([
    ["cancelled", "reset was cancelled", "Retry"],
    ["published", "Set up a device again", "Review another reset"],
  ] as const)(
    "keeps an explicit review after %s only for the same reset",
    async (state, message, label) => {
      const previous = { state, operationId: "previous" };
      const dialog = await open(previous);
      await dialog.shows(message);
      await dialog.click(label);
      await dialog.shows(impact.hostname);
      await dialog.agree();
      expect(startDisabled()).toBe(false);
      dialog.change(previous);
      await dialog.settled(() => {
        expect(dialog.actions.slice(3)).toEqual(["status", "preview"]);
        expect(startDisabled()).toBe(false);
      });
      dialog.h.emitEvent("openclawId.people.changed", { activityOnly: true });
      expect(dialog.actions).toHaveLength(5);
      dialog.change(previous, { ...impact, ownerDevices: 7 });
      await dialog.settled(() => expect(totals()[2]).toBe("7"));
      expect(startDisabled()).toBe(true);
      dialog.change({ state, operationId: "another" });
      await dialog.shows(message);
      expect(hasButton("Start reset")).toBe(false);
    },
  );

  it("resumes an active reset and follows owner approval through publication without exposing the old code", async () => {
    const dialog = await open({ state: "waiting_keys", ...approval });
    await dialog.shows(approval.code);
    expect(dialog.actions).toEqual(["status"]);
    for (const [state, expected, cancellable] of [
      ["keys", "Preparing the reset", true],
      ["planned", "Approve the reset", true],
      ["approved", "Reset approved", true],
      ["committing", "Applying the reset", false],
      ["publication_pending", "Remote access stays closed", false],
      ["published", "Set up a device again", false],
    ] as const) {
      dialog.change({ state });
      await dialog.shows(expected);
      expect(hasButton("Cancel reset")).toBe(cancellable);
      expect(hasButton("Start reset")).toBe(false);
      expect(document.body.textContent).not.toContain(approval.code);
    }
    await dialog.click("Close");
    await expect(dialog.result).resolves.toBe(true);
    dialog.change({ state: "idle" });
    expect(dialog.actions).toHaveLength(7);
  });

  it("dismisses the completed reset when unlink retires the installation", async () => {
    const dialog = await open({ state: "published" });
    await dialog.shows("Set up a device again");
    dialog.change({ state: "idle" });
    await expect(dialog.result).resolves.toBe(true);
    expect(dialog.actions).toEqual(["status", "status"]);
  });

  it("shows the owner’s paused work only after publication on the first-device screen", async () => {
    const dialog = await open({ state: "publication_pending" });
    dialog.h.update({
      hello: {
        ...gatewayHelloForMethods([]),
        auth: { role: "operator", scopes: ["operator.cron"] },
      },
    });
    await dialog.shows("Remote access stays closed");
    expect(dialog.request).not.toHaveBeenCalledWith("cron.listSuspended", {});
    dialog.change({ state: "published" });
    await dialog.shows("Morning digest");
    expect(document.body.textContent).toContain("Previously off");
    expect(hasButton("Turn all back on")).toBe(true);
    await dialog.click("Close");
    await expect(dialog.result).resolves.toBe(true);
  });

  it.each([
    ["expired", "request expired"],
    ["failed", "reset failed"],
    ["cancelled", "reset was cancelled"],
  ] as const)("requires fresh impact confirmation after %s", async (state, message) => {
    const dialog = await open({ state });
    await dialog.shows(message);
    await dialog.click("Retry");
    await dialog.shows(impact.hostname);
    expect(dialog.actions).toEqual(["status", "status", "preview"]);
    expect(startDisabled()).toBe(true);
  });

  it("reads the real outcome when cancellation lost the race to commit", async () => {
    const dialog = await open({ state: "approved" }, false);
    await dialog.shows("Reset approved");
    await dialog.click("Cancel reset");
    await dialog.shows("Applying the reset");
    expect(dialog.actions).toEqual(["status", "cancel", "status"]);
    expect(hasButton("Cancel reset")).toBe(false);
  });

  it("reconciles a lost response instead of repeating the mutation", async () => {
    const dialog = await open({ state: "approved" });
    await dialog.shows("Reset approved");
    dialog.request.mockRejectedValueOnce(new Error("Unavailable"));
    await dialog.click("Cancel reset");
    await dialog.shows("Unavailable");
    await dialog.click("Check status");
    await dialog.shows("Reset approved");
    expect(dialog.request.mock.calls.map(([, params]) => params)).toEqual([
      { action: "status" },
      { action: "cancel" },
      { action: "status" },
    ]);
  });

  it("retires the approval code with the connection", async () => {
    const dialog = await open({ state: "waiting_keys", ...approval });
    await dialog.shows(approval.code);
    dialog.h.update({ client: null, phase: "stopped" });
    await expect(dialog.result).resolves.toBe(false);
    await dialog.settled(() => expect(openModals()).toHaveLength(0));
    expect(document.body.textContent).not.toContain(approval.code);
  });

  it("reports a finished reset with Escape too, and keeps the focus in the dialog", async () => {
    const dialog = await open({ state: "approved" });
    await dialog.shows("Reset approved");
    button("Cancel reset").focus();
    dialog.change({ state: "published" });
    await dialog.shows("Set up a device again");
    expect(openModals()[0]?.contains(document.activeElement)).toBe(true);
    press("Escape", openModals()[0]);
    await dialog.settle();
    await expect(dialog.result).resolves.toBe(true);
  });

  it("keeps the focus in the dialog when a refused cancellation changes nothing", async () => {
    const dialog = await open({ state: "approved" }, false);
    await dialog.shows("Reset approved");
    const cancelled = Promise.withResolvers<unknown>();
    const answer = dialog.request.getMockImplementation();
    dialog.request.mockImplementation((method, params) =>
      (params as { action?: string } | undefined)?.action === "cancel"
        ? cancelled.promise
        : (answer?.(method, params) ?? Promise.reject(new Error("No answer"))),
    );
    const cancel = button("Cancel reset");
    cancel.focus();
    cancel.click();
    await dialog.settled(() => expect(isDisabled(cancel)).toBe(true));
    await dialog.settled(() => {
      expect(document.activeElement).not.toBe(cancel);
      expect(openModals()[0]?.contains(document.activeElement)).toBe(true);
    });
    cancelled.resolve({ cancelled: false });
    await dialog.settled(() => expect(isDisabled(button("Cancel reset"))).toBe(false));
    expect(openModals()[0]?.contains(document.activeElement)).toBe(true);
  });
});
