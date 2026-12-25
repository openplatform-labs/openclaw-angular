import type {
  ControlUiSessionPullRequest,
  ControlUiSessionPullRequestSnapshot,
} from "@openclaw-src/gateway/control-ui-contract.js";
import type { IconName } from "@ui/components/icon-data.ts";
import { progressCardPresentation } from "@ui/components/session-progress-card.ts";
import { registerChatGoalsOptionalEnglish } from "@ui/i18n/locales/en-chat-goals-optional.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerGitHubEnglish } from "@ui/i18n/locales/en-github.ts";
import { registerSessionProgressEnglish } from "@ui/i18n/locales/en-session-progress.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import { formatGoalRunStateLabel } from "@ui/pages/chat/chat-goals.ts";
import { projectProgressCardRuntime } from "@ui/pages/chat/chat-progress-card-runtime.ts";
import type { ChatActivityPillsProps } from "@ui/pages/chat/components/chat-activity-pills-types.ts";
import { publicationPullRequestTarget } from "@ui/pages/chat/components/chat-pull-requests.ts";

registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerChatGoalsOptionalEnglish);
registerEnglishCatalog(registerGitHubEnglish);
registerEnglishCatalog(registerSessionProgressEnglish);

// What each pill says and how it looks: goalView, progressView, pullRequestView and publicationView
// of ui/src/pages/chat/components/chat-activity-pills.tsx.

export type Tone = "normal" | "muted" | "ok" | "warn" | "danger" | "purple";
export type Glyph = IconName | "goal" | "bot" | "filledStop" | "spinner" | "github";
type Badge = { icon: Glyph; tone: Tone; label: string };
export type PillView = {
  label: string;
  icon: Glyph;
  tone?: Tone;
  badge?: Badge;
  attention?: boolean;
  shine?: boolean;
  count?: string;
  description?: string;
};

export function goalPill(input: NonNullable<ChatActivityPillsProps["goal"]>): PillView {
  const goal = input.value;
  if (input.pending?.goalId === goal.id && input.pending.action === "resume") {
    return { label: t("chat.goals.resuming"), icon: "spinner" };
  }
  switch (goal.status) {
    case "active":
      return {
        label: formatGoalRunStateLabel(input.goalRunState),
        icon: "goal",
        tone: "ok",
        shine: input.goalRunState === "continuing",
      };
    case "paused":
      return { label: t("chat.activityPills.goal.paused"), icon: "pause", tone: "muted" };
    case "complete":
      return { label: t("chat.activityPills.goal.achieved"), icon: "check", tone: "ok" };
    default:
      return {
        label:
          goal.status === "blocked"
            ? t("chat.activityPills.goal.blocked")
            : goal.status === "usage_limited"
              ? t("chat.activityPills.goal.usageLimit")
              : t("chat.activityPills.goal.budgetReached"),
        icon: "alertTriangle",
        tone: "warn",
        attention: true,
      };
  }
}

export function progressPill(input: NonNullable<ChatActivityPillsProps["progress"]>): PillView {
  const { pane, card } = input;
  const session = pane.selectedSession;
  const runtime = projectProgressCardRuntime(session, pane, card.updatedAt, pane.connected);
  const view = progressCardPresentation(
    card,
    session?.status,
    session?.startedAt,
    session?.endedAt,
    input.hasActiveRun,
    runtime,
  );
  let status: Badge;
  if (input.refresh === "pending") {
    status = { icon: "spinner", tone: "normal", label: t("chat.activityPills.progress.updating") };
  } else if (input.refresh === "failed" || input.refresh === "timeout") {
    status = {
      icon: "alertTriangle",
      tone: "warn",
      label: t("chat.activityPills.progress.updateUnavailable"),
    };
  } else if (runtime.connected === false || runtime.known === false) {
    status = {
      icon: "alertTriangle",
      tone: "warn",
      label: t(
        runtime.connected === false
          ? "sessionProgressCard.runtime.offline"
          : "sessionProgressCard.runtime.unknown",
      ),
    };
  } else if (runtime.children?.failed) {
    status = {
      icon: "x",
      tone: "danger",
      label: t("sessionProgressCard.runtime.failed", {
        count: String(runtime.children.failed),
      }),
    };
  } else if (!view.counts) {
    return { label: t("sessionProgressCard.composerTitle"), icon: "listChecks" };
  } else if (view.hasCurrentRunActivity) {
    status = { icon: "spinner", tone: "normal", label: t("common.running") };
  } else if (view.complete) {
    status = { icon: "check", tone: "ok", label: t("common.completed") };
  } else if (view.effectiveSessionStatus === "timeout") {
    status = {
      icon: "alertTriangle",
      tone: "warn",
      label: t("chat.activityPills.progress.timedOut"),
    };
  } else if (view.terminalOutcome === "failed") {
    status = { icon: "x", tone: "danger", label: t("chat.activityPills.progress.failed") };
  } else if (view.terminalOutcome === "stopped") {
    status = {
      icon: "filledStop",
      tone: "danger",
      label: t("chat.activityPills.progress.stopped"),
    };
  } else if (view.presentedCurrentStatus === "paused") {
    status = { icon: "pause", tone: "warn", label: t("chat.activityPills.paused") };
  } else {
    status = { icon: "clock", tone: "warn", label: t("chat.activityPills.pending") };
  }
  if (!view.counts) {
    return {
      label: t("sessionProgressCard.composerTitle"),
      icon: status.icon,
      tone: status.tone,
      description: t("chat.activityPills.withBadge", {
        label: t("sessionProgressCard.composerTitle"),
        badge: status.label,
      }),
      attention: input.refresh === "failed" || input.refresh === "timeout",
    };
  }
  return {
    label: view.stepLabel,
    icon: status.icon,
    tone: status.tone,
    count: t("chat.activityPills.progress.count", {
      completed: String(view.counts.completed),
      total: String(view.counts.total),
    }),
    description: t("chat.activityPills.progress.description", {
      step: view.stepLabel,
      completed: String(view.counts.completed),
      total: String(view.counts.total),
      status: status.label,
    }),
    attention:
      input.refresh === "failed" ||
      input.refresh === "timeout" ||
      (!view.complete && view.terminalOutcome === "failed"),
  };
}

const prIcons = {
  open: "gitPullRequest",
  draft: "gitPullRequestDraft",
  merged: "gitMerge",
  closed: "gitPullRequestClosed",
} as const;
const prTones = { open: "ok", draft: "muted", merged: "purple", closed: "danger" } as const;

export function pullRequestPill(
  pr: ControlUiSessionPullRequest,
  status: ControlUiSessionPullRequestSnapshot["status"],
): PillView {
  const checks =
    (pr.state === "open" || pr.state === "draft") && status === "ready" ? pr.checks : undefined;
  const badge: Badge | undefined = checks
    ? {
        icon: checks.state === "pending" ? "spinner" : checks.state === "passing" ? "check" : "x",
        tone: checks.state === "passing" ? "ok" : checks.state === "failing" ? "danger" : "normal",
        label:
          checks.state === "passing"
            ? t("chat.activityPills.pullRequest.checksPassed")
            : checks.state === "failing"
              ? t("chat.activityPills.pullRequest.checksFailed")
              : t("chat.activityPills.pullRequest.checksRunning"),
      }
    : undefined;
  const query =
    status === "ready"
      ? ""
      : status === "rate-limited"
        ? t("chat.activityPills.pullRequest.rateLimitedSuffix")
        : t("chat.activityPills.pullRequest.unavailableSuffix");
  return {
    label: t("chat.activityPills.pullRequest.number", { number: String(pr.number) }),
    icon: prIcons[pr.state],
    tone: prTones[pr.state],
    badge,
    attention: status === "unavailable",
    description: t("chat.activityPills.pullRequest.description", {
      owner: pr.owner,
      repo: pr.repo,
      number: String(pr.number),
      title: pr.title,
      state: t(`chat.activityPills.pullRequest.states.${pr.state}`),
      checks: badge
        ? t("chat.activityPills.pullRequest.checksSuffix", { checks: badge.label })
        : "",
      query,
    }),
  };
}

export function publicationPill(view: GitHubPublicationView): PillView {
  if (view.activity !== null) {
    return {
      label:
        view.activity === "read"
          ? view.result || view.locked
            ? t("chat.activityPills.publication.verifying")
            : t("chat.activityPills.publication.checkingOptions")
          : t("chat.activityPills.publication.publishing"),
      icon: "gitPullRequest",
      badge: { icon: "spinner", tone: "normal", label: t("chat.activityPills.pending") },
    };
  }
  if (view.optionsUnavailable) {
    return {
      label: t("chat.activityPills.publication.unavailable"),
      icon: "gitPullRequest",
      badge: {
        icon: "alertTriangle",
        tone: "warn",
        label: t("chat.activityPills.publication.discoveryUnavailable"),
      },
      attention: true,
    };
  }
  if (view.error || (view.locked && !view.result)) {
    return {
      label: t("chat.activityPills.publication.unconfirmed"),
      icon: "gitPullRequest",
      badge: {
        icon: "alertTriangle",
        tone: "warn",
        label: t("chat.activityPills.publication.verifyBeforeRetry"),
      },
      attention: true,
    };
  }
  if (view.result?.status === "published") {
    const target = publicationPullRequestTarget(view);
    return {
      label: target
        ? t("chat.activityPills.pullRequest.number", { number: String(target.number) })
        : t("chat.activityPills.publication.published"),
      icon: "gitPullRequest",
      badge: {
        icon: "check",
        tone: "ok",
        label: t("chat.activityPills.publication.publishedBadge"),
      },
    };
  }
  if (view.result?.status === "failed") {
    return {
      label: t("chat.activityPills.publication.failed"),
      icon: "gitPullRequest",
      tone: "danger",
      badge: { icon: "x", tone: "danger", label: t("githubPublication.statusFailed") },
      attention: true,
    };
  }
  if (view.result?.status === "needs_confirmation") {
    return {
      label: t("chat.activityPills.publication.confirm"),
      icon: "gitPullRequest",
      badge: { icon: "clock", tone: "warn", label: t("githubPublication.statusConfirm") },
    };
  }
  if (view.result?.status === "requested" || view.result?.status === "publishing") {
    return {
      label:
        view.result.status === "requested"
          ? t("githubPublication.statusRequested")
          : t("chat.activityPills.publication.publishing"),
      icon: "gitPullRequest",
      badge: {
        icon: view.result.status === "requested" ? "clock" : "spinner",
        tone: "warn",
        label: t(
          view.result.status === "requested"
            ? "chat.activityPills.publication.requestedBadge"
            : "chat.activityPills.publication.publishingBadge",
        ),
      },
    };
  }
  return {
    label: t("chat.pullRequests.publishPr"),
    icon: "github",
    description: t("chat.activityPills.publication.review"),
  };
}

const avatarPalette = [
  ["#34383b", "#bdc3c7"],
  ["#34414b", "#afc4d4"],
  ["#38353e", "#beb6ca"],
  ["#30383c", "#acbec5"],
  ["#3c363a", "#c6b9c1"],
  ["#3a3832", "#c3beae"],
] as const;
export function avatarColors(key: string) {
  let hash = 0;
  for (const character of key) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return avatarPalette[hash % avatarPalette.length]!;
}
