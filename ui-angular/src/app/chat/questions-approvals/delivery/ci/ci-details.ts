import { computed, signal, untracked, type Signal } from "@angular/core";
import type {
  ControlUiSessionPullRequestCheck,
  ControlUiSessionPullRequestCheckDetails,
  ControlUiSessionPullRequestCheckStep,
} from "@openclaw-src/gateway/control-ui-contract.js";
import { registerChatCiEnglish } from "@ui/i18n/locales/en-chat-ci.ts";
import { registerGitHubEnglish } from "@ui/i18n/locales/en-github.ts";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { createGatewayConnectionLifecycle } from "@ui/lib/gateway-connection-lifecycle.ts";
import { resolveSafeExternalUrl } from "@ui/lib/open-external-url.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createTimeout } from "../../../../core/adapters/timers";
import { bindCiSource, type CiSource } from "./ci-source";

registerEnglishCatalog(registerChatCiEnglish);
registerEnglishCatalog(registerGitHubEnglish);

const REFRESH_MS = 30_000;
const RATE_LIMIT_MS = 60_000;
const MAX_TIMEOUT_MS = 2_147_483_647;
const CHECK_ORDER = { failed: 0, running: 1, passed: 2, skipped: 3 } as const;

export type CiCheckState = ControlUiSessionPullRequestCheck["state"] | "queued";

const STEP_CONCLUSIONS = new Map<string, CiCheckState>([
  ["success", "passed"],
  ["failure", "failed"],
  ["timed_out", "failed"],
  ["action_required", "failed"],
  ["startup_failure", "failed"],
  ["skipped", "skipped"],
  ["neutral", "skipped"],
  ["cancelled", "skipped"],
]);
const STATUS_LABELS = {
  passed: "chat.pullRequests.checksPassed",
  failed: "chat.pullRequests.checksFailed",
  running: "chat.pullRequests.checksRunning",
  skipped: "chat.pullRequests.checksSkipped",
  queued: "chat.pullRequests.checksQueued",
} as const;

/** Icons: a check, a crossed circle, a spinner, a circle with a dash, and a clock when queued. */
export interface CiStatusView {
  readonly state: CiCheckState;
  readonly label: string;
}

export interface CiStepView {
  readonly number: number;
  readonly name: string;
  readonly status: CiStatusView;
  /** Empty while it is not known. */
  readonly duration: string;
}

export interface CiJobView {
  readonly id: number;
  /** For the style of the row. `status` can be "queued" for a job that did not start. */
  readonly state: ControlUiSessionPullRequestCheck["state"];
  readonly status: CiStatusView;
  readonly name: string;
  readonly duration: string;
  readonly open: boolean;
  readonly steps: readonly CiStepView[];
  /** Instead of the steps. */
  readonly noSteps: string | undefined;
  readonly link: { readonly href: string; readonly label: string } | undefined;
}

export interface CiDetailsView {
  /** Before the first answer. */
  readonly loading: string | undefined;
  readonly notice:
    | {
        readonly state: "rate-limited" | "unavailable";
        readonly text: string;
        /** When the server answers again. */
        readonly retryAfter: string | undefined;
        readonly retry: { readonly label: string; readonly disabled: boolean };
      }
    | undefined;
  /** For `aria-busy` of the list. */
  readonly busy: boolean;
  readonly jobs: readonly CiJobView[];
  readonly skipped:
    | {
        readonly status: CiStatusView;
        readonly label: string;
        readonly jobs: readonly CiJobView[];
      }
    | undefined;
  readonly empty: string | undefined;
}

export interface CiDetails {
  readonly view: Signal<CiDetailsView>;
  /** The user opened or closed a job. */
  toggle(id: number, open: boolean): void;
  retry(): void;
}

const status = (state: CiCheckState): CiStatusView => ({ state, label: t(STATUS_LABELS[state]) });

function stepState(step: ControlUiSessionPullRequestCheckStep): CiCheckState {
  return step.status === "in_progress"
    ? "running"
    : (STEP_CONCLUSIONS.get(step.conclusion ?? "") ?? "queued");
}

function duration(item: { startedAt?: string; completedAt?: string }, running: boolean): string {
  const start = item.startedAt ? Date.parse(item.startedAt) : Number.NaN;
  const end = item.completedAt ? Date.parse(item.completedAt) : running ? Date.now() : Number.NaN;
  return Number.isFinite(start) && Number.isFinite(end) && end >= start
    ? (formatDurationCompact(end - start) ?? "")
    : "";
}

function jobView(check: ControlUiSessionPullRequestCheck, open: boolean): CiJobView {
  const state =
    check.state === "running" && check.status !== "in_progress" ? "queued" : check.state;
  const href = check.detailsUrl && resolveSafeExternalUrl(check.detailsUrl, document.baseURI);
  return {
    id: check.id,
    state: check.state,
    status: status(state),
    name: check.name,
    duration: duration(check, state === "running"),
    open,
    steps: (check.steps ?? [])
      .toSorted((left, right) => left.number - right.number)
      .map((step) => ({
        number: step.number,
        name: step.name,
        status: status(stepState(step)),
        duration: duration(step, stepState(step) === "running"),
      })),
    noSteps: check.steps?.length
      ? undefined
      : t(
          check.source === "check"
            ? "chat.pullRequests.checksNoSteps"
            : "chat.pullRequests.checksStepsUnavailable",
        ),
    link: href
      ? {
          href,
          label: t(
            check.source === "actions"
              ? "chat.pullRequests.openJob"
              : "chat.pullRequests.openCheck",
          ),
        }
      : undefined,
  };
}

const byState = (left: ControlUiSessionPullRequestCheck, right: ControlUiSessionPullRequestCheck) =>
  CHECK_ORDER[left.state] - CHECK_ORDER[right.state];

/**
 * The jobs and steps behind the checks of a pull request. They are read while the panel is on
 * screen and again every 30 seconds. Port of ui/src/pages/chat/components/chat-ci-details.tsx.
 */
export function createCiDetails(source: CiSource): CiDetails {
  const connection = createGatewayConnectionLifecycle({ client: null, phase: "stopped" });
  const accepted = signal<ControlUiSessionPullRequestCheckDetails | undefined>(undefined);
  const failure = signal<string | undefined>(undefined);
  const controller = signal<AbortController | undefined>(undefined);
  const retryAt = signal(0);
  const expanded = signal<ReadonlyMap<number, boolean>>(new Map());
  const refresh = createTimeout(() => load(), REFRESH_MS);
  const retryAvailable = createTimeout(() => retryAt.set(0));
  let expansionInitialized = false;

  const target = () => {
    const pullRequest = source.pullRequest();
    return JSON.stringify([
      source.sessionKey(),
      pullRequest?.owner,
      pullRequest?.repo,
      pullRequest?.number,
      pullRequest?.headSha,
    ]);
  };
  const cancel = () => {
    untracked(controller)?.abort();
    controller.set(undefined);
    refresh.cancel();
    retryAvailable.cancel();
    failure.set(undefined);
  };
  const binding = bindCiSource(source, {
    kind: "details",
    target,
    session: () => [source.sessionKey()],
    transition: (snapshot) => connection.transition(snapshot),
    reset() {
      cancel();
      accepted.set(undefined);
      retryAt.set(0);
      expanded.set(new Map());
      expansionInitialized = false;
    },
    show: () => load(),
    hide: cancel,
    dispose() {
      connection.dispose();
      untracked(controller)?.abort();
    },
  });

  const waitForRetry = (until: number) =>
    retryAvailable.schedule(Math.min(MAX_TIMEOUT_MS, Math.max(0, until - Date.now())));
  /** Opens the first job that needs attention, and forgets jobs that are gone. */
  const expandJobs = (checks: readonly ControlUiSessionPullRequestCheck[]) => {
    const next = new Map(untracked(expanded));
    if (!expansionInitialized && checks.length > 0) {
      expansionInitialized = true;
      const first = checks
        .toSorted(byState)
        .find((check) => check.state === "failed" || check.state === "running");
      if (first) {
        next.set(first.id, true);
      }
    }
    const ids = new Set(checks.map((check) => check.id));
    expanded.set(new Map([...next].filter(([id]) => ids.has(id))));
  };

  function load(): void {
    untracked(() => {
      if (!binding.isActive() || !binding.visible() || controller()) {
        return;
      }
      if (Date.now() < retryAt()) {
        waitForRetry(retryAt());
        return;
      }
      void read();
    });
  }
  async function read(): Promise<void> {
    const pullRequest = source.pullRequest();
    const sessionKey = source.sessionKey();
    const scope = connection.capture();
    if (!scope || !source.gateway() || !pullRequest?.headSha || !sessionKey) {
      failure.set(t("chat.pullRequests.checksUnavailable"));
      return;
    }
    const { owner, repo, number, headSha } = pullRequest;
    const own = new AbortController();
    const requested = target();
    const current = () =>
      binding.isActive() &&
      connection.isCurrent(scope) &&
      untracked(() => controller() === own && binding.visible() && target() === requested);
    refresh.cancel();
    failure.set(undefined);
    controller.set(own);
    try {
      const result = await scope.client.request<ControlUiSessionPullRequestCheckDetails>(
        "controlUi.sessionPullRequests.checks",
        { sessionKey, owner, repo, number, headSha },
        { signal: own.signal },
      );
      if (!current()) {
        return;
      }
      accepted.set(result);
      const until =
        Date.now() + Math.max(0, result.retryAfterMs ?? (result.rateLimited ? RATE_LIMIT_MS : 0));
      retryAt.set(until);
      expandJobs(result.checks);
      if (until > Date.now()) {
        waitForRetry(until);
      } else if (result.status === "ready") {
        refresh.schedule();
      }
    } catch (error) {
      if (current()) {
        accepted.set(undefined);
        failure.set(formatUiError(error, t("chat.pullRequests.checksUnavailable")));
      }
    } finally {
      if (untracked(controller) === own) {
        controller.set(undefined);
      }
    }
  }

  return {
    view: computed((): CiDetailsView => {
      const result = accepted();
      const error = failure();
      const busy = controller() !== undefined;
      const wait = Math.max(0, retryAt() - Date.now());
      const checks = error === undefined ? (result?.checks ?? []) : [];
      const open = expanded();
      const view = (check: ControlUiSessionPullRequestCheck) =>
        jobView(check, open.get(check.id) ?? false);
      const skipped = checks.filter((check) => check.state === "skipped");
      const incomplete =
        result && (result.rateLimited || result.status !== "ready" || Boolean(result.error));
      return {
        loading: busy && !result ? t("chat.pullRequests.checksLoading") : undefined,
        notice:
          error !== undefined || incomplete
            ? {
                state: error === undefined && result?.rateLimited ? "rate-limited" : "unavailable",
                text:
                  error ??
                  t(
                    result?.rateLimited
                      ? "chat.pullRequests.checksRateLimited"
                      : result?.status === "stale"
                        ? "chat.pullRequests.checksStale"
                        : "chat.pullRequests.checksUnavailable",
                  ),
                retryAfter:
                  wait > 0
                    ? t("chat.pullRequests.checksRetryAfter", {
                        duration: formatDurationCompact(wait) ?? "",
                      })
                    : undefined,
                retry: { label: t("common.retry"), disabled: busy || wait > 0 },
              }
            : undefined,
        busy,
        jobs: checks
          .filter((check) => check.state !== "skipped")
          .toSorted(byState)
          .map(view),
        skipped: skipped.length
          ? {
              status: status("skipped"),
              label: t("chat.pullRequests.checksSkippedCount", { count: String(skipped.length) }),
              jobs: skipped.map(view),
            }
          : undefined,
        empty:
          result?.status === "ready" && !checks.length && !incomplete
            ? t("chat.pullRequests.checksEmpty")
            : undefined,
      };
    }),
    toggle: (id, open) => expanded.update((jobs) => new Map(jobs).set(id, open)),
    retry: load,
  };
}
