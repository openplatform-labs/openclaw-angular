import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { DevicePairJoinSetup } from "@ui/lib/device-pair-setup.ts";
import { ConnectMachineSetupState } from "@ui/pages/new-session/connect-machine-dialog.ts";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import type { ModalDialogElement } from "../../../shared/dialogs/modal-dialog.element";
import { button, installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import { ConnectMachineDialog } from "./connect-machine-dialog";
import { buttonNamed, find, get, pageText, render } from "./testing/picker-fixture";

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => (dom = installDialogDom()));
afterEach(() => {
  vi.restoreAllMocks();
  dom.restore();
});

const INSTRUCTION = "Run this command on the device you want to connect.";

function code(id: string): DevicePairJoinSetup {
  return {
    setupId: id,
    setupCode: "SYNTHETIC",
    joinUrl: `https://gateway.example.test/j/${id}`,
    command: `openclaw connect https://gateway.example.test/j/${id} --session-host`,
    serviceCommand: `openclaw connect https://gateway.example.test/j/${id}`,
    installedCommand: `openclaw connect https://gateway.example.test/j/${id} --installed`,
    gatewayUrl: "wss://gateway.example.test",
    auth: "token",
    urlSource: "test",
    access: "node",
    expiresAtMs: 2_000_000_000_000,
  };
}

function mountSetup() {
  const gateway = {
    client: new GatewayBrowserClient({ url: "wss://gateway.example.test" }),
    connected: true,
  };
  const revision = signal(0);
  const manage = vi.fn();
  const setup = new ConnectMachineSetupState(
    () => gateway,
    () => revision.update((count) => count + 1),
  );
  onTestFinished(() => setup.close());
  render(ConnectMachineDialog, {
    params: () => {
      revision();
      return setup.view(true, manage);
    },
  });
  const settle = async () => {
    for (let round = 0; round < 3; round += 1) {
      await dom.completeFrames();
      await vi.dynamicImportSettled();
      await new Promise((resolve) => setTimeout(resolve));
    }
    TestBed.tick();
  };
  const eventually = (check: () => void) =>
    vi.waitFor(async () => {
      await settle();
      check();
    });
  return { gateway, setup, manage, settle, eventually };
}

const dialog = () => find<ModalDialogElement>("openclaw-modal-dialog");
const description = () => get("openclaw-modal-dialog dialog").getAttribute("aria-description");
const alertText = () => get("[role='alert']").textContent.replace(/\s+/gu, " ").trim();
const closeButton = () => buttonNamed("Close")!;

it("can be closed while the code is made and shows only the code of the current request", async () => {
  const { gateway, setup, eventually, settle } = mountSetup();
  const retired = Promise.withResolvers<DevicePairJoinSetup>();
  const current = Promise.withResolvers<DevicePairJoinSetup>();
  const request = vi
    .spyOn(gateway.client, "request")
    .mockReturnValueOnce(retired.promise)
    .mockReturnValueOnce(current.promise);
  setup.start();
  await eventually(() => expect(request).toHaveBeenCalledOnce());
  expect(dialog()).not.toBeNull();
  closeButton().click();
  await eventually(() => expect(dialog()).toBeNull());

  setup.start();
  await eventually(() => {
    expect(request).toHaveBeenCalledTimes(2);
    expect(pageText()).toContain("Creating a secure connection link…");
  });
  expect(pageText()).not.toContain(INSTRUCTION);
  expect(description()).toBeNull();
  current.resolve(code("current"));
  await eventually(() => {
    expect(pageText()).toContain(code("current").command);
    expect(pageText()).toContain(INSTRUCTION);
    expect(description()).toBe(INSTRUCTION);
  });
  retired.resolve(code("retired"));
  await settle();
  expect(pageText()).not.toContain(code("retired").command);
});

it("explains a disconnected Gateway without offering an inert code action", async () => {
  const { gateway, setup, manage, eventually } = mountSetup();
  gateway.connected = false;
  const request = vi.spyOn(gateway.client, "request");
  setup.start();
  await eventually(() =>
    expect(alertText()).toBe(
      "The Gateway is disconnected. Open Connect a device again once it reconnects.",
    ),
  );
  expect(buttonNamed("Create new code")).toBeUndefined();
  button("Manage devices").click();
  expect(manage).toHaveBeenCalledOnce();
  expect(request).not.toHaveBeenCalled();

  setup.close();
  gateway.connected = true;
  request.mockResolvedValueOnce({ setupCode: "SYNTHETIC" });
  setup.start();
  await eventually(() =>
    expect(alertText()).toBe(
      "The Gateway didn’t return a connection link. Select Create new code to try again.",
    ),
  );
  expect(buttonNamed("Create new code")!.disabled).toBe(false);
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "device.pair.setupCode",
    { includeQr: false, joinUrl: true },
    expect.anything(),
  );
});

it("keeps the command and the dialog through a failed refresh and the retry", async () => {
  const { gateway, setup, eventually } = mountSetup();
  const request = vi.spyOn(gateway.client, "request").mockResolvedValueOnce(code("first"));
  setup.start();
  await eventually(() => expect(pageText()).toContain(code("first").command));
  const opened = dialog();
  const refresh = Promise.withResolvers<DevicePairJoinSetup>();
  request.mockReturnValueOnce(refresh.promise);
  button("Create new code").click();
  await eventually(() => expect(buttonNamed("Creating code…")!.disabled).toBe(true));
  expect(pageText()).toContain(code("first").command);
  refresh.reject(new Error("Connection unavailable"));
  await eventually(() => expect(alertText()).toContain("Connection unavailable"));
  expect(pageText()).toContain(code("first").command);

  request.mockResolvedValueOnce(code("replacement"));
  button("Create new code").click();
  await eventually(() => expect(pageText()).toContain(code("replacement").command));
  expect(find("[role='alert']")).toBeNull();
  expect(pageText()).not.toContain(code("first").command);
  expect(dialog()).toBe(opened);
});

it.each(["resolve", "reject"] as const)(
  "ignores the late %s of a dismissed request after the connection changed",
  async (outcome) => {
    const { gateway, setup, eventually } = mountSetup();
    const retired = Promise.withResolvers<DevicePairJoinSetup>();
    const first = vi.spyOn(gateway.client, "request").mockReturnValueOnce(retired.promise);
    setup.start();
    await eventually(() => expect(first).toHaveBeenCalledOnce());
    closeButton().click();
    await eventually(() => expect(dialog()).toBeNull());

    gateway.client = new GatewayBrowserClient({ url: "wss://replacement.example.test" });
    const replacement = Promise.withResolvers<DevicePairJoinSetup>();
    const next = vi.spyOn(gateway.client, "request").mockReturnValueOnce(replacement.promise);
    setup.start();
    await eventually(() => expect(next).toHaveBeenCalledOnce());
    if (outcome === "resolve") {
      retired.resolve(code("retired-secret"));
    } else {
      retired.reject(new Error("Retired failure"));
    }
    replacement.resolve(code("current-secret"));
    await eventually(() => expect(pageText()).toContain(code("current-secret").command));
    expect(pageText()).not.toContain(code("retired-secret").command);
    expect(find("[role='alert']")).toBeNull();
    expect(buttonNamed("Create new code")!.disabled).toBe(false);
  },
);

it("forgets the code when it closes", async () => {
  const { gateway, setup, eventually } = mountSetup();
  vi.spyOn(gateway.client, "request").mockResolvedValueOnce(code("secret"));
  setup.start();
  await eventually(() => expect(pageText()).toContain(code("secret").command));
  closeButton().click();
  await eventually(() => expect(dialog()).toBeNull());
  expect(setup.view(true, () => undefined).setup).toBeFalsy();
  expect(document.documentElement.outerHTML).not.toContain("/j/secret");
});
