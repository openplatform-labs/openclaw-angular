import { ChangeDetectionStrategy, Component, signal, type Type } from "@angular/core";
import type { UpdateRunRecord, UpdateRunStep } from "@openclaw-src/infra/update-run-record.ts";
import type { UpdateAvailable } from "@ui/api/types.ts";
import type { ScopeUpgradeState } from "@ui/app/device-scope-upgrade-availability.ts";
import type { ConfirmAndStartUpdateParams, UpdateProgress } from "@ui/app/update-confirmation.ts";
import type { DevicePairing, DevicePairingView } from "../../app/shell/pairing/device-pairing";
import { DEVICE_PAIRING_VIEW } from "../../app/shell/pairing/device-pairing";
import { DevicePairingHost } from "../../app/shell/pairing/device-pairing-host.component";
import { ScopeUpgradeActions } from "../../app/shell/pairing/scope-upgrade-actions.component";
import { UpdateDialog } from "../../app/shell/updates/update-dialog.component";
import { UpdateFlow } from "../../app/shell/updates/update-flow";
import { UpdateGitRevisions } from "../../app/shell/updates/update-git-revisions.component";
import { UpdateRunView } from "../../app/shell/updates/update-run-view.component";
import { GalleryState } from "../gallery-state";

const PACKAGE: UpdateAvailable = {
  channel: "stable",
  currentVersion: "2026.9.1",
  latestVersion: "2026.9.2",
};
const GIT: UpdateAvailable = {
  channel: "dev",
  currentVersion: "2026.9.5",
  latestVersion: "2026.9.5",
  currentSha: "3f9a1c7e5b2d4860".repeat(3).slice(0, 40),
  upstreamSha: "b24d8061e7c95a3f".repeat(3).slice(0, 40),
  repositoryUrl: "https://github.com/example/openclaw",
  commitsBehind: 3,
};
const FAILURE = "The update failed at install: ENOSPC: no space left on device, write.";
const LOG = Array.from({ length: 24 }, (_, i) => `[build] compiled module ${i + 1} of 24`);

const step = (name: string, status: UpdateRunStep["status"], detail?: string): UpdateRunStep => ({
  step: name,
  status,
  detail,
  startedAtMs: status === "in_progress" ? Date.now() - 95_000 : undefined,
});

const run = (patch: Partial<UpdateRunRecord>): UpdateRunRecord => ({
  runId: "6631ecee-adbf-41e8-a0e3-1b88b28b0a59",
  createdAtMs: 1,
  updatedAtMs: 2,
  trigger: "control-ui",
  phase: "staging",
  status: "running",
  reason: null,
  origin: {},
  target: { kind: "git", version: "2026.9.2", sha: "b24d8061e7c95a3f" },
  before: { version: "2026.9.1" },
  after: {},
  steps: [
    step("requested", "completed"),
    step("staging", "in_progress"),
    step("prepare:worktree", "completed", "Checked out b24d8061."),
    step("prepare:install", "completed", "added 1204 packages in 41s"),
    step("warning:snapshot-space-preflight:2", "completed", "Using the temporary disk."),
    step("prepare:build", "in_progress", LOG.join("\n")),
  ],
  verification: {},
  repair: [],
  confirmedAtMs: null,
  finishedAtMs: null,
  downtimeMs: null,
  ...patch,
});

const RUNS = {
  "Live, with output": run({}),
  "Live, silent step": run({
    steps: [
      step("requested", "completed"),
      step("staging", "in_progress"),
      step("ui:build", "in_progress"),
    ],
  }),
  Succeeded: run({
    phase: "finished",
    status: "succeeded",
    after: { version: "2026.9.2" },
    downtimeMs: 8_400,
    finishedAtMs: 30,
    verification: {
      serviceRunning: true,
      versionMatch: true,
      channelsReady: true,
      pluginErrors: [],
    },
    steps: [step("staging", "completed"), step("verifying", "completed")],
  }),
  "Went back to the old version": run({
    phase: "finished",
    status: "failed",
    reason: "new build failed to start",
    finishedAtMs: 30,
    verification: {
      serviceRunning: true,
      booted: true,
      coreReady: true,
      runningVersion: "2026.9.1",
      rollbackOutcome: { status: "succeeded", reason: "new build failed to start" },
    },
    steps: [
      step("validating", "completed"),
      step("restarting", "failed", "The new Gateway did not answer within 60 seconds."),
      step("diagnostic:startup", "completed", "Unable to open database"),
      step("warning:plugins", "completed", "Plugin update deferred"),
    ],
  }),
  Skipped: run({
    phase: "finished",
    status: "skipped",
    reason: "dirty",
    finishedAtMs: 30,
    steps: [step("requested", "skipped")],
  }),
} satisfies Record<string, UpdateRunRecord>;

type Scene = {
  params?: Partial<ConfirmAndStartUpdateParams>;
  /** Reported after "Update and restart", or at once for an existing run. */
  progress?: Partial<UpdateProgress>;
  then?: (flow: UpdateFlow) => unknown;
};

const later = (ms: number) => new Promise<true>((resolve) => setTimeout(() => resolve(true), ms));
const never = () => new Promise<never>(() => undefined);
const refuse = () => Promise.reject(new Error("The Gateway did not answer in time."));
const confirm = (flow: UpdateFlow) => flow.confirm();
const check = (flow: UpdateFlow) => flow.confirm().then(() => flow.checkStatus());

const SCENES: Record<string, Scene> = {
  confirm: {},
  "confirm-git": { params: { updateAvailable: GIT } },
  "confirm-unknown": { params: { updateAvailable: null } },
  "confirm-mac": { params: { viaNativeApp: true } },
  "confirm-mac-denied": {
    params: { viaNativeApp: true, canStartNativeUpdate: () => false },
    then: confirm,
  },
  "confirm-mac-checking": {
    params: { viaNativeApp: true, prepareGatewayFallback: never },
    then: confirm,
  },
  starting: { progress: { busy: true }, then: confirm },
  reconnecting: { progress: { busy: true, connected: false }, then: confirm },
  "not-started-by-hand": {},
  "not-started": { then: confirm },
  failed: {
    progress: { failure: FAILURE, failureDetails: LOG.join("\n") },
    then: confirm,
  },
  "failed-disconnected": { progress: { failure: FAILURE, connected: false }, then: confirm },
  "failed-checking": {
    params: { onCheckStatus: never },
    progress: { failure: FAILURE },
    then: check,
  },
  "failed-slow-check": {
    params: { onCheckStatus: () => later(700), prepareRetry: () => later(700).then(refuse) },
    progress: { failure: FAILURE },
    then: confirm,
  },
  "failed-refreshed": { progress: { failure: FAILURE }, then: check },
  "failed-check-failed": {
    params: { onCheckStatus: refuse },
    progress: { failure: FAILURE },
    then: check,
  },
  run: { progress: { run: RUNS["Live, with output"], busy: true } },
  "run-scheduled": {
    progress: {
      run: run({
        phase: "restarting",
        steps: [step("activating", "completed"), step("restarting", "in_progress")],
      }),
      busy: true,
      restartScheduled: true,
    },
  },
  "run-read-error": {
    progress: {
      run: RUNS["Live, silent step"],
      busy: true,
      live: false,
      readError: "Couldn’t check the update status. The Gateway did not answer in time.",
    },
  },
  "run-succeeded": { progress: { run: RUNS.Succeeded } },
  "run-failed": { progress: { run: RUNS["Went back to the old version"] } },
};

const UPGRADES: readonly ScopeUpgradeState[] = [
  { phase: "available" },
  { phase: "requesting" },
  { phase: "pending", requestId: "r-1" },
  { phase: "error", message: "The request was closed.", retryable: false },
];

@Component({
  selector: "gallery-updates",
  imports: [
    DevicePairingHost,
    GalleryState,
    ScopeUpgradeActions,
    UpdateDialog,
    UpdateGitRevisions,
    UpdateRunView,
  ],
  template: `
    <gallery-state label="Update dialog">
      <div class="row">
        @for (name of sceneNames; track name) {
          <button type="button" [id]="name" (click)="open(name)">{{ name }}</button>
        }
      </div>
    </gallery-state>

    <gallery-state label="Dialog for a new device">
      <div class="row">
        <button type="button" id="pairing-loading" (click)="pair(true)">Loads forever</button>
        <button type="button" id="pairing-failed" (click)="pair(false)">Does not load</button>
      </div>
    </gallery-state>

    <gallery-state label="Asking for more access">
      <div class="row">
        @for (state of upgrades; track $index) {
          <app-scope-upgrade-actions [state]="state" />
        }
      </div>
    </gallery-state>

    <gallery-state label="Git revisions">
      <openclaw-update-git-revisions [schedule]="null" [updateAvailable]="git" />
    </gallery-state>

    @for (name of runNames; track name) {
      <gallery-state [label]="'Report: ' + name">
        <openclaw-update-run-view [run]="runs[name]" [connected]="true" [live]="true" />
      </gallery-state>
    }
    <gallery-state label="Report: disconnected">
      <openclaw-update-run-view [run]="runs['Live, silent step']" [connected]="false" />
    </gallery-state>

    @if (flow(); as flow) {
      <openclaw-update-dialog [flow]="flow" />
    }
    <app-device-pairing-host [pairing]="pairing()" />
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-4);
    }

    openclaw-update-run-view {
      max-width: 500px;
    }
  `,
  providers: [
    {
      provide: DEVICE_PAIRING_VIEW,
      useValue: (): Promise<Type<DevicePairingView>> => (pairingLoads ? never() : refuse()),
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class UpdatesSection {
  protected readonly sceneNames = Object.keys(SCENES);
  protected readonly runs = RUNS;
  protected readonly runNames = Object.keys(RUNS) as (keyof typeof RUNS)[];
  protected readonly upgrades = UPGRADES;
  protected readonly git = GIT;
  protected readonly flow = signal<UpdateFlow | null>(null);
  protected readonly pairing = signal<DevicePairing>({
    open: false,
    disconnected: false,
    sshConfig: undefined,
    lifecycle: { phase: "selection", access: "full" },
    nowMs: 0,
    pendingCount: 0,
    refresh: async () => undefined,
    setAccess: () => undefined,
    close: () => this.pairing.update((pairing) => ({ ...pairing, open: false })),
    manageDevices: () => undefined,
    getApps: () => undefined,
  });

  protected open(name: string): void {
    const { params, progress, then } = SCENES[name]!;
    const flow = new UpdateFlow(
      {
        updateAvailable: PACKAGE,
        updateSchedule: null,
        viaNativeApp: false,
        ...(progress?.run && { existingRun: progress.run }),
        isCurrentTarget: () => true,
        canStartNativeUpdate: () => true,
        startGatewayUpdate: () => undefined,
        onCheckStatus: async () => true,
        onReviewUpdate: () => undefined,
        watchUpdateProgress: (listener) => {
          const report = (patch: Partial<UpdateProgress> = {}) =>
            listener({
              run: null,
              busy: false,
              connected: true,
              restartScheduled: false,
              live: true,
              failure: null,
              ...patch,
            });
          report(progress?.run ? progress : {});
          report(progress);
          return () => undefined;
        },
        ...params,
      },
      () => this.flow.set(null),
    );
    this.flow.set(flow);
    then?.(flow);
  }

  protected pair(loads: boolean): void {
    pairingLoads = loads;
    this.pairing.update((pairing) => ({ ...pairing, open: true }));
  }
}

let pairingLoads = false;
