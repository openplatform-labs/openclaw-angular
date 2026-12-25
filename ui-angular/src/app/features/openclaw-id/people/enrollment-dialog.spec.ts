import { createGatewayHarness } from "@ui/app/overlays-access.test-support.ts";
import {
  createGatewayRequestMock,
  createTestGatewayClient,
} from "@ui/test-helpers/gateway-client.ts";
import { describe, expect, it } from "vitest";
import { button, openModals } from "../../../shared/dialogs/testing/dialog-dom";
import { hasButton, isDisabled, openClawIdPage } from "../account/testing/dialog-fixture";
import { showEnrollmentDialog } from "./enrollment-dialog";
import { checkboxes, toggle } from "./testing/controls";

const device = () => ({
  operationId: "private-operation",
  code: "ABCD-2345",
  expiresAtMs: Date.now() + 60_000,
  role: "owner",
});
async function open(pending: ReturnType<typeof device> | null) {
  const page = await openClawIdPage();
  const request = createGatewayRequestMock(() => ({ pending }));
  const client = createTestGatewayClient(request);
  const { gateway, update } = createGatewayHarness(client);
  const result = showEnrollmentDialog({ gateway, client, revision: gateway.connectionRevision });
  return {
    ...page,
    request,
    gateway,
    update,
    result,
    async confirm() {
      toggle(checkboxes()[0]);
      await page.settle();
    },
  };
}
const approveDisabled = () => isDisabled(button("Approve device"));

// Port of ui/src/components/openclaw-id/enrollment-dialog.test.tsx.
describe("showEnrollmentDialog", () => {
  it("refreshes until proof arrives and approves only the exact request the owner confirmed", async () => {
    const { request, result, shows, click, confirm } = await open(null);
    await shows("No device is waiting");
    expect(request).toHaveBeenCalledWith("openclawId.enrollment.pending", {});
    expect(hasButton("Approve device")).toBe(false);
    const first = device();
    request.mockResolvedValueOnce({ pending: first });
    await click("Refresh");
    await shows(first.code);
    await shows("Owner access");
    expect(checkboxes()[0]?.labelText).toBe("Both devices show the same code.");
    expect(document.body.textContent).not.toContain(first.operationId);
    expect(approveDisabled()).toBe(true);
    await confirm();
    expect(approveDisabled()).toBe(false);
    const next = { ...first, operationId: "next", code: "WXYZ-6789" };
    request.mockResolvedValueOnce({ pending: next });
    await click("Refresh");
    await shows(next.code);
    expect(checkboxes()[0]?.checked).toBe(false);
    expect(approveDisabled()).toBe(true);
    await confirm();
    const approval = Promise.withResolvers<{ ok: boolean }>();
    request.mockReturnValueOnce(approval.promise);
    await click("Approve device");
    expect(request).toHaveBeenLastCalledWith("openclawId.enrollment.approve", {
      operationId: next.operationId,
      code: next.code,
    });
    expect(isDisabled(button("Refresh"))).toBe(true);
    approval.resolve({ ok: true });
    await shows("Device approved");
    expect(document.body.textContent).not.toContain(next.code);
    expect(request).toHaveBeenCalledTimes(4);
    await click("Close");
    await result;
  });

  it("never displays request errors or reuses consent after a failed approval", async () => {
    const pending = device();
    const { request, shows, click, confirm } = await open(pending);
    await shows(pending.code);
    await confirm();
    request.mockResolvedValueOnce({ ok: false });
    await click("Approve device");
    await shows("Couldn’t confirm approval");
    expect(document.body.textContent).not.toContain(pending.code);
    request.mockRejectedValueOnce(new Error("private-detail"));
    await click("Refresh");
    await shows("Couldn’t check for a device");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Couldn’t check");
    expect(document.body.textContent).not.toContain("private-detail");
    await click("Refresh");
    await shows(pending.code);
    expect(approveDisabled()).toBe(true);
  });

  it("waits for the new device when the owner approves first, then finishes on its own", async () => {
    const pending = device();
    const { request, shows, click, confirm } = await open(pending);
    await shows(pending.code);
    await confirm();
    const approval = Promise.withResolvers<{ ok: boolean }>();
    request.mockReturnValueOnce(approval.promise);
    await click("Approve device");
    await shows("Waiting for the new device to confirm the same code");
    expect(document.body.textContent).not.toContain("Couldn’t confirm approval");
    expect(isDisabled(button("Refresh"))).toBe(true);
    expect(hasButton("Approve device")).toBe(false);
    approval.resolve({ ok: true });
    await shows("Device approved");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("asks the owner to approve again when their approval expires before the request", async () => {
    const pending = device();
    const { request, shows, click, confirm } = await open(pending);
    await shows(pending.code);
    await confirm();
    request.mockRejectedValueOnce(
      Object.assign(new Error("private-detail"), { details: { code: "approval_expired" } }),
    );
    await click("Approve device");
    await shows("Your approval expired");
    await shows(pending.code);
    expect(document.body.textContent).not.toContain("Couldn’t confirm approval");
    expect(approveDisabled()).toBe(true);
    await confirm();
    request.mockResolvedValueOnce({ ok: true });
    await click("Approve device");
    await shows("Device approved");
    expect(document.body.textContent).not.toContain("Your approval expired");
  });

  it("does not ask to approve again when a different request replaced the expired one", async () => {
    const pending = device();
    const { request, shows, click, confirm } = await open(pending);
    await shows(pending.code);
    await confirm();
    const next = { ...device(), operationId: "next", code: "WXYZ-6789" };
    request.mockRejectedValueOnce(
      Object.assign(new Error("private-detail"), { details: { code: "approval_expired" } }),
    );
    request.mockResolvedValueOnce({ pending: next });
    await click("Approve device");
    await shows(next.code);
    expect(document.body.textContent).not.toContain("Your approval expired");
    expect(approveDisabled()).toBe(true);
  });

  it("does not offer approval for an expired request", async () => {
    const pending = { ...device(), expiresAtMs: Date.now() - 1 };
    const { request, shows } = await open(pending);
    await shows("request expired");
    expect(document.body.textContent).not.toContain(pending.code);
    expect(hasButton("Approve device")).toBe(false);
    expect(request).toHaveBeenCalledOnce();
  });

  it("retires the dialog and ignores late proof on a replacement connection", async () => {
    const { request, gateway, update, result, shows, click, settle } = await open(null);
    await shows("No device is waiting");
    const read = Promise.withResolvers<{ pending: ReturnType<typeof device> }>();
    request.mockReturnValueOnce(read.promise);
    await click("Refresh");
    Object.assign(gateway, { connectionRevision: gateway.connectionRevision + 1 });
    update({});
    await result;
    const pending = device();
    read.resolve({ pending });
    await read.promise;
    await settle();
    expect(document.body.textContent).not.toContain(pending.code);
    expect(openModals()).toHaveLength(0);
  });

  it("names the member account and never describes a member request as owner access", async () => {
    const pending = { ...device(), role: "member", accountId: "member-a" };
    const { request, shows, click, confirm } = await open(pending);
    await shows("Member access · member-a");
    expect(document.body.textContent).not.toContain("Owner access");
    expect(approveDisabled()).toBe(true);
    await confirm();
    request.mockResolvedValueOnce({ ok: true });
    await click("Approve device");
    await shows("Device approved");
    expect(request).toHaveBeenLastCalledWith("openclawId.enrollment.approve", {
      operationId: pending.operationId,
      code: pending.code,
    });
  });

  it("denies the exact pending device without confirming a code match", async () => {
    const pending = device();
    const { request, result, shows, click } = await open(pending);
    await shows(pending.code);
    expect(checkboxes()[0]?.checked).toBe(false);
    request.mockResolvedValueOnce({ ok: true });
    await click("Deny device");
    expect(request).toHaveBeenLastCalledWith("openclawId.enrollment.approve", {
      operationId: pending.operationId,
      code: pending.code,
      deny: true,
    });
    await shows("Device request denied.");
    expect(hasButton("Approve device")).toBe(false);
    await click("Close");
    await result;
  });

  it("opens nothing for a connection that is no longer in use", async () => {
    const page = await openClawIdPage();
    const request = createGatewayRequestMock(() => ({ pending: null }));
    const client = createTestGatewayClient(request);
    const { gateway } = createGatewayHarness(client);
    await showEnrollmentDialog({ gateway, client, revision: gateway.connectionRevision - 1 });
    await page.settle();
    expect(openModals()).toHaveLength(0);
    expect(request).not.toHaveBeenCalled();
  });
});
