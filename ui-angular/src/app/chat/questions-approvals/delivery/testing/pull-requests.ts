import type {
  ControlUiSessionBranch,
  ControlUiSessionPullRequest,
  ControlUiSessionPullRequestCheckDetails,
} from "@openclaw-src/gateway/control-ui-contract.js";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";

/** The fixtures of ui/src/pages/chat/components/chat-pull-requests.test-support.ts. */
export const pullRequest = (
  overrides: Partial<ControlUiSessionPullRequest> = {},
): ControlUiSessionPullRequest => ({
  number: 103469,
  owner: "openclaw",
  repo: "openclaw",
  branch: "claude/browser-tabs-tighter-header",
  title: "fix(macos): tighten the link-browser tab header",
  url: "https://github.com/openclaw/openclaw/pull/103469",
  state: "open",
  additions: 4,
  deletions: 3,
  checks: { state: "passing", passed: 5, failed: 0, skipped: 1, running: 0 },
  checksUrl: "https://github.com/openclaw/openclaw/pull/103469/checks",
  ...overrides,
});

export const publication = (
  overrides: Partial<GitHubPublicationView> = {},
): GitHubPublicationView => ({
  readiness: { read: null, retired: new Promise(() => {}) },
  activity: null,
  canPublishShared: true,
  canPublishPersonal: true,
  locked: false,
  options: null,
  selection: {
    source: "shared",
    expected: { source: "system-configured", accountId: 1, login: "system-bot" },
  },
  result: null,
  confirmation: null,
  error: null,
  optionsUnavailable: false,
  personalReady: true,
  onPublish: () => {},
  onRefresh: () => {},
  ...overrides,
});

export const sessionBranch = (
  overrides: Partial<ControlUiSessionBranch> = {},
): ControlUiSessionBranch => ({
  owner: "openclaw",
  repo: "openclaw",
  branch: "claude/cloud-workers-live-events",
  additions: 2819,
  deletions: 205,
  createUrl: "https://github.com/openclaw/openclaw/pull/new/claude/cloud-workers-live-events",
  ...overrides,
});

type Check = ControlUiSessionPullRequestCheckDetails["checks"][number];

export const check = (
  id: number,
  name: string,
  state: Check["state"],
  overrides: Partial<Check> = {},
): Check => ({
  id,
  name,
  state,
  status: state === "running" ? "in_progress" : "completed",
  source: "actions",
  ...overrides,
});

export const checkDetails = (
  overrides: Partial<ControlUiSessionPullRequestCheckDetails> = {},
): ControlUiSessionPullRequestCheckDetails => ({
  owner: "openclaw",
  repo: "openclaw",
  number: 103469,
  headSha: "a".repeat(40),
  status: "ready",
  rateLimited: false,
  checks: [
    check(1, "Build", "passed", { conclusion: "success" }),
    check(2, "Tests", "running"),
    check(3, "Lint", "failed", {
      conclusion: "failure",
      startedAt: "2026-09-14T00:00:00Z",
      completedAt: "2026-09-14T00:01:12Z",
      detailsUrl: "https://github.com/openclaw/openclaw/actions/runs/10/job/30",
      steps: [
        { number: 3, name: "Lint sources", status: "completed", conclusion: "failure" },
        { number: 1, name: "Set up job", status: "completed", conclusion: "success" },
        { number: 4, name: "Upload report", status: "completed", conclusion: "skipped" },
        { number: 2, name: "Install", status: "completed", conclusion: "success" },
      ],
    }),
    check(4, "Deploy", "skipped", { conclusion: "skipped" }),
  ],
  ...overrides,
});
