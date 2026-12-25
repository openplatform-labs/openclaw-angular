import { TestBed } from "@angular/core/testing";
import type {
  NativeDeviceSettingsCapability,
  NativeDeviceSettingsSnapshot,
} from "@ui/app/native-device-settings.ts";
import { createNativeDeviceSettingsSnapshot } from "@ui/test-helpers/native-device-settings.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { DevicePage } from "../device.page";

type Snapshot = NativeDeviceSettingsSnapshot;
type Capability = NativeDeviceSettingsCapability;

/** Test support only: the app around the page, which answers when a test lets it. */
export function createNativeDevice(
  initial: Snapshot | null = createNativeDeviceSettingsSnapshot(),
) {
  const listeners = new Set<(value: Snapshot) => void>();
  const capability = {
    snapshot: initial,
    initialSnapshot: Promise.resolve(initial),
    subscribe(listener: (value: Snapshot) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: vi.fn<Capability["set"]>(),
    requestPermission: vi.fn<Capability["requestPermission"]>(),
    openSystemSettings: vi.fn<Capability["openSystemSettings"]>(),
    openPanel: vi.fn<Capability["openPanel"]>(),
    checkForUpdates: vi.fn<Capability["checkForUpdates"]>(),
    setupChromeExtension: vi.fn<Capability["setupChromeExtension"]>(),
    installChromeExtension: vi.fn<NonNullable<Capability["installChromeExtension"]>>(),
    refresh: vi.fn<Capability["refresh"]>(),
    dispose: vi.fn<Capability["dispose"]>(),
  } satisfies Capability;
  /** A new object, as the app sends one. */
  const publish = (next: Snapshot) => {
    const snapshot = structuredClone(next);
    capability.snapshot = snapshot;
    listeners.forEach((listener) => listener(snapshot));
  };
  return {
    capability,
    listeners,
    publish,
    /** Answers one change, first to its caller and then to everybody, as the real one does. */
    settle(index: number, next: Snapshot = createNativeDeviceSettingsSnapshot(), error?: Error) {
      capability.snapshot = structuredClone(next);
      capability.set.mock.calls[index]?.[2]?.(error);
      publish(next);
    },
  };
}

export async function openDevicePage(
  capability: Capability | null,
  routeId: "device" | "device-permissions" = "device",
) {
  // For a second page in the same test.
  TestBed.resetTestingModule();
  TestBed.overrideProvider(APPLICATION_CONTEXT, { useValue: { nativeDeviceSettings: capability } });
  const fixture = TestBed.createComponent(DevicePage);
  fixture.componentRef.setInput("routeId", routeId);
  document.body.append(fixture.nativeElement);
  onTestFinished(() => fixture.nativeElement.remove());
  const settled = async () => {
    await fixture.whenStable();
    await fixture.whenStable();
  };
  await settled();
  const page: HTMLElement = fixture.nativeElement;

  const row = (title: string): HTMLElement => {
    const found = [...page.querySelectorAll<HTMLElement>(".settings-row")].find(
      (candidate) => candidate.querySelector(".settings-row__title")?.textContent?.trim() === title,
    );
    if (!found) {
      throw new Error(`There is no row "${title}".`);
    }
    return found;
  };
  const toggle = (title: string) => {
    const element = row(title).querySelector("cds-toggle");
    if (!element) {
      throw new Error(`The row "${title}" has no switch.`);
    }
    return element;
  };
  return {
    fixture,
    page,
    settled,
    row,
    toggle,
    destroy: () => fixture.destroy(),
    /** The person uses the switch, whatever the page then makes of it. */
    async flip(title: string) {
      toggle(title).shadowRoot!.querySelector("button")!.click();
      await settled();
    },
    alert: (title: string) => row(title).querySelector('[role="alert"]')?.textContent?.trim() ?? "",
    field(title: string) {
      const field = row(title).querySelector("cds-text-input");
      if (!field) {
        throw new Error(`The row "${title}" has no field.`);
      }
      return field;
    },
    buttons: (title: string) => [...row(title).querySelectorAll("cds-button")],
  };
}
