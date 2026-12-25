import { ChangeDetectionStrategy, Component } from "@angular/core";
import type { ControlUiSessionPullRequest } from "@openclaw-src/gateway/control-ui-contract.js";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import {
  ChatCiAutomation,
  ChatCiDetails,
  ChatPublicationConfirmations,
  ChatPullRequests,
  type PullRequestListProps,
} from "../../app/chat/questions-approvals/delivery";
import {
  confirmation,
  interrupted,
  options,
  requestId,
} from "../../app/chat/questions-approvals/delivery/testing/publication-state";
import {
  checkDetails,
  publication,
  pullRequest,
  sessionBranch,
} from "../../app/chat/questions-approvals/delivery/testing/pull-requests";
import { createApprovalContext } from "../../app/shell/approvals/testing/approval-fixture";
import { GalleryState } from "../gallery-state";

const SESSION = "agent:main:main";
const noop = () => undefined;
const never = () => new Promise<never>(noop);
const refuse = (message: string) => () => {
  throw new Error(message);
};

type Answer = () => unknown;
/** Answers for the jobs of the checks and for the scheduled jobs. */
function gateway(details: Answer = checkDetails, jobs?: Answer, scopes?: readonly string[]) {
  return createApprovalContext({
    scopes,
    request: (method) => {
      if (method === "controlUi.sessionPullRequests.checks") {
        return details();
      }
      if (method === "cron.status") {
        return { enabled: true, triggersEnabled: true, jobs: 0 };
      }
      return method === "cron.list"
        ? (jobs?.() ?? {
            jobs: [],
            total: 0,
            limit: 200,
            offset: 0,
            hasMore: false,
            nextOffset: null,
            snapshotRevision: "gallery",
          })
        : never();
    },
  }).context.gateway;
}
const GATEWAY = gateway();

const REQUEST = pullRequest({ headSha: "a".repeat(40) });
const checks = (state: "passing" | "failing" | "pending") => ({
  state,
  passed: 12,
  failed: state === "failing" ? 2 : 0,
  skipped: 1,
  running: state === "pending" ? 3 : 0,
});
const request = (number: number, extra: Partial<ControlUiSessionPullRequest>) =>
  pullRequest({
    number,
    url: `https://github.com/openclaw/openclaw/pull/${number}`,
    headSha: "a".repeat(40),
    ...extra,
  });
const REQUESTS = [
  REQUEST,
  request(103470, { checks: checks("failing"), additions: 12_840, deletions: 3_911 }),
  request(103471, {
    state: "draft",
    checks: checks("pending"),
    branch: "claude/a-branch-with-a-name-that-is-much-longer-than-the-row-above-the-composer",
    title: "feat(control-ui): keep the draft, the attachments and the queue after a restart",
  }),
  request(103472, { state: "merged" }),
  request(103473, { state: "closed", checks: undefined }),
];

const list = (label: string, props: Partial<PullRequestListProps>) => ({
  label,
  props: {
    pullRequests: [],
    status: "ready",
    gateway: GATEWAY,
    sessionKey: SESSION,
    sessionId: "session",
    onDismiss: noop,
    ...props,
  } satisfies PullRequestListProps,
});
const work = (label: string, view?: Partial<GitHubPublicationView>) =>
  list(label, {
    branch: sessionBranch(),
    onDismissBranch: noop,
    onOpenSessionDiff: noop,
    publication: view && publication({ onPublish: never, ...view }),
  });
const failed = {
  requestId,
  status: "failed" as const,
  code: "unavailable" as const,
  message: "GitHub publication failed.",
  nextAction: "Check repository read access before retrying publication.",
};
const published = {
  requestId,
  status: "published" as const,
  url: "https://github.com/team/demo/pull/7",
  repository: "team/demo",
  branch: "feature/one",
  headCommit: "a".repeat(40),
};

const LISTS = [
  list("Pull requests; the first menu opens with a click", { pullRequests: REQUESTS }),
  list("The facts can be out of date", {
    pullRequests: REQUESTS.slice(0, 1),
    status: "rate-limited",
  }),
  work("A branch without a pull request"),
  work("Publish as the shared account", {}),
  work("Publish as one of two accounts", { options, onSelect: noop }),
  work("Publishing", { activity: "publish" }),
  work("Confirm what was interrupted", { ...interrupted, onConfirm: never }),
  work("Published", { result: published, onNewAction: noop }),
  work("Failed", { result: failed, onNewAction: noop }),
  work("The accounts are unknown", { optionsUnavailable: true, error: "GitHub is not reachable." }),
  list("A pull request, and an earlier failure", {
    pullRequests: REQUESTS.slice(0, 1),
    publication: publication({ result: failed, onNewAction: noop }),
  }),
];
const COMPACT = [
  list("In the details of a session", { pullRequests: REQUESTS, compact: true }),
  list("In the details: a branch", {
    branch: sessionBranch(),
    onDismissBranch: noop,
    compact: true,
    publication: publication(),
  }),
];

/** Pull requests, their checks and automations, and publications. */
@Component({
  imports: [
    ChatCiAutomation,
    ChatCiDetails,
    ChatPublicationConfirmations,
    ChatPullRequests,
    GalleryState,
  ],
  templateUrl: "./questions-approvals-delivery.html",
  styles: `
    .stack {
      max-width: 800px;
    }

    .narrow {
      max-width: 340px;
      anchor-name: --chat-pr-details;
    }

    .columns {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
      gap: var(--space-4);
    }

    .surface {
      padding: var(--space-3);
      border: 1px solid var(--border);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class QuestionsApprovalsDeliverySection {
  protected readonly sessionKey = SESSION;
  protected readonly request = REQUEST;
  protected readonly lists = LISTS;
  protected readonly compact = COMPACT;
  protected readonly confirmations = {
    rows: [
      {
        key: "one",
        branch: confirmation.branch,
        publication: publication({ ...interrupted, onConfirm: never }),
      },
      { key: "two", branch: "feature/two", publication: publication({ result: published }) },
    ],
    toggle: { expanded: false, label: "Show 2 more publications", run: noop },
  };
  protected readonly gateways = [
    GATEWAY,
    gateway(never),
    gateway(refuse("The Gateway did not answer in time.")),
    gateway(() => checkDetails({ status: "unavailable", checks: [] })),
  ];
  protected readonly automations = [
    { gateway: GATEWAY, menu: false },
    { gateway: GATEWAY, menu: true },
    { gateway: gateway(checkDetails, undefined, ["operator.read"]), menu: false },
    { gateway: gateway(checkDetails, refuse("The jobs could not be read.")), menu: true },
  ];
}
