import { computed, linkedSignal, untracked, type Signal } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import {
  isAcknowledgedAbandonedUpdateRun,
  type UpdateRunRecord,
} from "@openclaw-src/infra/update-run-record.ts";
import { isReleaseUpdateRun } from "@openclaw-src/infra/update-run-timing.ts";
import {
  classifyUpdateOutcome,
  isReportableUpdateRun,
} from "@openclaw-src/shared/update-outcome-classification.ts";
import type { UpdateFailureReportNotice } from "@ui/app/overlays-types.ts";
import { historicalUpdateHeadline } from "@ui/app/update-guidance.ts";
import { formatUpdateRunDuration } from "@ui/app/update-run-projection.ts";
import { describeUpdateFailure } from "@ui/app/update-run-report.ts";
import {
  formatUpdateCampaignLabel,
  getUpdateGitComparison,
  getUpdateGitRevisions,
  isUpdateActionable,
} from "@ui/app/update-schedule-projection.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerUpdateActionsEnglish } from "@ui/i18n/locales/en-update-actions.ts";
import { registerUpdateHistoryEnglish } from "@ui/i18n/locales/en-update-history.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { formatTimeAgo } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  UPDATES_CHANNELS,
  type UpdatesChannel,
  type UpdatesViewProps,
} from "@ui/pages/config/updates-types.ts";
import type { ToggleRow } from "../shell/config-page-view";
import { createReadView } from "../shell/read-view";
import { createUpdateCommand } from "./update-command";
import {
  createUpdateHistory,
  describePastUpdates,
  formatUpdateTime,
  typicalUpdate,
  updateOutput,
  updateTarget,
  updateWarnings,
  type PastUpdatesView,
  type UpdateOutput,
  type UpdateWarning,
} from "./update-history";
import { updateSteps, type UpdateStepView } from "./update-steps";
import { createUpdatesSchedule, type UpdatesSchedule } from "./updates-schedule";

registerEnglishCatalog(registerUpdateActionsEnglish);
registerEnglishCatalog(registerUpdateHistoryEnglish);
registerEnglishCatalog(registerSettingsEnglish);

const RECOVERY_DOCS = "https://docs.openclaw.ai/cli/update/repair-and-recovery";

export type UpdatesInput = UpdatesViewProps & {
  /** The whole history instead of the current state with the last updates. */
  readonly full: boolean;
  readonly historyHref: string;
};

export type UpdateButtonName = "update" | "retry" | "check" | "hold" | "diagnose" | "report";

export type UpdateButton = {
  readonly name: UpdateButtonName;
  readonly label: string;
  /** Why it is disabled, as far as a person can do something about it. */
  readonly title: string;
  readonly disabled: boolean;
  readonly primary: boolean;
  readonly busy: boolean;
  readonly run: () => void;
};

type Link = { readonly label: string; readonly href: string };

type RunningUpdate = {
  readonly kind: "running" | "restarting";
  readonly tone: "accent" | "warn";
  readonly icon: "pause";
  readonly title: string;
  readonly when: string;
  readonly runId: string;
  readonly steps: readonly UpdateStepView[];
  readonly note: string;
  /** The next update waits already. It counts down. */
  readonly next: string | null;
  readonly readError: string | null;
};

type FailedUpdate = {
  readonly kind: "failed";
  readonly tone: "danger";
  readonly icon: "rotateCcw" | "x";
  readonly title: string;
  readonly when: string;
  readonly runId: string;
  readonly summary: string;
  readonly warnings: readonly UpdateWarning[];
  readonly next: string | null;
  readonly actions: readonly UpdateButton[];
  readonly report: {
    readonly text: string;
    readonly link: Link | null;
    readonly message: string | null;
  } | null;
  readonly details: {
    readonly steps: readonly UpdateStepView[];
    readonly output: UpdateOutput | null;
    readonly hostHint: string | null;
  };
};

type UnclearUpdate = {
  readonly kind: "read-failed" | "recorded";
  readonly tone: "danger";
  readonly icon: "alertTriangle";
  readonly title: string;
  readonly text: string;
  readonly output: string | null;
  readonly actions: readonly UpdateButton[];
};

type UpdateStatus = {
  readonly kind: "status" | "scheduled";
  readonly tone: "ok" | "accent" | "warn" | "quiet";
  readonly icon: "clock" | "check" | "alertTriangle" | "download";
  readonly title: string;
  readonly body: {
    readonly text: string;
    readonly announce: boolean;
    readonly output: string | null;
  } | null;
  readonly countdown: string | null;
  /** What an update would bring. Null: there is nothing to install. */
  readonly offer: {
    readonly commits: readonly {
      readonly sha: string;
      readonly short: string;
      readonly subject: string;
    }[];
    readonly more: string | null;
    readonly compare: Link | null;
  } | null;
  readonly notes: readonly string[];
  readonly actions: readonly UpdateButton[];
};

export type CurrentUpdate = RunningUpdate | FailedUpdate | UnclearUpdate | UpdateStatus;

export type UpdateHistoryView =
  | { readonly kind: "unavailable" | "loading"; readonly message: string | null }
  | { readonly kind: "error"; readonly message: string; readonly retry: () => void }
  | ({ readonly kind: "ready"; readonly allHref: string | null } & PastUpdatesView);

export type UpdateFacts = {
  readonly version: string;
  readonly commit: { readonly sha: string; readonly short: string } | null;
  readonly installedAs: string;
  readonly channel: {
    readonly setting: "update.channel";
    readonly title: string;
    readonly value: UpdatesChannel;
    readonly options: readonly { readonly value: UpdatesChannel; readonly label: string }[];
    readonly disabled: boolean;
    readonly change: (channel: UpdatesChannel) => void;
  };
  readonly checks: ToggleRow;
  /** Null: the host installs updates. `automaticNote` says so. */
  readonly automatic: ToggleRow | null;
  readonly automaticNote: string | null;
  readonly showSchedule: boolean;
  readonly typical: string | null;
  /** Only when the current state does not offer the check itself. */
  readonly check: UpdateButton | null;
  readonly links: readonly Link[];
};

export type UpdatesView = {
  readonly adminNotice: Signal<string | null>;
  /** Null in the full history. */
  readonly current: Signal<CurrentUpdate | null>;
  readonly history: Signal<UpdateHistoryView>;
  /** Back from the full history. */
  readonly backHref: Signal<string | null>;
  readonly facts: Signal<UpdateFacts>;
  readonly schedule: UpdatesSchedule;
  /** The confirmation could not be shown. */
  readonly startError: Signal<{ readonly message: string; readonly retry: () => void } | null>;
};

const channelLabel = (channel: UpdatesChannel) =>
  t(`updates.channel.${channel === "extended-stable" ? "extendedStable" : channel}`);

function describeReport({
  result,
}: UpdateFailureReportNotice): NonNullable<FailedUpdate["report"]> {
  const link =
    "url" in result && result.url
      ? { href: result.url, label: t("updates.page.openIssue") }
      : "fallbackUrl" in result && result.fallbackUrl
        ? { href: result.fallbackUrl, label: t("updates.page.openPrefilledIssue") }
        : null;
  return {
    text: t(
      {
        created: "updates.page.reportCreated",
        fallback: "updates.page.reportFallback",
        pending: "updates.page.reportPending",
        retryable: "updates.page.reportRetryable",
        duplicate: "updates.page.reportDuplicate",
        error: "updates.page.reportError",
      }[result.status],
    ),
    link,
    message: "message" in result ? result.message || null : null,
  };
}

/** Whether the person should still look for a cause on the machine itself. */
function needsHostHint({ target, verification }: UpdateRunRecord): boolean {
  const restored =
    verification.rollbackOutcome?.status === "succeeded" &&
    verification.serviceRunning &&
    verification.coreReady;
  return target.installationMethod !== "ocm" && !restored;
}

type CurrentState =
  | { readonly kind: "running" | "restarting" | "failed"; readonly run: UpdateRunRecord }
  | { readonly kind: "read-failed"; readonly text: string }
  | { readonly kind: "recorded"; readonly text: string; readonly output: string | null }
  | { readonly kind: "scheduled" | "status" };

/**
 * State, texts and commands of the updates page. Port of GatewayUpdates in
 * ui/src/pages/config/updates.tsx. Needs an injection context.
 */
export function createUpdatesView(input: Signal<UpdatesInput>): UpdatesView {
  const update = computed(() => input().update, { equal: () => false });
  const schedule = computed(() => update().updateSchedule, { equal: () => false });
  const statusRead = createReadView(
    () => input().statusRead,
    (value) => value,
  );
  const history = createUpdateHistory(() => ({
    client: input().historyClient,
    latestRun: update().updateRun,
    full: input().full,
  }));

  const starting = createUpdateCommand(input);
  const holding = createUpdateCommand(input);
  const reporting = createUpdateCommand(input);
  const startFailure = linkedSignal<object | undefined, { readonly error: unknown } | null>({
    source: computed(() => input().commandScope),
    computation: () => null,
  });

  function startUpdate() {
    startFailure.set(null);
    void starting.run(
      "update",
      () => input().onUpdateNow(),
      (error) => startFailure.set({ error }),
    );
  }

  const checking = computed(() => update().updateStatusRefreshing || statusRead().pending);
  const hostInstall = computed(() => {
    const install = schedule()?.install;
    return install?.kind === "host" ? install : null;
  });
  const canUpdate = computed(() => input().canUpdate && !hostInstall());

  const settings = computed(() => {
    const saved = asNullableRecord(input().configObject["update"]);
    const auto = asNullableRecord(saved?.["auto"]);
    const findChannel = (value: unknown) =>
      UPDATES_CHANNELS.find((candidate) => candidate === value);
    const channel = findChannel(saved?.["channel"]) ?? findChannel(schedule()?.channel) ?? "stable";
    const enabled = auto?.["enabled"];
    const expression = auto?.["schedule"];
    return {
      channel,
      autoEnabled: typeof enabled === "boolean" ? enabled : (schedule()?.autoEnabled ?? false),
      expression: typeof expression === "string" ? expression : undefined,
      extendedStable: channel === "extended-stable",
      checksDisabled: saved?.["checkOnStart"] === false,
      devPackage: channel === "dev" && schedule()?.install?.kind === "package",
    };
  });

  const comparison = computed(() => getUpdateGitComparison(schedule(), update().updateAvailable));
  const branch = computed(() => {
    const target = schedule()?.target;
    const ref =
      update().updateAvailable?.upstreamRef ??
      (target?.kind === "git" ? target.upstreamRef : undefined);
    return ref?.replace(/^origin\//u, "") ?? "main";
  });
  /** The commits of the last announcement, unless the comparison moved on since. */
  const commits = computed(() => {
    const available = update().updateAvailable;
    const current = comparison();
    return current &&
      current.commitsBehind === available?.commitsBehind &&
      current.currentSha === available?.currentSha &&
      current.upstreamSha === available?.upstreamSha
      ? (available?.commits ?? [])
      : [];
  });

  const checkRequired = computed(() => {
    const current = schedule();
    const git = current?.install?.git?.status;
    return Boolean(
      update().updateStatusCheckBanner &&
      !isUpdateActionable(update().updateAvailable, current, input().updateBusy) &&
      current?.target?.kind !== "package" &&
      git !== "behind" &&
      git !== "diverged",
    );
  });
  const startBlocked = computed(() => {
    const { connected, canAdmin, updateBusy } = input();
    return (
      !connected ||
      !canAdmin ||
      !canUpdate() ||
      starting.pending() !== null ||
      updateBusy ||
      checking()
    );
  });
  const updateDisabled = computed(() => startBlocked() || checkRequired());
  const checkDisabled = computed(() => !input().canCheckStatus || checking() || input().updateBusy);
  const reportPending = computed(
    () => reporting.pending() !== null || update().updateFailureReportBusy,
  );
  const failureCommandBlocked = computed(() => input().updateBusy || checking() || reportPending());
  const holdDisabled = computed(
    () =>
      holding.pending() === (schedule()?.campaign?.id ?? "") || input().updateBusy || checking(),
  );

  const guarded = (disabled: () => boolean, run: () => void) => () => {
    if (!untracked(disabled)) {
      run();
    }
  };

  function updateButton(label: string, primary: boolean): UpdateButton {
    const { canAdmin, updateBusy } = input();
    const title = !canAdmin
      ? t("updates.adminRequiredTooltip")
      : checking() && !updateBusy
        ? t("updates.page.checking")
        : checkRequired()
          ? t("updates.page.checkRequired")
          : "";
    return {
      name: "update",
      label: updateBusy ? t("updates.page.updating") : label,
      title,
      disabled: updateDisabled(),
      primary,
      busy: false,
      run: guarded(updateDisabled, startUpdate),
    };
  }

  function retryButton(primary: boolean, title = ""): UpdateButton {
    return {
      name: "retry",
      label: t("updates.page.retryUpdate"),
      title,
      disabled: startBlocked(),
      primary,
      busy: false,
      run: guarded(startBlocked, startUpdate),
    };
  }

  function checkButton(label = t("updates.page.checkForUpdates")): UpdateButton {
    return {
      name: "check",
      label,
      title: checking()
        ? t("updates.page.checking")
        : input().canCheckStatus
          ? ""
          : t("updates.adminRequiredTooltip"),
      disabled: checkDisabled(),
      primary: false,
      busy: checking(),
      run: guarded(checkDisabled, () => {
        // The overlay state shows a failed check.
        input()
          .onCheckStatus()
          .catch(() => undefined);
      }),
    };
  }

  function diagnoseButton(attemptId: string, primary = false): UpdateButton {
    const disabled = () => failureCommandBlocked() || !input().canDiagnose;
    return {
      name: "diagnose",
      label: t("updates.history.now.askOpenClaw"),
      title: input().canDiagnose ? "" : t("updates.adminRequiredTooltip"),
      disabled: disabled(),
      primary,
      busy: false,
      run: guarded(disabled, () => input().onDiagnoseFailure(attemptId)),
    };
  }

  function reportButton(attemptId: string): UpdateButton {
    const disabled = () => failureCommandBlocked() || !input().canReport;
    return {
      name: "report",
      label: t(reportPending() ? "updates.page.reportSubmitting" : "updates.page.reportFailure"),
      title: input().canReport ? "" : t("updates.page.reportOwnerRequired"),
      disabled: disabled(),
      primary: false,
      busy: false,
      run: guarded(
        disabled,
        () => void reporting.run("report", () => input().onReportFailure(attemptId)),
      ),
    };
  }

  function holdButton(campaignId: string): UpdateButton {
    return {
      name: "hold",
      label: t("updates.holdOneHour"),
      title: "",
      disabled: holdDisabled(),
      primary: false,
      busy: false,
      run: guarded(holdDisabled, () => void holding.run(campaignId, () => input().onHoldUpdate())),
    };
  }

  /** What a past run means for the version that the gateway serves now. */
  const historical = computed(() => {
    const run = update().updateRun;
    const { connected, gatewayVersion, gatewayBuildId } = input();
    return run
      ? historicalUpdateHeadline(
          run,
          connected ? { version: gatewayVersion, buildId: gatewayBuildId } : undefined,
        )
      : null;
  });

  const state = computed((): CurrentState => {
    const { updateRun: run, updateStatusBanner: banner, ...overlay } = update();
    if (run?.status === "running") {
      const restarting = run.phase === "restarting" && !overlay.updateRunRestartScheduled;
      return { kind: restarting || !input().connected ? "restarting" : "running", run };
    }
    if (
      run &&
      !historical() &&
      !isAcknowledgedAbandonedUpdateRun(run) &&
      isReportableUpdateRun(run)
    ) {
      return { kind: "failed", run };
    }
    if (run && banner?.source === "read") {
      return { kind: "read-failed", text: banner.text };
    }
    const attempt = overlay.recordedUpdateAttempt;
    if (
      !run &&
      banner &&
      banner.tone !== "info" &&
      (!attempt || classifyUpdateOutcome(attempt) !== "noop")
    ) {
      return { kind: "recorded", text: banner.text, output: banner.details ?? null };
    }
    return { kind: schedule()?.campaign ? "scheduled" : "status" };
  });

  const baseStatus = computed(() => {
    const status = (
      tone: "ok" | "accent" | "warn" | "muted",
      available: boolean,
      title: string,
    ) => ({
      tone,
      available,
      title,
    });
    const host = hostInstall();
    if (host) {
      return status(
        "muted",
        false,
        host.owner
          ? t("updates.page.managedBy", { name: host.owner.displayName })
          : t("updates.page.managedByHost"),
      );
    }
    const git = schedule()?.install?.git;
    const available = update().updateAvailable;
    const behind = comparison()?.commitsBehind;
    if (typeof behind === "number" && behind > 0 && git?.status !== "diverged") {
      return status(
        "accent",
        true,
        behind === 1
          ? t("updates.history.now.newCommit", { branch: branch() })
          : t("updates.history.now.newCommits", { count: String(behind), branch: branch() }),
      );
    }
    const target = schedule()?.target;
    const version =
      target?.kind === "package"
        ? target.version
        : available && available.latestVersion !== available.currentVersion
          ? available.latestVersion
          : undefined;
    if (version) {
      return status("accent", true, t("updates.history.now.versionAvailable", { version }));
    }
    switch (git?.status) {
      case "ahead":
        return status(
          "muted",
          false,
          t(
            git.commitsAhead === 1 ? "updates.page.gitCommitAhead" : "updates.page.gitCommitsAhead",
            { count: String(git.commitsAhead) },
          ),
        );
      case "diverged":
        return status(
          "warn",
          true,
          t("updates.page.gitDiverged", {
            ahead: String(git.commitsAhead),
            behind: String(git.commitsBehind),
          }),
        );
      case "unavailable":
        return status(
          "warn",
          false,
          t(
            git.reason === "fetch-failed"
              ? "updates.page.gitFetchFailed"
              : git.reason === "no-upstream"
                ? "updates.page.gitNoUpstream"
                : "updates.page.gitComparisonFailed",
          ),
        );
      default:
        return git?.status === "current" || schedule()?.install?.kind === "package"
          ? status("ok", false, t("updates.history.now.upToDate"))
          : status(
              "muted",
              false,
              t(
                input().connected
                  ? "updates.page.statusUnavailable"
                  : "updates.history.now.reconnecting",
              ),
            );
    }
  });
  const status = computed(() => {
    const base = { ...baseStatus(), checkFailed: false };
    const { updateBusy } = input();
    if (checking() && !updateBusy) {
      return { ...base, title: t("updates.page.checking") };
    }
    const failed = (title: string) => ({
      ...base,
      tone: "warn" as const,
      title,
      checkFailed: true,
    });
    const { error } = statusRead();
    if (error !== undefined) {
      return failed(formatUiError(error));
    }
    const banner = update().updateStatusCheckBanner;
    return banner && !updateBusy ? failed(banner.text) : base;
  });

  /** The current state offers the check itself. */
  const offersCheck = computed(() => !input().full && state().kind === "status" && canUpdate());

  function describeRunning(kind: RunningUpdate["kind"], run: UpdateRunRecord): RunningUpdate {
    const { connected, nowMs } = input();
    const {
      updateRunRestartScheduled: restartScheduled,
      updateRunLive,
      updateStatusBanner,
    } = update();
    const target = updateTarget(run);
    const campaign = schedule()?.campaign;
    return {
      kind,
      tone: connected ? "accent" : "warn",
      icon: "pause",
      title:
        kind === "restarting"
          ? t("updates.history.now.restarting")
          : restartScheduled
            ? t("updates.run.restartScheduled")
            : target
              ? t("updates.history.now.updatingTo", { target })
              : t("updates.history.now.updating"),
      when: t("updates.history.now.started", {
        time: formatTimeAgo(Math.max(0, (nowMs ?? Date.now()) - run.createdAtMs)),
      }),
      runId: run.runId,
      steps: updateSteps(run, { nowMs, connected, live: updateRunLive, restartScheduled }),
      note:
        kind === "restarting"
          ? t("updates.dialog.restarting")
          : isReleaseUpdateRun(run) && run.before.version
            ? t("updates.history.now.leavePageRollback", { version: run.before.version })
            : t("updates.history.now.leavePage"),
      next:
        campaign && campaign.id !== run.origin.campaignId
          ? t("updates.history.now.next", {
              status: formatUpdateCampaignLabel(schedule(), nowMs) ?? "",
            })
          : null,
      readError: updateStatusBanner?.source === "read" ? updateStatusBanner.text : null,
    };
  }

  function describeFailed(run: UpdateRunRecord): FailedUpdate {
    const { diagnosableUpdateFailureId, reportableUpdateFailureId, updateFailureReportNotice } =
      update();
    const failure = describeUpdateFailure(run);
    const target = updateTarget(run);
    const askFirst = failure.cause === "plugin-failed" && Boolean(diagnosableUpdateFailureId);
    const diagnose = diagnosableUpdateFailureId
      ? [diagnoseButton(diagnosableUpdateFailureId, askFirst)]
      : [];
    const retry = retryButton(
      !askFirst,
      !input().canAdmin
        ? t("updates.adminRequiredTooltip")
        : checking()
          ? t("updates.page.checking")
          : "",
    );
    return {
      kind: "failed",
      tone: "danger",
      icon: run.status === "rolled-back" ? "rotateCcw" : "x",
      title: target
        ? t("updates.history.now.couldntUpdate", { target })
        : t("updates.history.now.didntFinish"),
      when: formatUpdateTime(run.createdAtMs),
      runId: run.runId,
      summary: failure.summary,
      warnings: updateWarnings(run),
      next: failure.next || null,
      actions: [
        ...(askFirst ? [...diagnose, retry] : [retry, ...diagnose]),
        ...(reportableUpdateFailureId ? [reportButton(reportableUpdateFailureId)] : []),
      ],
      report: updateFailureReportNotice ? describeReport(updateFailureReportNotice) : null,
      details: {
        steps: updateSteps(run),
        output: updateOutput(run, failure.next),
        hostHint: needsHostHint(run) ? t("updates.triage.hostHint") : null,
      },
    };
  }

  function describeUnclear(
    current: Extract<CurrentState, { kind: "read-failed" | "recorded" }>,
  ): UnclearUpdate {
    const { diagnosableUpdateFailureId, recordedUpdateAttempt } = update();
    const retryable =
      current.kind === "recorded" &&
      classifyUpdateOutcome(recordedUpdateAttempt ?? { status: "error" }) === "failed";
    return {
      kind: current.kind,
      tone: "danger",
      icon: "alertTriangle",
      title: status().title,
      text: current.text,
      output: current.kind === "recorded" ? current.output : null,
      actions: [
        checkButton(t("updates.page.checkStatus")),
        ...(diagnosableUpdateFailureId ? [diagnoseButton(diagnosableUpdateFailureId)] : []),
        ...(retryable ? [retryButton(true)] : []),
      ],
    };
  }

  function describeOffer(): UpdateStatus["offer"] {
    const listed = commits();
    const behind = comparison()?.commitsBehind;
    const more = typeof behind === "number" ? behind - listed.length : 0;
    const compareUrl = getUpdateGitRevisions(schedule(), update().updateAvailable)?.compareUrl;
    return {
      commits: listed.map(({ sha, subject }) => ({ sha, short: sha.slice(0, 7), subject })),
      more:
        more > 0 && listed.length > 0
          ? t("updates.history.now.moreCommits", { count: String(more) })
          : null,
      compare: compareUrl ? { href: compareUrl, label: t("updates.history.now.compare") } : null,
    };
  }

  function describeNotes(): string[] {
    const { gatewayVersion } = input();
    const host = hostInstall();
    const notes: string[] = [];
    if (status().tone === "ok" && gatewayVersion) {
      notes.push(
        schedule()?.install?.kind === "git"
          ? t("updates.history.now.upToDateGit", { branch: branch(), version: gatewayVersion })
          : t("updates.history.now.upToDatePackage", {
              version: gatewayVersion,
              channel: channelLabel(settings().channel),
            }),
      );
    }
    if (host) {
      notes.push(host.owner?.updateHint ?? t("updates.page.hostUpdateHint"));
    }
    return notes;
  }

  function describeStatus(kind: UpdateStatus["kind"]): UpdateStatus {
    const { canHoldUpdate, nowMs } = input();
    const { updateStatusBanner: banner, heldUpdateCampaignId } = update();
    const { tone, title, available, checkFailed } = status();
    const campaign = schedule()?.campaign;
    const headline = historical();
    const offer = available || checkFailed || campaign ? describeOffer() : null;
    const actions: UpdateButton[] = [];
    if (canUpdate()) {
      actions.push(
        updateButton(
          t(
            offer && available
              ? "updates.history.now.updateAndRestart"
              : "updates.history.now.updateAnyway",
          ),
          offer !== null && available,
        ),
      );
      if (!offer || offersCheck()) {
        actions.push(checkButton());
      }
      const held =
        campaign?.holdUntilMs !== undefined && campaign.holdUntilMs > (nowMs ?? Date.now());
      if (
        campaign &&
        campaign.state !== "applying" &&
        canHoldUpdate &&
        !held &&
        heldUpdateCampaignId !== campaign.id
      ) {
        actions.push(holdButton(campaign.id));
      }
    }
    const statusTone = tone === "muted" ? (available ? "accent" : "quiet") : tone;
    return {
      kind,
      tone: kind === "scheduled" ? "accent" : statusTone,
      icon:
        kind === "scheduled"
          ? "clock"
          : tone === "ok"
            ? "check"
            : tone === "warn"
              ? "alertTriangle"
              : "download",
      title,
      body: headline
        ? { text: headline, announce: false, output: null }
        : banner
          ? {
              text: banner.text,
              announce: banner.tone !== "info",
              output: banner.details ?? null,
            }
          : null,
      countdown: campaign ? (formatUpdateCampaignLabel(schedule(), nowMs) ?? "") : null,
      offer,
      notes: offer ? [] : describeNotes(),
      actions,
    };
  }

  const current = computed((): CurrentUpdate | null => {
    if (input().full) {
      return null;
    }
    const shown = state();
    switch (shown.kind) {
      case "running":
      case "restarting":
        return describeRunning(shown.kind, shown.run);
      case "failed":
        return describeFailed(shown.run);
      case "read-failed":
      case "recorded":
        return describeUnclear(shown);
      case "scheduled":
      case "status":
        return describeStatus(shown.kind);
    }
  });

  const pastUpdates = computed((): UpdateHistoryView => {
    const read = history();
    const { connected, full, historyHref } = input();
    switch (read.kind) {
      case "unavailable":
        return {
          kind: "unavailable",
          message: connected ? null : t("updates.history.now.reconnecting"),
        };
      case "loading":
        return { kind: "loading", message: t("updates.page.checking") };
      case "error":
        return {
          kind: "error",
          message: `${t("updates.history.loadFailed")} ${formatUiError(read.error)}`,
          retry: read.retry,
        };
      case "ready": {
        const shown = state();
        const past = describePastUpdates(read.runs, {
          full,
          excludeRunId: !full && "run" in shown ? shown.run.runId : undefined,
        });
        return { kind: "ready", ...past, allHref: past.showAll ? historyHref : null };
      }
    }
  });

  const installedAs = () => {
    const install = schedule()?.install;
    if (!install) {
      return t("common.na");
    }
    if (install.kind === "host") {
      return install.owner?.displayName ?? t("updates.installKind.host");
    }
    return install.kind === "git"
      ? t("updates.history.facts.installedOn", {
          kind: t("updates.installKind.git"),
          branch: branch(),
        })
      : t(`updates.installKind.${install.kind}`);
  };

  const typical = computed(() => {
    const read = history();
    const usual = read.kind === "ready" ? typicalUpdate(read.runs) : null;
    if (!usual) {
      return null;
    }
    return [
      t("updates.history.facts.typicalValue", { total: formatUpdateRunDuration(usual.totalMs) }),
      ...(usual.downtimeMs === undefined
        ? []
        : [
            t("updates.history.facts.typicalOffline", {
              downtime: formatUpdateRunDuration(usual.downtimeMs),
            }),
          ]),
    ].join(" · ");
  });

  const configBusy = () => input().configBusy;
  const automaticBlocked = computed(() => {
    const { checksDisabled, extendedStable, devPackage } = settings();
    return configBusy() || checksDisabled || extendedStable || devPackage;
  });
  /** Edits the config unless something forbids it by then. */
  const setting =
    <T>(disabled: () => boolean, change: (value: T) => void) =>
    (value: T) => {
      if (!untracked(disabled)) {
        change(value);
      }
    };

  function automaticHint(): string {
    const { checksDisabled, extendedStable, devPackage } = settings();
    return t(
      extendedStable
        ? "updates.page.extendedStableAutomaticHint"
        : devPackage
          ? "updates.page.devPackageAutomaticHint"
          : checksDisabled
            ? "updates.page.checksDisabledAutomaticHint"
            : "updates.page.automaticUpdatesDescription",
    );
  }

  const facts = computed((): UpdateFacts => {
    const { gatewayVersion, controlUiCommit, connected } = input();
    const { channel, checksDisabled, autoEnabled, extendedStable, devPackage } = settings();
    const channels = UPDATES_CHANNELS.filter(
      (candidate) => candidate !== "extended-stable" || extendedStable,
    );
    return {
      version: gatewayVersion ? `OpenClaw ${gatewayVersion}` : t("common.na"),
      commit: controlUiCommit ? { sha: controlUiCommit, short: controlUiCommit.slice(0, 7) } : null,
      installedAs: installedAs(),
      channel: {
        setting: "update.channel",
        title: t("updates.page.channel"),
        value: channel,
        options: channels.map((value) => ({ value, label: channelLabel(value) })),
        disabled: configBusy(),
        change: setting(configBusy, (value) => input().onChannelChange(value)),
      },
      checks: {
        setting: "update.checkOnStart",
        title: t("updates.page.checkForUpdates"),
        checked: !checksDisabled,
        disabled: configBusy(),
        change: setting(configBusy, (enabled) => input().onUpdateChecksChange(enabled)),
      },
      automatic: canUpdate()
        ? {
            setting: "update.auto.enabled",
            title: t("updates.page.automaticUpdates"),
            description: automaticHint(),
            checked: !extendedStable && autoEnabled,
            disabled: automaticBlocked(),
            change: setting(automaticBlocked, (enabled) =>
              input().onAutomaticUpdatesChange(enabled),
            ),
          }
        : null,
      automaticNote: canUpdate()
        ? null
        : t(connected ? "updates.page.hostManaged" : "updates.dialog.reconnecting"),
      showSchedule: canUpdate() && !extendedStable && !devPackage,
      typical: typical(),
      check:
        !offersCheck() && (update().updateStatusCheckBanner || state().kind === "status")
          ? checkButton()
          : null,
      links: [
        { label: t("updates.history.facts.earlierVersion"), href: RECOVERY_DOCS },
        { label: t("updates.page.troubleshoot"), href: RECOVERY_DOCS },
      ],
    };
  });

  return {
    adminNotice: computed(() => (input().canAdmin ? null : t("updates.adminRequired"))),
    current,
    history: pastUpdates,
    backHref: computed(() => (input().full ? (input().historyHref.split("?")[0] ?? null) : null)),
    facts,
    schedule: createUpdatesSchedule(() => ({
      expression: settings().expression,
      disabled: configBusy() || settings().checksDisabled || !settings().autoEnabled,
      change: (expression) => input().onAutomaticScheduleChange(expression),
    })),
    startError: computed(() => {
      const failure = startFailure();
      return failure
        ? {
            message: formatUiError(failure.error),
            retry: guarded(startBlocked, startUpdate),
          }
        : null;
    }),
  };
}
