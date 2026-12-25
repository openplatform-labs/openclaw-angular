import type {
  ControlUiSessionPullRequest,
  ControlUiSessionPullRequestSnapshot,
} from "@openclaw-src/gateway/control-ui-contract.js";
import { registerGitHubEnglish } from "@ui/i18n/locales/en-github.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerGitHubEnglish);

export type PullRequestChecks = ControlUiSessionPullRequest["checks"];
export type PullRequestsStatus = ControlUiSessionPullRequestSnapshot["status"];
export type CheckCountState = "failed" | "passed" | "running" | "skipped";

const STATE_LABELS = {
  merged: "chat.pullRequests.merged",
  draft: "chat.pullRequests.draft",
  closed: "chat.pullRequests.closed",
  open: "chat.pullRequests.open",
} as const;
const CHECK_LABELS = {
  passing: "chat.pullRequests.checksPassing",
  failing: "chat.pullRequests.checksFailing",
  pending: "chat.pullRequests.checksPending",
} as const;
const COUNT_LABELS = {
  failed: "chat.pullRequests.checksFailed",
  passed: "chat.pullRequests.checksPassed",
  running: "chat.pullRequests.checksRunning",
  skipped: "chat.pullRequests.checksSkipped",
} as const;

export const pullRequestStateLabel = (state: ControlUiSessionPullRequest["state"]): string =>
  t(STATE_LABELS[state]);

export const checksStateLabel = (state: NonNullable<PullRequestChecks>["state"]): string =>
  t(CHECK_LABELS[state]);

export const checkCountLabel = (state: CheckCountState): string => t(COUNT_LABELS[state]);

export interface GitDiffView {
  /** "+4". Undefined when it is not known. */
  readonly additions: string | undefined;
  readonly deletions: string | undefined;
}

/** Port of `GitDiffValues` in ui/src/components/session-git-diff.tsx. */
export function resolveGitDiff(
  item: { readonly additions?: number; readonly deletions?: number },
  locale?: string,
): GitDiffView | undefined {
  const { additions, deletions } = item;
  return additions === undefined && deletions === undefined
    ? undefined
    : {
        additions: additions === undefined ? undefined : `+${additions.toLocaleString(locale)}`,
        deletions: deletions === undefined ? undefined : `−${deletions.toLocaleString(locale)}`,
      };
}

export interface CheckCount {
  readonly state: CheckCountState;
  readonly label: string;
  readonly count: number;
}

/** One line for each kind of result that occurs. */
export function resolveCheckCounts(checks: PullRequestChecks, runningFirst = false): CheckCount[] {
  const order: readonly CheckCountState[] = runningFirst
    ? ["failed", "running", "passed", "skipped"]
    : ["failed", "passed", "running", "skipped"];
  return order.flatMap((state) => {
    const count = checks?.[state] ?? 0;
    return count === 0 ? [] : [{ state, label: checkCountLabel(state), count }];
  });
}

/** GitHub was not read, so what is shown can be out of date. */
export function resolveStatusWarning(
  status: PullRequestsStatus,
): { readonly text: string; readonly short: string } | undefined {
  if (status === "ready") {
    return undefined;
  }
  const limited = status === "rate-limited";
  return {
    text: t(limited ? "chat.pullRequests.rateLimited" : "chat.pullRequests.unavailable"),
    short: t(limited ? "chat.pullRequests.rateLimitedShort" : "chat.pullRequests.unavailableShort"),
  };
}
