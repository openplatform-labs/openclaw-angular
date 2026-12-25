import { computed, signal, untracked, type Signal, type WritableSignal } from "@angular/core";
import type { UpdateRunRecord } from "@openclaw-src/infra/update-run-record.ts";
import { isReportableUpdateRun } from "@openclaw-src/shared/update-outcome-classification.ts";
import { hasNativeUpdateBridge, postNativeUpdate } from "@ui/app/native-link-routing.ts";
import type { ConfirmAndStartUpdateParams, UpdateProgress } from "@ui/app/update-confirmation.ts";
import {
  formatUpdateTargetLabel,
  getUpdateGitComparison,
} from "@ui/app/update-schedule-projection.ts";
import { registerUpdateActionsEnglish } from "@ui/i18n/locales/en-update-actions.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerUpdateActionsEnglish);

/** How long the gateway may take to report that it accepted the update. */
const ACCEPT_GRACE_MS = 4_000;

type Phase =
  | { readonly kind: "confirm" | "working" }
  | { readonly kind: "run"; readonly run: UpdateRunRecord }
  | { readonly kind: "failed"; readonly message: string };

type StatusRead =
  { readonly state: "pending" | "success" } | { readonly state: "error"; readonly message: string };

type Target = Pick<ConfirmAndStartUpdateParams, "updateAvailable" | "updateSchedule">;
type ReadTarget = NonNullable<ConfirmAndStartUpdateParams["prepareRetry"]>;
type WatchProgress = NonNullable<ConfirmAndStartUpdateParams["watchUpdateProgress"]>;

type FlowState = {
  readonly phase: Phase;
  readonly target: Target;
  /** The last request to read the update status again. It stays until the next step. */
  readonly statusRead: StatusRead | null;
  readonly progress: UpdateProgress | null;
  /** The macOS app installs the update instead of the gateway. */
  readonly viaNativeApp: boolean;
};

export type UpdateAction = "confirm" | "review" | "check" | "retry";

function describeVersions({ updateAvailable, updateSchedule }: Target): string {
  const version = updateAvailable?.currentVersion?.trim();
  const installed = version ? t("updates.target.version", { version }) : null;
  const available = formatUpdateTargetLabel(updateSchedule, updateAvailable);
  if (installed && available) {
    const behind = getUpdateGitComparison(updateSchedule, updateAvailable) !== null;
    return t(behind ? "updates.confirm.versionsBehind" : "updates.confirm.versions", {
      available,
      installed,
    });
  }
  return installed ?? available ?? "";
}

function describeRequest({ target, viaNativeApp }: FlowState) {
  if (viaNativeApp) {
    return {
      title: t("updates.confirm.macTitle"),
      message: t("updates.confirm.macMessage"),
      confirmLabel: t("updates.confirm.macAction"),
    };
  }
  const known = formatUpdateTargetLabel(target.updateSchedule, target.updateAvailable);
  return {
    title: t("updates.confirm.title"),
    message: t(known ? "updates.confirm.message" : "updates.confirm.noKnownUpdateMessage"),
    confirmLabel: t("updates.confirm.action"),
  };
}

function describeFlow(state: FlowState, params: ConfirmAndStartUpdateParams) {
  const { phase, progress, statusRead, target } = state;
  const { title, message, confirmLabel } = describeRequest(state);
  const run = phase.kind === "run" ? phase.run : null;
  const readError = run ? progress?.readError : null;
  const disconnected = progress?.connected === false;
  const failed = phase.kind === "failed" || (run !== null && isReportableUpdateRun(run));
  const recoverable =
    failed || Boolean(readError) || (phase.kind !== "confirm" && statusRead !== null);
  const recovery = recoverable || (run !== null && run.status !== "running");

  let body = "";
  if (phase.kind === "failed") {
    body = phase.message;
  } else if (phase.kind === "working") {
    body = t(disconnected ? "updates.dialog.reconnecting" : "updates.dialog.starting");
  } else if (phase.kind === "confirm") {
    body = `${message} ${t("updates.confirm.impact")}`;
  }

  let status = "";
  if (disconnected && recoverable) {
    status = t("updates.dialog.checkStatusDisconnected");
  } else if (statusRead?.state === "success" && !readError) {
    status = t("updates.dialog.statusRefreshed");
  }

  const actions = new Set<UpdateAction>();
  if (!recovery) {
    actions.add("confirm");
  }
  if (failed && params.onReviewUpdate) {
    actions.add("review");
  }
  if (recoverable && params.onCheckStatus) {
    actions.add("check");
  }
  if (failed) {
    actions.add("retry");
  }

  return {
    title,
    body,
    confirmLabel,
    /** The update runs or is about to. */
    working: phase.kind === "working" || run?.status === "running",
    /** The status is being read again. */
    checking: statusRead?.state === "pending",
    disconnected,
    recoverable,
    status,
    error: [statusRead?.state === "error" && statusRead.message, readError]
      .filter(Boolean)
      .join("\n"),
    /** What would be installed, only while the person can still decide. */
    target: phase.kind === "confirm" ? { ...target, versions: describeVersions(target) } : null,
    failureDetails:
      phase.kind === "failed" && progress?.failure ? (progress.failureDetails ?? "") : "",
    run,
    restartScheduled: progress?.restartScheduled === true,
    live: progress?.live === true,
    dismissLabel: t(recovery || phase.kind === "working" || run ? "common.close" : "common.cancel"),
    actions,
  };
}

export type UpdateFlowView = ReturnType<typeof describeFlow>;

/**
 * One request to update, from the question to the report: the closure of
 * confirmAndStartUpdateRuntime() in ui/src/app/update-confirmation.runtime.tsx, without its view.
 */
export class UpdateFlow {
  readonly #params: ConfirmAndStartUpdateParams;
  readonly #state: WritableSignal<FlowState>;
  readonly #closed = signal(false);
  readonly #onClose: () => void;
  #prepareRetry: ReadTarget | undefined;
  #stopWatching: (() => void) | undefined;
  #acceptTimer: ReturnType<typeof setTimeout> | undefined;
  #accepted = false;

  readonly closed = this.#closed.asReadonly();
  readonly view: Signal<UpdateFlowView>;

  /** With an existing run it may close at once, because that run is no longer reported. */
  constructor(params: ConfirmAndStartUpdateParams, onClose: () => void) {
    this.#params = params;
    this.#onClose = onClose;
    this.#prepareRetry = params.prepareRetry;
    const { existingRun, updateAvailable, updateSchedule, viaNativeApp } = params;
    this.#state = signal<FlowState>({
      phase: existingRun ? { kind: "run", run: existingRun } : { kind: "confirm" },
      target: { updateAvailable, updateSchedule },
      statusRead: null,
      progress: null,
      viaNativeApp,
    });
    this.view = computed(() => describeFlow(this.#state(), params));
    if (existingRun && params.watchUpdateProgress) {
      this.#watch(params.watchUpdateProgress, ({ run }) => {
        if (run) {
          this.#patch({ phase: { kind: "run", run } });
        }
      });
    }
  }

  /** The person closes the dialog. The update itself goes on. */
  finish(): void {
    const { phase } = this.#now();
    if (!this.#isClosed() && phase.kind === "run" && phase.run.status !== "running") {
      this.#params.onAcknowledge?.();
    }
    this.close();
  }

  close(): void {
    if (this.#isClosed()) {
      return;
    }
    this.#closed.set(true);
    this.#unwatch();
    clearTimeout(this.#acceptTimer);
    this.#onClose();
  }

  review(): void {
    this.finish();
    this.#params.onReviewUpdate?.();
  }

  async confirm(): Promise<void> {
    if (this.#now().phase.kind !== "confirm" || this.#checking() || !this.#keepsTarget()) {
      return;
    }
    // The app came back since the question was asked, so it has to be asked again.
    const owner = this.#restoreNativeOwner();
    if (owner !== "unchanged") {
      if (owner === "restored") {
        this.#patch({ statusRead: null });
      }
      return;
    }
    if (this.#now().viaNativeApp) {
      if (!this.#mayStartNativeUpdate()) {
        return;
      }
      if (postNativeUpdate()) {
        this.finish();
        return;
      }
      const fallback = this.#params.prepareGatewayFallback;
      if (fallback) {
        if (await this.#refreshTarget(fallback)) {
          this.#prepareRetry = fallback;
          this.#patch({ viaNativeApp: false });
        }
        return;
      }
    }
    this.#startOnGateway();
  }

  async checkStatus(): Promise<void> {
    const check = this.#params.onCheckStatus;
    if (!check || this.#checking() || this.#disconnected() || !this.#keepsTarget()) {
      return;
    }
    this.#patch({ statusRead: { state: "pending" } });
    try {
      if (await check()) {
        this.#patch({ statusRead: { state: "success" } });
      } else if (this.#now().progress?.readError) {
        // The progress says what went wrong.
        this.#patch({ statusRead: null });
      } else {
        throw new Error(t("updates.dialog.statusNotRefreshed"));
      }
    } catch (error) {
      this.#reportStatusError(error);
    }
  }

  /** Goes back to the question, with the target that is current by now. */
  async retry(): Promise<void> {
    if (this.#checking() || this.#disconnected() || !this.#keepsTarget()) {
      return;
    }
    if (this.#restoreNativeOwner() === "denied") {
      return;
    }
    if (this.#prepareRetry && !(await this.#refreshTarget(this.#prepareRetry))) {
      return;
    }
    this.#unwatch();
    this.#patch({ phase: { kind: "confirm" }, statusRead: null });
  }

  #startOnGateway(): void {
    const watch = this.#params.watchUpdateProgress;
    if (!watch) {
      this.#params.startGatewayUpdate();
      this.finish();
      return;
    }
    this.#accepted = false;
    clearTimeout(this.#acceptTimer);
    this.#patch({ phase: { kind: "working" } });
    this.#params.startGatewayUpdate();
    // The first report comes at once and may still be about the previous attempt.
    let retained = true;
    this.#watch(watch, (progress) => {
      const stale = retained;
      retained = false;
      if (this.#now().phase.kind !== "confirm") {
        this.#follow(progress, stale);
      }
    });
    if (this.#isClosed()) {
      return;
    }
    this.#acceptTimer = setTimeout(() => {
      if (!this.#accepted && this.#now().phase.kind === "working") {
        this.#patch({ phase: { kind: "failed", message: t("updates.dialog.notStarted") } });
      }
    }, ACCEPT_GRACE_MS);
  }

  #follow(progress: UpdateProgress, stale: boolean): void {
    const { run, failure, readError, busy } = progress;
    if (run && (!stale || run.status === "running")) {
      this.#accepted = true;
      this.#patch({ phase: { kind: "run", run } });
      return;
    }
    const message = [failure, readError].filter(Boolean).join("\n");
    if (message && !stale) {
      this.#patch({ phase: { kind: "failed", message } });
      return;
    }
    this.#accepted ||= busy;
    this.#patch({ phase: { kind: "working" } });
  }

  #watch(watch: WatchProgress, listener: (progress: UpdateProgress) => void): void {
    const stop = watch((progress) => {
      if (this.#isClosed()) {
        return;
      }
      this.#patch({ progress });
      if (this.#now().phase.kind === "run" && !progress.run) {
        // The run belongs to another gateway or account, or was put away elsewhere.
        this.close();
        return;
      }
      listener(progress);
    });
    if (this.#isClosed()) {
      stop();
    } else {
      this.#stopWatching = stop;
    }
  }

  #unwatch(): void {
    this.#stopWatching?.();
    this.#stopWatching = undefined;
  }

  async #refreshTarget(read: ReadTarget): Promise<boolean> {
    this.#patch({ statusRead: { state: "pending" } });
    try {
      const target = await read();
      if (this.#isClosed() || !this.#keepsTarget()) {
        return false;
      }
      if (!target) {
        throw new Error(t("updates.dialog.statusNotRefreshed"));
      }
      const { updateAvailable, updateSchedule } = target;
      this.#patch({ target: { updateAvailable, updateSchedule }, statusRead: null });
      return true;
    } catch (error) {
      this.#reportStatusError(error);
      return false;
    }
  }

  #restoreNativeOwner(): "unchanged" | "restored" | "denied" {
    const { viaNativeApp, prepareGatewayFallback } = this.#params;
    if (
      (!viaNativeApp && !prepareGatewayFallback) ||
      this.#now().viaNativeApp ||
      !hasNativeUpdateBridge()
    ) {
      return "unchanged";
    }
    if (!this.#mayStartNativeUpdate()) {
      return "denied";
    }
    this.#prepareRetry = undefined;
    this.#patch({ viaNativeApp: true });
    return "restored";
  }

  /** The app does not check who asks, so this page has to. */
  #mayStartNativeUpdate(): boolean {
    if (this.#params.canStartNativeUpdate?.() === true) {
      return true;
    }
    this.#patch({ statusRead: { state: "error", message: t("updates.adminRequired") } });
    return false;
  }

  /** Closes the dialog when the page is connected to another gateway by now. */
  #keepsTarget(): boolean {
    if (this.#params.isCurrentTarget()) {
      return true;
    }
    this.close();
    return false;
  }

  #reportStatusError(error: unknown): void {
    this.#patch({ statusRead: { state: "error", message: formatUiError(error) } });
  }

  #patch(patch: Partial<FlowState>): void {
    if (!this.#isClosed()) {
      this.#state.update((state) => ({ ...state, ...patch }));
    }
  }

  #now(): FlowState {
    return untracked(this.#state);
  }

  #isClosed(): boolean {
    return untracked(this.#closed);
  }

  #checking(): boolean {
    return this.#now().statusRead?.state === "pending";
  }

  #disconnected(): boolean {
    return this.#now().progress?.connected === false;
  }
}
