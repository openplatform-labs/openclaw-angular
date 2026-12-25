import { Component, input, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ModalDialog } from "../../shared/dialogs/modal-dialog";
import { button, installDialogDom } from "../../shared/dialogs/testing/dialog-dom";
import { createPanelViews } from "../frame/panel-views";
import { mountFrame } from "../frame/testing/frame-fixture";
import { DEVICE_PAIRING_VIEW, type DevicePairing, type DevicePairingView } from "./device-pairing";
import { DevicePairingHost } from "./device-pairing-host.component";

@Component({
  imports: [ModalDialog],
  template: `
    <openclaw-modal-dialog label="Pairing" (modalCancel)="pairing().close()">
      <p id="access">{{ pairing().lifecycle.access }}</p>
      <button (click)="pairing().setAccess('node')">Node</button>
    </openclaw-modal-dialog>
  `,
})
class FakePairingView implements DevicePairingView {
  readonly pairing = input.required<DevicePairing>();
}

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => {
  dom = installDialogDom();
});
afterEach(() => dom.restore());

function mount(load?: () => Promise<Type<DevicePairingView>>) {
  if (load) {
    TestBed.configureTestingModule({
      providers: [{ provide: DEVICE_PAIRING_VIEW, useValue: load }],
    });
  }
  const fixture = TestBed.createComponent(DevicePairingHost);
  document.body.append(fixture.nativeElement);
  let pairing: DevicePairing = {
    open: false,
    disconnected: false,
    sshConfig: undefined,
    lifecycle: { phase: "selection", access: "full" },
    nowMs: 0,
    pendingCount: 0,
    refresh: vi.fn(async () => undefined),
    setAccess: vi.fn((access) => show({ lifecycle: { phase: "selection", access } })),
    close: vi.fn(() => show({ open: false })),
    manageDevices: vi.fn(),
    getApps: vi.fn(),
  };
  function show(patch: Partial<DevicePairing>): void {
    pairing = { ...pairing, ...patch };
    fixture.componentRef.setInput("pairing", pairing);
  }
  const settle = async () => {
    await fixture.whenStable();
    await dom.completeFrames();
    await fixture.whenStable();
  };
  show({});
  const modals = () => document.querySelectorAll("openclaw-modal-dialog");
  return { show, settle, modals, pairing: () => pairing };
}

it("loads the dialog on the first opening, and gives it what changes", async () => {
  const loading = createDeferred<Type<DevicePairingView>>();
  const load = vi.fn(() => loading.promise);
  const { show, settle, modals } = mount(load);
  await settle();
  expect(load).not.toHaveBeenCalled();
  expect(modals()).toHaveLength(0);

  show({ open: true });
  await settle();
  expect(modals()).toHaveLength(1);
  expect(document.querySelector('[role="status"]')?.textContent).toBe("Loading…");
  expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  expect(document.activeElement).toBe(button("Close"));

  loading.resolve(FakePairingView);
  await settle();
  expect(modals()).toHaveLength(1);
  expect(document.querySelector("#access")?.textContent).toBe("full");
  button("Node").click();
  await settle();
  expect(document.querySelector("#access")?.textContent).toBe("node");

  show({ open: false });
  await settle();
  expect(modals()).toHaveLength(0);
  show({ open: true });
  await settle();
  expect(document.querySelector("#access")).not.toBeNull();
  expect(load).toHaveBeenCalledOnce();
});

it("says that the dialog could not be loaded, and tries again", async () => {
  const second = createDeferred<Type<DevicePairingView>>();
  const load = vi
    .fn<() => Promise<Type<DevicePairingView>>>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockReturnValueOnce(second.promise);
  const { show, settle } = mount(load);
  show({ open: true });
  await settle();
  expect(document.querySelector('[role="status"]')?.textContent).toContain(
    "Couldn’t load the connection dialog.",
  );
  expect(document.querySelector("[aria-busy]")).toBeNull();
  const retry = button("Retry");
  retry.focus();
  retry.click();
  await settle();
  expect(document.querySelector('[role="status"]')?.textContent).toBe("Loading…");
  expect(document.activeElement).toBe(retry);
  retry.click();
  second.resolve(FakePairingView);
  await settle();
  expect(load).toHaveBeenCalledTimes(2);
  expect(document.querySelector("#access")).not.toBeNull();
});

it("forgets a failure when the person closes the dialog", async () => {
  const load = vi.fn(async (): Promise<Type<DevicePairingView>> => {
    throw new Error("offline");
  });
  const { show, settle, modals, pairing } = mount(load);
  show({ open: true });
  await settle();
  button("Close").click();
  await settle();
  expect(pairing().close).toHaveBeenCalledOnce();
  expect(modals()).toHaveLength(0);
  load.mockResolvedValueOnce(FakePairingView);
  show({ open: true });
  await settle();
  expect(document.querySelector("#access")).not.toBeNull();
});

it("fails visibly when the pairing dialog does not load", async () => {
  const { show, settle } = mount(() => Promise.reject(new Error("No chunk")));
  show({ open: true });
  await settle();
  expect(document.querySelector('[role="status"]')?.textContent).toContain("Couldn’t load");
  expect(button("Retry")).toBeInstanceOf(HTMLButtonElement);
});

it("takes what the shell has for it", async () => {
  const { frame } = await mountFrame("/usage");
  const pairing: DevicePairing = createPanelViews(frame).devicePairing();
  expect(pairing).toMatchObject({ open: false, disconnected: true, sshConfig: undefined });
});
