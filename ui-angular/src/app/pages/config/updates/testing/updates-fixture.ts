import { signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { NativeDeviceSettingsCapability } from "@ui/app/native-device-settings.ts";
import type { ApplicationUpdateOverlaySnapshot } from "@ui/app/overlays-types.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import type { UpdateRunRecord } from "@openclaw-src/infra/update-run-record.ts";
import { onTestFinished, vi } from "vitest";
import { createRoot, flush } from "../../../agents/state/testing/page-root";
import {
  createUpdatesView,
  type UpdateButton,
  type UpdateButtonName,
  type UpdatesInput,
} from "../updates-view";

/** Test support only. */
export type UpdatesOverrides = Partial<Omit<UpdatesInput, "update">> & {
  update?: Partial<ApplicationUpdateOverlaySnapshot>;
};

const scope = {};

export function createUpdatesInput(overrides: UpdatesOverrides = {}): UpdatesInput {
  return {
    full: false,
    historyHref: "/settings/updates?tab=history",
    statusRead: null,
    commandScope: scope,
    historyClient: null,
    captureCommandPresentation: () => ({
      retired: new Promise<void>(() => {}),
      isCurrent: () => true,
    }),
    configObject: { update: { channel: "stable", auto: { enabled: false } } },
    gatewayVersion: "2026.8.1",
    controlUiCommit: "0123456789abcdef0123456789abcdef01234567",
    connected: true,
    configBusy: false,
    canAdmin: true,
    canUpdate: true,
    canCheckStatus: true,
    canHoldUpdate: true,
    canReport: true,
    canDiagnose: true,
    updateBusy: false,
    nowMs: 1_000,
    onChannelChange: vi.fn(),
    onUpdateChecksChange: vi.fn(),
    onAutomaticUpdatesChange: vi.fn(),
    onAutomaticScheduleChange: vi.fn(),
    onUpdateNow: vi.fn(async () => undefined),
    onHoldUpdate: vi.fn(async () => true),
    onCheckStatus: vi.fn(async () => true),
    onReportFailure: vi.fn(async () => undefined),
    onDiagnoseFailure: vi.fn(),
    ...overrides,
    update: {
      updateSchedule: {
        channel: "stable",
        autoEnabled: false,
        install: { kind: "package" },
        target: { kind: "package", version: "2026.8.2" },
      },
      heldUpdateCampaignId: null,
      updateAvailable: {
        currentVersion: "2026.8.1",
        latestVersion: "2026.8.2",
        channel: "stable",
      },
      updateStatusBanner: null,
      updateStatusCheckBanner: null,
      recordedUpdateAttempt: null,
      updateRun: null,
      updateStatusRefreshing: false,
      reportableUpdateFailureId: null,
      diagnosableUpdateFailureId: null,
      updateFailureReportBusy: false,
      updateFailureReportNotice: null,
      updateRunning: false,
      updateCampaignStatusHydrated: true,
      updateReconciliationPending: false,
      updateRunAcknowledged: false,
      updateRunRestartScheduled: false,
      updateRunLive: false,
      controlUiRefreshRequired: false,
      ...overrides.update,
    },
  };
}

export const historyClient = (...runs: UpdateRunRecord[]): GatewayBrowserClient =>
  createTestGatewayClient(async () => ({ runs }));

export function mountUpdates(overrides: UpdatesOverrides = {}) {
  const input = signal(createUpdatesInput(overrides));
  const view = createRoot((dispose) => {
    onTestFinished(dispose);
    return createUpdatesView(input);
  });
  flush();
  const buttons = (): readonly UpdateButton[] => {
    const current = view.current();
    return current && "actions" in current ? current.actions : [];
  };
  return {
    view,
    get input() {
      return input();
    },
    /** Replaces everything, like a page that renders anew. */
    render(this: void, next: UpdatesOverrides = {}) {
      input.set(createUpdatesInput(next));
      flush();
    },
    buttons,
    button: (name: UpdateButtonName) => buttons().find((button) => button.name === name),
  };
}

export type MountedUpdates = ReturnType<typeof mountUpdates>;

export function nativeSettings(snapshot: NativeDeviceSettingsCapability["snapshot"]) {
  const listeners = new Set<Parameters<NativeDeviceSettingsCapability["subscribe"]>[0]>();
  const capability = {
    snapshot,
    initialSnapshot: Promise.resolve(snapshot),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: vi.fn<NativeDeviceSettingsCapability["set"]>((_key, _value, onSettled) =>
      Promise.resolve(onSettled?.()),
    ),
    requestPermission: vi.fn(),
    openSystemSettings: vi.fn(),
    openPanel: vi.fn(),
    checkForUpdates: vi.fn(),
    setupChromeExtension: vi.fn(),
    refresh: vi.fn(),
    dispose: vi.fn(),
  } satisfies NativeDeviceSettingsCapability;
  return {
    capability,
    publish(this: void, next: NonNullable<NativeDeviceSettingsCapability["snapshot"]>) {
      capability.snapshot = next;
      for (const listener of [...listeners]) {
        listener(next);
      }
      flush();
    },
  };
}
