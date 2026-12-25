import { TestBed } from "@angular/core/testing";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialogRef, InputDialogRef } from "../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { SecretRevealService } from "../../../core/dialogs/secret-reveal.service";
import { ToastService } from "../../../core/toasts/toast.service";
import {
  ALL_SCOPES,
  callCount,
  DEVICE,
  devicesHello,
  devicesRequest,
  mountDevices,
  stubLocalDeviceIdentity,
} from "./testing/devices-fixture";

function confirmDialog(): ConfirmDialogRef {
  const dialog = TestBed.inject(DialogService).active();
  if (!(dialog instanceof ConfirmDialogRef)) {
    throw new Error("Expected a confirmation");
  }
  return dialog;
}

function inputDialog(): InputDialogRef {
  const dialog = TestBed.inject(DialogService).active();
  if (!(dialog instanceof InputDialogRef)) {
    throw new Error("Expected an input dialog");
  }
  return dialog;
}

const rotated = (token: string | null) => () => ({
  deviceId: "device-1",
  role: "operator",
  scopes: [],
  rotatedAtMs: 1_700_000_000_000,
  ...(token ? { token } : {}),
  tokenDelivery: token ? "in-band" : "withheld-cross-device",
});

describe("devices prompts", () => {
  it("rejects a pairing request only after confirmation", async () => {
    const page = mountDevices();
    await page.load();
    const cancelled = page.store.rejectNode("request-1");
    confirmDialog().cancel();
    await cancelled;
    expect(callCount(page.request, "node.pair.reject")).toBe(0);
    const confirmed = page.store.rejectDevice("request-2");
    confirmDialog().confirm();
    await confirmed;
    expect(page.request).toHaveBeenCalledWith("device.pair.reject", { requestId: "request-2" });
  });

  it("keeps a prompt through a reconnect, but cannot confirm it while offline", async () => {
    const page = mountDevices();
    await page.load();
    const pending = page.store.rejectDevice("request-1");
    const dialog = confirmDialog();
    page.publish({ phase: "reconnecting" });
    expect(dialog.settled()).toBe(false);
    expect(dialog.canConfirm()).toBe(false);
    page.publish({ phase: "connected", hello: devicesHello() });
    expect(dialog.canConfirm()).toBe(true);
    dialog.confirm();
    await pending;
    expect(callCount(page.request, "device.pair.reject")).toBe(1);
  });

  it("withdraws a prompt when pairing access is lost or the page closes", async () => {
    const page = mountDevices();
    await page.load();
    const lost = page.store.revokeToken(DEVICE, "operator");
    page.publish({ hello: devicesHello(["operator.read"]) });
    await lost;
    page.publish({ hello: devicesHello() });
    const closed = page.store.revokeToken(DEVICE, "operator");
    page.destroy();
    await closed;
    expect(TestBed.inject(DialogService).active()).toBeNull();
    expect(callCount(page.request, "device.token.revoke")).toBe(0);
  });

  it("revokes a token and disables inventory actions meanwhile", async () => {
    stubLocalDeviceIdentity();
    const held = Promise.withResolvers<unknown>();
    const page = mountDevices({
      request: devicesRequest({ "device.token.revoke": () => held.promise }),
    });
    await page.load();
    const pending = page.store.revokeToken(DEVICE, "operator");
    confirmDialog().confirm();
    await vi.waitFor(() => expect(page.store.inventorySaving()).toBe(true));
    held.resolve({});
    await pending;
    expect(page.request).toHaveBeenCalledWith("device.token.revoke", {
      deviceId: "device-1",
      role: "operator",
    });
    expect(page.store.inventorySaving()).toBe(false);
  });

  it("asks before unsaved approval rules are dropped", async () => {
    const page = mountDevices({ scopes: ALL_SCOPES });
    await page.load();
    page.store.patchExecApprovals(["defaults", "security"], "full");
    const kept = page.store.selectExecApprovalsTarget("node", "node-1");
    confirmDialog().cancel();
    await expect(kept).resolves.toBe(false);
    expect(page.store.execApprovals().execApprovalsDirty).toBe(true);
    const changed = page.store.selectExecApprovalsTarget("node", "node-1");
    confirmDialog().confirm();
    await expect(changed).resolves.toBe(true);
    expect(page.store.execApprovals().execApprovalsDirty).toBe(false);
  });
});

describe("device alias", () => {
  it("renames a device", async () => {
    const page = mountDevices();
    await page.load();
    const pending = page.store.editAlias({ ...DEVICE, operatorLabel: "Desk" });
    const dialog = inputDialog();
    expect(dialog.value()).toBe("Desk");
    expect(dialog.canSubmit()).toBe(false);
    dialog.setValue(" Studio ");
    await dialog.submit();
    await pending;
    expect(page.request).toHaveBeenCalledWith("device.pair.rename", {
      deviceId: "device-1",
      label: "Studio",
    });
  });

  it("reports an editor that could not open", async () => {
    const page = mountDevices();
    await page.load();
    vi.spyOn(TestBed.inject(DialogService), "input").mockRejectedValue(new Error("chunk"));
    const show = vi.spyOn(TestBed.inject(ToastService), "show");
    await page.store.editAlias(DEVICE);
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ severity: "error" }));
    expect(callCount(page.request, "device.pair.rename")).toBe(0);
  });
});

describe("token rotation", () => {
  it("reveals the token until it is acknowledged and refuses to lose it", async () => {
    stubLocalDeviceIdentity();
    const page = mountDevices({
      request: devicesRequest({ "device.token.rotate": rotated("fixture-token") }),
    });
    await page.load();
    const reveals = TestBed.inject(SecretRevealService);
    const pending = page.store.rotateToken(DEVICE, "operator");
    await vi.waitFor(() => expect(reveals.current()?.secret).toBe("fixture-token"));
    expect(page.store.inventorySaving()).toBe(false);
    expect(reveals.dismiss()).toBe(false);
    expect(reveals.dismissRefused()).toBe(true);
    reveals.acknowledge();
    await pending;
    expect(reveals.current()).toBeNull();
    expect(reveals.dismissRefused()).toBe(false);
  });

  it("still reveals a token that lands after a connection reset", async () => {
    stubLocalDeviceIdentity();
    const held = Promise.withResolvers<unknown>();
    const page = mountDevices({
      request: devicesRequest({ "device.token.rotate": () => held.promise }),
    });
    await page.load();
    void page.store.rotateToken(DEVICE, "operator");
    page.publish({ phase: "reconnecting" });
    expect(page.store.inventorySaving()).toBe(false);
    held.resolve(rotated("late-token")());
    const reveals = TestBed.inject(SecretRevealService);
    await vi.waitFor(() => expect(reveals.current()?.secret).toBe("late-token"));
    reveals.acknowledge();
  });

  it("explains a withheld token, which can be dismissed", async () => {
    const page = mountDevices({
      request: devicesRequest({ "device.token.rotate": rotated(null) }),
    });
    await page.load();
    const reveals = TestBed.inject(SecretRevealService);
    const pending = page.store.rotateToken(DEVICE, "operator");
    await vi.waitFor(() => expect(reveals.current()).not.toBeNull());
    expect(reveals.current()?.secret).toBeUndefined();
    expect(reveals.current()?.title).toContain("MacBook Pro");
    expect(reveals.dismiss()).toBe(true);
    await pending;
  });

  it("shows an error and no reveal when rotation fails", async () => {
    const page = mountDevices({
      request: devicesRequest({
        "device.token.rotate": () => {
          throw new Error("rotation denied");
        },
      }),
    });
    await page.load();
    await page.store.rotateToken(DEVICE, "operator");
    expect(page.store.devicesError()).toContain("rotation denied");
    expect(TestBed.inject(SecretRevealService).current()).toBeNull();
  });
});
