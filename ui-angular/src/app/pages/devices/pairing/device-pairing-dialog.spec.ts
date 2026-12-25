import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { setConfigSnapshot } from "@ui/lib/config/config-state-model.ts";
import type { RuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import {
  closeDevicePairSetup,
  createDevicePairSetupState,
  readDevicePairSetupSnapshot,
  refreshDevicePairSetup,
  type DevicePairSetupLifecycle,
} from "@ui/lib/device-pair-setup.ts";
import { createWaitingNodePairSetup } from "@ui/test-helpers/devices-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ToastHostElement } from "../../../core/toasts/toast-host.element";
import { installDialogDom, press } from "../../../shared/dialogs/testing/dialog-dom";
import { DEVICE_PAIRING_VIEW, type DevicePairing } from "../../../shell/pairing/device-pairing";
import { DevicePairingHost } from "../../../shell/pairing/device-pairing-host.component";
import { createConfigFixture } from "../state/testing/devices-fixture";
import { button, buttons, clean, name } from "../view/testing/devices-view-fixture";
import { DevicePairingDialog } from "./device-pairing-dialog";

registerDevicesEnglish();

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => {
  dom = installDialogDom();
});
afterEach(() => dom.restore());

const waiting = (setup: object = {}): DevicePairSetupLifecycle => {
  const lifecycle = createWaitingNodePairSetup();
  return { ...lifecycle, access: "full", setup: { ...lifecycle.setup, ...setup } };
};
const loopbackRefusal = () =>
  Object.assign(new Error("Gateway is only bound to loopback."), {
    details: { code: "DEVICE_PAIR_GATEWAY_LOOPBACK_ONLY" },
  });

/** The dialog in the place where the shell shows it. */
async function openDialog(overrides: Partial<DevicePairing> = {}) {
  TestBed.configureTestingModule({
    providers: [{ provide: DEVICE_PAIRING_VIEW, useValue: async () => DevicePairingDialog }],
  });
  const fixture = TestBed.createComponent(DevicePairingHost);
  document.body.append(fixture.nativeElement);
  const actions = {
    refresh: vi.fn<DevicePairing["refresh"]>(async () => undefined),
    setAccess: vi.fn<DevicePairing["setAccess"]>(),
    close: vi.fn<() => void>(),
    manageDevices: vi.fn<() => void>(),
    getApps: vi.fn<() => void>(),
  };
  let pairing: DevicePairing = {
    open: true,
    disconnected: false,
    sshConfig: undefined,
    lifecycle: { phase: "selection", access: "full" },
    nowMs: 0,
    pendingCount: 0,
    ...actions,
    ...overrides,
  };
  const settle = async () => {
    await fixture.whenStable();
    await dom.completeFrames();
    await fixture.whenStable();
  };
  const publish = (patch: Partial<DevicePairing>) => {
    pairing = { ...pairing, ...patch };
    fixture.componentRef.setInput("pairing", pairing);
  };
  publish({});
  await settle();
  const root: HTMLElement = fixture.nativeElement;
  const find = <T extends Element = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector);
  return {
    root,
    actions,
    settle,
    publish,
    find,
    async show(patch: Partial<DevicePairing>) {
      publish(patch);
      await settle();
    },
    /** What is read out, without what is hidden. */
    alert: () => clean(find('[role="alert"]')),
    button: (label: string) => button(root, label),
    labels: () => buttons(root).map(name),
    access: () => find<HTMLElementTagNameMap["cds-radio-button-group"]>("cds-radio-button-group"),
  };
}

function recordToasts() {
  const host = new ToastHostElement();
  document.body.append(host);
  onTestFinished(() => host.remove());
  return () => host.toasts.map(({ options }) => options.message);
}

describe("the dialog for a new device", () => {
  it.each([
    ["selection", { phase: "selection", access: "full" }, true],
    [
      "a failed code",
      { phase: "error", source: "create", access: "full", error: new Error("Try again") },
      true,
    ],
    ["an old code", { phase: "expired", access: "full" }, false],
    [
      "a failed check",
      { phase: "error", source: "status", access: "full", setupId: "x", message: "Try again" },
      false,
    ],
    ["success", { phase: "success", access: "full" }, false],
    ["an uncertain delivery", { phase: "delivery-uncertain", access: "full" }, false],
  ] satisfies [string, DevicePairSetupLifecycle, boolean][])(
    "offers the kinds of access at %s: %s",
    async (_name, lifecycle, offered) => {
      const dialog = await openDialog({ lifecycle });
      expect(dialog.access() !== null).toBe(offered);
      expect(dialog.access()?.disabled ?? false).toBe(false);
      await dialog.show({ disconnected: true });
      expect(dialog.access()?.disabled ?? offered).toBe(offered);
    },
  );

  it("asks for another kind of access and shows the one that applies", async () => {
    const dialog = await openDialog();
    expect(clean(dialog.access())).toContain(
      "Use device tools and manage all settings and updates.",
    );
    const node = [...dialog.root.querySelectorAll("cds-radio-button")].find((radio) =>
      radio.textContent?.includes("Let agents run commands and use tools on this device."),
    )!;
    node.shadowRoot!.querySelector("input")!.click();
    await dialog.settle();
    expect(dialog.actions.setAccess).toHaveBeenCalledExactlyOnceWith("node");
  });

  it.each([
    ["full", "https://docs.openclaw.ai/channels/pairing#pair-from-the-control-ui-recommended"],
    ["node", "https://docs.openclaw.ai/gateway/pairing#one-paste-node-pairing"],
  ] as const)("links the help for %s access", async (access, href) => {
    const dialog = await openDialog({ lifecycle: { phase: "selection", access } });
    const help = dialog.find<HTMLAnchorElement>(".device-pair-setup__help")!;
    expect(help.href).toBe(href);
    expect(help.target).toBe("_blank");
    expect(help.rel).toContain("noopener");
    expect(help.getAttribute("aria-label")).toBe("Connection help (opens in a new tab)");
  });

  it("shows the picture of the gateway, and without one the code itself", async () => {
    const qrDataUrl = "data:image/png;base64,iVBORw0KGgo=";
    const dialog = await openDialog({ lifecycle: waiting({ qrDataUrl }), nowMs: 10_000 });
    expect(dialog.find<HTMLImageElement>("img")?.src).toBe(qrDataUrl);
    expect(clean(dialog.find(".device-pair-setup__waiting"))).toBe(
      "Official OpenClaw mobile apps connect automatically after scanning. Get the apps",
    );
    const code = () => dialog.find<HTMLDetailsElement>("details.device-pair-setup__fallback")!;
    expect(code().open).toBe(false);

    await dialog.show({ lifecycle: waiting() });
    expect(dialog.find("img")).toBeNull();
    expect(clean(dialog.find(".device-pair-setup__qr-unavailable"))).toBe(
      "QR unavailable. Copy the setup code instead.",
    );
    expect(code().open).toBe(true);
    expect(clean(code().querySelector("code"))).toBe("AbC_123");
    expect(clean(dialog.find(".device-pair-setup__waiting"))).toBe("Get the apps");
    dialog.find(".device-pair-setup__link")!.click();
    expect(dialog.actions.getApps).toHaveBeenCalledOnce();
  });

  it("names the addresses of the gateway, and warns about less access than chosen", async () => {
    const dialog = await openDialog({
      lifecycle: waiting({
        gatewayUrls: ["ws://192.168.1.2:18789", "wss://gateway.example"],
        accessDowngraded: true,
      }),
    });
    expect(clean(dialog.find(".device-pair-setup__meta > span"))).toBe("Full access · token");
    expect([...dialog.root.querySelectorAll(".device-pair-setup__gateway")].map(clean)).toEqual([
      "ws://192.168.1.2:18789",
      "wss://gateway.example",
    ]);
    expect(dialog.root.textContent).toContain("This Gateway URL uses plaintext ws://.");
  });

  it("moves the emphasis to Review once a device asks", async () => {
    const dialog = await openDialog({ lifecycle: waiting(), nowMs: 10_000 });
    expect(dialog.button("Copy setup code").kind).toBe("primary");
    expect(dialog.labels()).not.toContain("Review");
    dialog.button("Manage devices").click();
    await dialog.show({ pendingCount: 1 });
    expect(dialog.button("Copy setup code").kind).toBe("secondary");
    expect(dialog.button("Review").kind).toBe("primary");
    expect(dialog.labels()).not.toContain("Manage devices");
    dialog.button("Review").click();
    expect(dialog.actions.manageDevices).toHaveBeenCalledTimes(2);
  });

  it("gives a computer a command, and announces the requests that arrive", async () => {
    const dialog = await openDialog({ lifecycle: createWaitingNodePairSetup(), nowMs: 10_000 });
    expect(dialog.access()).toBeNull();
    expect(dialog.labels()).not.toContain("Copy setup code");
    expect(clean(dialog.find(".login-gate__command code"))).toBe(
      'openclaw node run --pair "oc-pair://AbC_123"',
    );
    const timer = () => clean(dialog.find('[role="timer"]'));
    expect(timer()).toBe("This setup link expires in 1:00.");
    const wait = "Run the command on the device, then review its pairing request here.";
    const status = dialog.find(".device-pair-setup__pending")!;
    expect(status.getAttribute("role")).toBe("status");
    expect(clean(status)).toBe("");
    expect(dialog.root.textContent).toContain(wait);
    for (const count of [1, 2]) {
      await dialog.show({ pendingCount: count });
      expect(dialog.find(".device-pair-setup__pending")).toBe(status);
      expect(clean(status)).toBe(`Device requests waiting for review: ${count}`);
      expect(dialog.root.textContent).not.toContain(wait);
    }
    await dialog.show({ pendingCount: 0 });
    expect(clean(status)).toBe("");

    await dialog.show({ nowMs: 70_000 });
    expect(dialog.find(".login-gate__command")).toBeNull();
    expect(timer()).toBe("This setup link has expired. Create a new one.");
  });

  it("announces only the title of the way to secure access", async () => {
    const dialog = await openDialog();
    dialog.actions.refresh.mockImplementation(async () =>
      dialog.publish({
        lifecycle: { phase: "error", source: "create", access: "full", error: loopbackRefusal() },
      }),
    );
    const announcement = dialog.find('strong[aria-live="polite"]')!;
    expect(clean(announcement)).toBe("");
    dialog.button("Create setup code").click();
    await dialog.settle();
    expect(dialog.find('strong[aria-live="polite"]')).toBe(announcement);
    expect(clean(announcement)).toBe("Set up secure access");
    expect(dialog.root.textContent).toContain(
      "After the Dashboard reconnects, reopen Connect a device and choose Create setup code.",
    );
    expect([...dialog.root.querySelectorAll(".login-gate__command code")].map(clean)).toEqual([
      "openclaw config set gateway.tailscale.mode serve",
      "openclaw config set gateway.bind lan",
    ]);
    expect(dialog.find('[role="alert"]')).toBeNull();
    expect(dialog.button("Retry").disabled).toBe(false);
  });

  it.each([
    ["node", loopbackRefusal()],
    ["full", new Error("No auth")],
  ] as const)("shows why a code for %s access failed", async (access, error) => {
    const dialog = await openDialog({
      lifecycle: { phase: "error", source: "create", access, error },
    });
    expect(dialog.alert()).toContain(error.message);
    expect(dialog.root.textContent).not.toContain("Set up secure access");
    dialog.button("Create setup code").click();
    expect(dialog.actions.refresh).toHaveBeenCalledOnce();
  });

  it("checks a code that exists already, and forgets the answer once it was closed", async () => {
    const status = createDeferred<unknown>();
    const request = vi.fn(() => status.promise);
    const state = createDevicePairSetupState({
      client: createTestGatewayClient(request),
      connected: true,
    });
    onTestFinished(() => closeDevicePairSetup(state));
    state.devicePairSetupOpen = true;
    state.devicePairSetupLifecycle = {
      phase: "error",
      source: "status",
      access: "full",
      setupId: "old-setup",
      message: "Offline",
    };
    const read = () => {
      const { devicePairSetupOpen, devicePairSetupLifecycle } = readDevicePairSetupSnapshot(state);
      return { open: devicePairSetupOpen, lifecycle: devicePairSetupLifecycle };
    };
    const dialog = await openDialog({
      ...read(),
      refresh: async () => {
        const operation = refreshDevicePairSetup(state);
        dialog.publish(read());
        await operation;
        dialog.publish(read());
      },
      close: () => {
        closeDevicePairSetup(state);
        dialog.publish(read());
      },
    });
    expect(dialog.alert()).toContain("Offline");
    dialog.button("Check connection status").click();
    await dialog.settle();
    expect(request).toHaveBeenCalledExactlyOnceWith("device.pair.setupStatus", {
      setupId: "old-setup",
    });
    expect(dialog.find(".device-pair-setup__loading")).not.toBeNull();
    expect(dialog.alert()).toBe("");

    dialog.find('button[aria-label="Close"]')!.click();
    await dialog.settle();
    expect(dialog.find(".device-pair-setup")).toBeNull();
    state.devicePairSetupOpen = true;
    await dialog.show(read());
    expect(dialog.button("Create setup code").disabled).toBe(false);
    status.resolve({ completion: { setupId: "old-setup", access: "full", deviceName: "Phone" } });
    await dialog.settle();
    expect(dialog.button("Create setup code").disabled).toBe(false);
    expect(dialog.root.textContent).not.toContain("Phone");
  });

  it("waits for a code and tells about a failure that nothing else shows", async () => {
    const toasts = recordToasts();
    const dialog = await openDialog({ lifecycle: waiting() });
    const code = createDeferred<void>();
    dialog.actions.refresh.mockReturnValueOnce(code.promise);
    dialog.button("New code").click();
    await dialog.settle();
    expect(dialog.button("New code").disabled).toBe(true);
    expect(clean(dialog.find(".device-pair-setup__loading"))).toBe("Loading…");
    code.reject(new Error("The code of the page could not be loaded"));
    await dialog.settle();
    expect(dialog.button("New code").disabled).toBe(false);
    expect(toasts()).toEqual(["Couldn’t get a setup code."]);

    const second = createDeferred<void>();
    dialog.actions.refresh.mockReturnValueOnce(second.promise);
    dialog.button("New code").click();
    await dialog.settle();
    await dialog.show({ lifecycle: { phase: "success", access: "full" } });
    expect(dialog.find(".device-pair-setup__loading")).toBeNull();
    second.reject(new Error("Too late"));
    await dialog.settle();
    expect(toasts()).toHaveLength(1);
  });

  it.each([true, false])("copies the code: %s", async (succeeds) => {
    const toasts = recordToasts();
    const writeText = vi.fn(async () => {
      if (!succeeds) {
        throw new Error("Denied");
      }
    });
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const dialog = await openDialog({ lifecycle: waiting() });
    const copy = dialog.button("Copy setup code");
    copy.click();
    await vi.waitFor(() => expect(copy.dataset["copyState"]).toBe(succeeds ? "copied" : "error"));
    expect(writeText).toHaveBeenCalledExactlyOnceWith("AbC_123");
    expect(name(copy)).toBe(succeeds ? "Copied" : "Couldn’t copy. Try again.");
    await dialog.settle();
    expect(toasts()).toEqual(
      succeeds ? [] : ["Couldn’t copy the setup code. Try copying it manually."],
    );
  });

  it.each([
    [
      { phase: "success", access: "limited", deviceName: "Pixel" },
      "status",
      "Pixel Device connected · Limited access",
      "Done",
    ],
    [{ phase: "success", access: "full" }, "status", "Device connected Full access", "Done"],
    [
      { phase: "delivery-uncertain", access: "full" },
      "alert",
      "This code no longer works, but the device may not have received access.",
      "Create new code",
    ],
    [{ phase: "expired", access: "full" }, "status", "Setup code expired", "Create new code"],
  ] satisfies [DevicePairSetupLifecycle, string, string, string][])(
    "ends with $phase",
    async (lifecycle, role, text, next) => {
      const dialog = await openDialog({ lifecycle });
      const outcome = dialog.find(".device-pair-setup__state")!;
      expect(outcome.getAttribute("role")).toBe(role);
      expect(clean(outcome)).toContain(text);
      dialog.button(next).click();
      const { close, refresh } = dialog.actions;
      expect(lifecycle.phase === "success" ? close : refresh).toHaveBeenCalledOnce();
    },
  );

  it("closes with Escape", async () => {
    const dialog = await openDialog();
    press("Escape", dialog.find("dialog")!);
    await dialog.settle();
    expect(dialog.actions.close).toHaveBeenCalledOnce();
  });
});

describe("a machine over SSH", () => {
  async function openSsh() {
    const patch = vi.fn<RuntimeConfigCapability["patchFromSnapshot"]>();
    const config = { ...createConfigFixture(), patchFromSnapshot: patch };
    const dialog = await openDialog({
      // SAFETY: the form reads the state and patches it, nothing else.
      sshConfig: config as unknown as RuntimeConfigCapability,
    });
    const method = (label: string) =>
      [...dialog.root.querySelectorAll<HTMLButtonElement>(".device-connection-method button")].find(
        (candidate) => clean(candidate) === label,
      )!;
    const field = (fieldName: string) =>
      dialog.find<HTMLInputElement>(`.ssh-machine-form input[name="${fieldName}"]`)!;
    const load = async () => {
      setConfigSnapshot(config.state, { valid: true, config: {} });
      config.publish();
      await dialog.settle();
    };
    return { ...dialog, patch, method, field, load };
  }

  it("keeps what was typed when the check fails", async () => {
    const dialog = await openSsh();
    const verification = createDeferred<boolean>();
    const { patch } = dialog;
    patch.mockReturnValueOnce(verification.promise);
    dialog.method("Use SSH").click();
    await dialog.settle();
    expect(dialog.find<HTMLAnchorElement>(".device-pair-setup__help")!.href).toContain(
      "#ssh-machines",
    );
    expect(dialog.find<HTMLElement>(".device-pair-setup__body")!.hidden).toBe(true);
    const values = { name: "Lab", host: "lab.example.com", port: "2222", user: "operator" };
    for (const [fieldName, value] of Object.entries(values)) {
      dialog.field(fieldName).value = value;
      dialog.field(fieldName).dispatchEvent(new Event("input", { bubbles: true }));
    }
    const typed = () =>
      Object.fromEntries(Object.keys(values).map((key) => [key, dialog.field(key).value]));

    dialog.method("Pair a device").click();
    await dialog.settle();
    expect(dialog.find<HTMLElement>("app-ssh-machine-form")!.style.display).toBe("none");
    dialog.method("Use SSH").click();
    await dialog.settle();
    expect(typed()).toEqual(values);

    // Nothing is saved over a config that has not been read.
    const save = dialog.button("Verify and save");
    expect(save.disabled).toBe(true);
    await dialog.load();
    expect(save.disabled).toBe(false);
    save.click();
    await dialog.settle();
    expect(patch).toHaveBeenCalledOnce();
    expect(dialog.method("Pair a device").disabled).toBe(true);
    verification.reject(new Error("SSH check failed"));
    await dialog.settle();
    expect(dialog.alert()).toContain("SSH check failed");
    expect(dialog.method("Pair a device").disabled).toBe(false);
    expect(typed()).toEqual(values);
    expect(dialog.actions.close).not.toHaveBeenCalled();

    patch.mockResolvedValueOnce(true);
    save.click();
    await dialog.settle();
    expect(dialog.actions.close).toHaveBeenCalledOnce();
  });

  it("is only offered before a code is made", async () => {
    const dialog = await openSsh();
    dialog.method("Use SSH").click();
    await dialog.show({ lifecycle: { phase: "loading", access: "full" } });
    expect(dialog.find(".device-connection-method")).toBeNull();
    expect(dialog.find("app-ssh-machine-form")).toBeNull();
    expect(dialog.find<HTMLElement>(".device-pair-setup__body")!.hidden).toBe(false);
  });
});
