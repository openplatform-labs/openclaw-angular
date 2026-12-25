import {
  afterNextRender,
  computed,
  effect,
  inject,
  Injector,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { ControlUiSessionPullRequest } from "@openclaw-src/gateway/control-ui-contract.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { sessionPullRequestStateIcons } from "@ui/lib/session-pull-request-presentation.ts";
import { showToast } from "@ui/lib/toast.ts";
import type { IconName } from "../../../../shared/ui/icons";
import { keepVisited } from "../ci/checks-disclosure";
import { createPullRequestCopy } from "./pull-request-copy";
import {
  checkCountLabel,
  pullRequestStateLabel,
  resolveCheckCounts,
  resolveGitDiff,
  resolveStatusWarning,
  type CheckCount,
  type CheckCountState,
  type GitDiffView,
  type PullRequestsStatus,
} from "./pull-request-presentation";

const FACTS_LOCALE = "en-US";
const ROLLUP_STATES = { failing: "failed", pending: "running", passing: "passed" } as const;

export interface PullRequestMenuProps {
  readonly url: string;
  readonly pullRequest: ControlUiSessionPullRequest | undefined;
  /** `inspectable` of the row. */
  readonly inspectable: boolean;
  readonly status: PullRequestsStatus;
  readonly presented: boolean;
  readonly dismissed?: boolean;
  readonly dismissDisabled: boolean;
}

export type PullRequestMenuPage = "home" | "checks" | "monitoring";
export type PullRequestMenuItem = "back" | "checks" | "monitoring" | "copy" | "dismiss";

/** The most important result, for one line. A running check has a spinner for an icon. */
export interface CheckRollup {
  readonly state: CheckCountState;
  readonly label: string;
  readonly count: number;
}

export interface PullRequestMenuView {
  readonly page: PullRequestMenuPage;
  /** The link below the page with the checks, and the number beside Back. */
  readonly number: string | undefined;
  readonly backLabel: string;
  readonly facts:
    | {
        readonly repository: string;
        readonly number: string;
        readonly diff: { readonly label: string; readonly values: GitDiffView } | undefined;
        readonly state: { readonly label: string; readonly value: string; readonly icon: IconName };
        readonly warning: string | undefined;
      }
    | undefined;
  /** "page" opens the checks here, "link" opens GitHub, and "text" only tells the result. */
  readonly checks:
    | {
        readonly kind: "page" | "link" | "text";
        readonly heading: string;
        readonly text: string;
        /** The accessible name of the item. */
        readonly label: string;
        readonly rollup: CheckRollup | undefined;
        readonly href: string | undefined;
      }
    | undefined;
  readonly counts: readonly CheckCount[];
  readonly checksLink: { readonly label: string; readonly href: string } | undefined;
  readonly monitoringLabel: string | undefined;
  readonly github: { readonly label: string; readonly href: string };
  readonly copy: {
    readonly label: string;
    readonly disabled: boolean;
    /** For an alert below the item. */
    readonly error: string | undefined;
  };
  readonly dismiss: { readonly label: string; readonly disabled: boolean };
}

export interface PullRequestMenu {
  readonly open: Signal<boolean>;
  readonly view: Signal<PullRequestMenuView>;
  /** For `visible` of `createCiDetails` and `createCiAutomation`. */
  readonly checksShown: Signal<boolean>;
  readonly monitoringShown: Signal<boolean>;
  /** Make a page when it is opened first, and keep it. */
  readonly checksVisited: Signal<boolean>;
  readonly monitoringVisited: Signal<boolean>;
  openChanged(open: boolean): void;
  select(item: PullRequestMenuItem): void;
  /** False: Escape closes the menu. */
  escape(): boolean;
}

function checkRollup(checks: ControlUiSessionPullRequest["checks"]): CheckRollup | undefined {
  if (!checks) {
    return undefined;
  }
  const state = ROLLUP_STATES[checks.state];
  if (checks[state] > 0) {
    return { state, label: checkCountLabel(state), count: checks[state] };
  }
  return checks.skipped > 0
    ? { state: "skipped", label: checkCountLabel("skipped"), count: checks.skipped }
    : undefined;
}

function checksEntry(props: PullRequestMenuProps): PullRequestMenuView["checks"] {
  const { pullRequest } = props;
  const rollup = checkRollup(pullRequest?.checks);
  const heading = t("chat.pullRequests.checksTitle");
  const named = rollup && `${heading}: ${rollup.label} ${rollup.count}`;
  if (pullRequest && props.inspectable) {
    const none = t("chat.pullRequests.automationNoChecks");
    return {
      kind: "page",
      heading,
      text: rollup?.label ?? none,
      label: named ?? `${heading}: ${none}`,
      rollup,
      href: undefined,
    };
  }
  if (pullRequest?.checksUrl) {
    const text = t("chat.pullRequests.openChecks");
    return {
      kind: "link",
      heading,
      text: rollup?.label ?? text,
      label: named ?? text,
      rollup,
      href: pullRequest.checksUrl,
    };
  }
  return rollup && named
    ? { kind: "text", heading, text: rollup.label, label: named, rollup, href: undefined }
    : undefined;
}

function menuFacts(props: PullRequestMenuProps): PullRequestMenuView["facts"] {
  const { pullRequest, status } = props;
  if (!pullRequest) {
    return undefined;
  }
  const values = resolveGitDiff(pullRequest, FACTS_LOCALE);
  return {
    repository: `${pullRequest.owner}/${pullRequest.repo}`,
    number: `#${pullRequest.number}`,
    diff: values && { label: t("chat.pullRequests.codeChanges"), values },
    state: {
      label: t("chat.pullRequests.status"),
      value: pullRequestStateLabel(pullRequest.state),
      icon: sessionPullRequestStateIcons[pullRequest.state],
    },
    warning:
      pullRequest.state !== "merged" || status === "unavailable"
        ? resolveStatusWarning(status)?.short
        : undefined,
  };
}

/**
 * The menu of one pull request, with a page for its checks and one for its automations. Port of
 * ui/src/pages/chat/components/chat-pull-request-actions.tsx.
 */
export function createPullRequestMenu(options: {
  props: Signal<PullRequestMenuProps>;
  onDismiss: () => void;
  /** Moves the focus to an item after its page is drawn. */
  focusItem: (item: PullRequestMenuItem) => void;
}): PullRequestMenu {
  const { props } = options;
  const injector = inject(Injector);
  const wanted = signal(false);
  const chosenPage = signal<PullRequestMenuPage>("home");
  const presented = computed(() => props().presented && !props().dismissed);
  const open = computed(() => wanted() && presented());
  const inspectable = computed(() => Boolean(props().pullRequest) && props().inspectable);
  const page = computed(() => (inspectable() ? chosenPage() : "home"));
  const checksShown = computed(() => open() && page() === "checks");
  const monitoringShown = computed(() => open() && page() === "monitoring");
  const clipboard = createPullRequestCopy({
    url: () => props().url,
    presented: open,
    onCopied: () => {
      openChanged(false);
      showToast({ severity: "success", message: t("chat.pullRequests.linkCopied") });
    },
  });

  const openChanged = (value: boolean) => {
    if (value && !untracked(presented)) {
      return;
    }
    wanted.set(value);
    if (!value) {
      clipboard.retire();
      chosenPage.set("home");
    }
  };
  effect(() => {
    if (!presented()) {
      untracked(() => openChanged(false));
    }
  });
  const navigate = (next: PullRequestMenuPage, focus: PullRequestMenuItem) => {
    chosenPage.set(next);
    afterNextRender(() => options.focusItem(focus), { injector });
  };
  const back = () => navigate("home", untracked(page) === "checks" ? "checks" : "monitoring");

  return {
    open,
    view: computed((): PullRequestMenuView => {
      const current = props();
      const { pullRequest } = current;
      const checksUrl = pullRequest?.checksUrl;
      return {
        page: page(),
        number: pullRequest && `#${pullRequest.number}`,
        backLabel: t("common.back"),
        facts: menuFacts(current),
        checks: checksEntry(current),
        counts: resolveCheckCounts(pullRequest?.checks, true),
        checksLink: checksUrl
          ? { label: t("chat.pullRequests.openChecks"), href: checksUrl }
          : undefined,
        monitoringLabel: inspectable() ? t("chat.pullRequests.ciMonitoring") : undefined,
        github: { label: t("chat.pullRequests.openGitHub"), href: current.url },
        copy: {
          label: t("chat.pullRequests.copyLink"),
          disabled: clipboard.copying(),
          error: clipboard.failed() ? t("chat.pullRequests.copyFailed") : undefined,
        },
        dismiss: { label: t("chat.pullRequests.hide"), disabled: current.dismissDisabled },
      };
    }),
    checksShown,
    monitoringShown,
    checksVisited: keepVisited(checksShown),
    monitoringVisited: keepVisited(monitoringShown),
    openChanged,
    select(item) {
      switch (item) {
        case "back":
          back();
          break;
        case "checks":
        case "monitoring":
          if (untracked(inspectable)) {
            navigate(item, "back");
          }
          break;
        case "copy":
          void clipboard.copy();
          break;
        case "dismiss":
          if (!untracked(props).dismissDisabled) {
            openChanged(false);
            options.onDismiss();
          }
          break;
      }
    },
    escape() {
      if (untracked(page) === "home") {
        return false;
      }
      back();
      return true;
    },
  };
}
