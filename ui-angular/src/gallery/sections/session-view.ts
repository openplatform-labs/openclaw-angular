import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from "@angular/core";
import {
  type BackgroundPreference,
  selectBackgroundSource,
} from "@openclaw/gateway-protocol/schema/background-preferences";
import type { ProgressCard } from "@openclaw/gateway-protocol";
import {
  type ControlUiSessionPullRequest,
  SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD,
} from "@openclaw-src/gateway/control-ui-contract.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { seedProfileAppearancePrefs } from "@ui/app/server-prefs-profile.ts";
import type {
  SidebarRecentSession,
  SidebarSessionAttention,
} from "@ui/components/app-sidebar-session-types.ts";
import type { SessionProgressCardRefreshAction } from "@ui/components/session-progress-card.ts";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { ToastHost } from "../../app/shared/dialogs/toast-host";
import { SessionLinkTitles } from "../../app/shared/session-actions/links/session-link-titles";
import {
  SessionAttentionIcon,
  SessionColorDot,
  SessionGitDiff,
  SessionGlyph,
  SessionIcon,
  SessionLeadingIndicator,
  SessionLink,
  SessionMessageWaitIcon,
  SessionRowBadges,
  SessionRunSpinner,
  SessionTitlePlaceholder,
  SessionUnreadDot,
  SidebarSessionSubtitle,
  TeamSessionSlots,
} from "../../app/shared/session-view";
import {
  SessionBackground,
  SessionBackgroundLayoutScope,
  SessionBackgroundTarget,
} from "../../app/shared/session-view/background";
import { SessionProgressHovercardProvider } from "../../app/shared/session-view/hovercard";
import {
  SessionHovercard,
  type SessionHovercardInput,
} from "../../app/shared/session-view/hovercard/session-hovercard";
import { SessionProgressCard } from "../../app/shared/session-view/progress";
import { sidebarSession } from "../../app/shared/session-view/testing/sidebar-session";
import { GalleryState } from "../gallery-state";

const NOW = Date.now();
const MINUTE = 60_000;
const PROFILE = "profile-ada";

const human = (name: string) => {
  const id = `profile-${name.toLowerCase().split(" ")[0]}`;
  return { type: "human", id, identity: { type: "profile", id }, label: name } as const;
};
const participant = (name: string) => {
  const { identity, label } = human(name);
  return { identity, label };
};
const ask = (kind: "question" | "approval", preview: string): SidebarSessionAttention => ({
  kind,
  requests: [{ kind, id: preview, preview, createdAtMs: NOW, count: 1 }],
});

const attentions: { label: string; attention: SidebarSessionAttention }[] = [
  { label: "question", attention: ask("question", "Which region?") },
  { label: "approval", attention: ask("approval", "Run the migration?") },
  {
    label: "error",
    attention: { kind: "error", reason: "The model did not answer", sourceSessionKey: "a" },
  },
];

const rows: SidebarRecentSession[] = [
  sidebarSession({ label: "Quiet session" }),
  sidebarSession({
    label: "Running, with what the agent says",
    hasActiveRun: true,
    icon: "braces",
    color: "blue",
    subtitle: "Reading the release notes and comparing them with the changes of the last week",
  }),
  sidebarSession({
    label: "Queued",
    hasActiveRun: true,
    status: "queued",
    createdActor: human("Ada Lovelace"),
  }),
  sidebarSession({
    label: "Unread, by Grace, with everything that a row can say about a session",
    unread: true,
    color: "green",
    createdActor: human("Grace Hopper"),
    hasAutomation: true,
    workSession: true,
    workspaceKind: "worktree",
    backgroundProcessCount: 2,
    workspaceConflictCount: 3,
    hasComposerDraft: true,
    pullRequest: { numbers: [128], state: "open" },
    subtitle: "openclaw · feature/session-hovercard",
  }),
  sidebarSession({ label: "Waits for a message", yieldWaitReasons: ["message"] }),
  sidebarSession({ label: "Asks something", attention: attentions[0]!.attention }),
  sidebarSession({ label: "Failed", status: "failed", attention: attentions[2]!.attention }),
];

const steps: NonNullable<ProgressCard["steps"]> = [
  { step: "Inspect the route", status: "completed" },
  { step: "Wire the checklist to the composer", status: "in_progress" },
  { step: "Run the focused tests", status: "pending" },
];
const progress = (fields: Partial<ProgressCard> = {}): ProgressCard => ({
  sessionKey: "agent:main:thread",
  revision: 2,
  updatedAt: NOW - 2 * MINUTE,
  markdown:
    'The **checklist** follows the run now.\n\n<progress value="1" max="3"></progress>\n\nNext come the [focused tests](https://example.com).',
  steps,
  ...fields,
});

const pullRequest = (
  number: number,
  title: string,
  state: ControlUiSessionPullRequest["state"],
  checks?: "failing" | "pending" | "passing",
): ControlUiSessionPullRequest => ({
  owner: "example",
  repo: "project",
  branch: "feature",
  number,
  title,
  url: `https://github.com/example/project/pull/${number}`,
  state,
  additions: 1284,
  deletions: 96,
  ...(checks && {
    checks: {
      state: checks,
      passed: 12,
      failed: checks === "failing" ? 3 : 0,
      skipped: 0,
      running: 1,
    },
  }),
});
const pullRequests = [
  pullRequest(128, "Show a session at a glance beside its row in the sidebar", "open", "failing"),
  pullRequest(129, "Keep the focus in the card", "open", "pending"),
  pullRequest(131, "Follow the cursor", "draft"),
  pullRequest(117, "Read titles once", "merged", "passing"),
  pullRequest(98, "An older attempt", "closed"),
];

const work = sidebarSession({
  label: "Session hovercard for the sidebar and for links in the chat",
  hasActiveRun: true,
  createdAt: NOW - 3 * 60 * MINUTE,
  startedAt: NOW - 10 * MINUTE,
  createdActor: human("Ada Lovelace"),
  participants: ["Grace Hopper", "Linus", "Margaret Hamilton"].map(participant),
  participantCount: 5,
  workContext: {
    kind: "project",
    name: "openclaw",
    path: "/repo/openclaw",
    cwd: "/work/openclaw",
    branch: "feature/session-hovercard",
  },
  placementProviderId: "cloud-a",
  placementProfileId: "large",
});
const branch = { owner: "example", repo: "project", branch: "feature/session-hovercard" };
const cards: (SessionHovercardInput & { name: string })[] = [
  {
    name: "Everything",
    row: work,
    connected: true,
    progressCard: progress(),
    pullRequests: { status: "ready", rateLimited: false, branch, pullRequests },
  },
  {
    name: "A branch without a pull request; paused",
    row: { ...work, participants: [], participantCount: 0, hasActiveRun: false, status: "done" },
    connected: true,
    progressCard: progress({ markdown: undefined }),
    pullRequests: {
      status: "rate-limited",
      rateLimited: true,
      branch: { ...branch, changedFiles: 4, additions: 1284, deletions: 96 },
      pullRequests: [],
    },
  },
  {
    name: "A channel",
    row: sidebarSession({
      label: "#release",
      createdAt: NOW - 26 * 60 * MINUTE,
      createdActor: human("Grace Hopper"),
      participants: ["Ada Lovelace"].map(participant),
      participantCount: 1,
      channelPresentation: {
        channel: "slack",
        channelLabel: "Slack",
        kind: "channel",
        conversation: "Release planning",
        address: "C0123456",
        account: "workspace-a",
      },
    }),
  },
  { name: "Only a title", title: "A session that the sidebar does not list" },
];

/** A picture that the user uploaded. */
async function photo(): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 400;
  const context = canvas.getContext("2d")!;
  const sky = context.createLinearGradient(0, 0, 0, 400);
  sky.addColorStop(0, "hsl(210 80% 60%)");
  sky.addColorStop(1, "hsl(30 90% 70%)");
  context.fillStyle = sky;
  context.fillRect(0, 0, 640, 400);
  context.fillStyle = "hsl(260 40% 30%)";
  context.beginPath();
  context.arc(320, 420, 180, 0, 7);
  context.arc(120, 440, 140, 0, 7);
  context.fill();
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg"));
}

function servePhoto(): () => void {
  const { fetch } = globalThis;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    return url.pathname.includes("/users/background/")
      ? new Response(await photo(), { headers: { "content-type": "image/jpeg" } })
      : fetch(input, init);
  };
  return () => (globalThis.fetch = fetch);
}

const gatewayUrl = location.origin.replace(/^http/u, "ws");
const silent = () => () => undefined;

/** The members of the application that the hover card and the backgrounds read. */
function createContext(background: BackgroundPreference): ApplicationContext {
  const request = async (method: string, { sessionKey }: { sessionKey?: string }) =>
    method === "progressCard.get"
      ? { card: sessionKey?.endsWith("empty") ? null : progress({ sessionKey }) }
      : { sessions: {} };
  const snapshot = {
    phase: "connected",
    client: { request },
    selfUser: { id: PROFILE },
    hello: {
      auth: { role: "operator", scopes: ["operator.read"] },
      features: { methods: ["progressCard.get", SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD] },
    },
  };
  const agentsList = { agents: [{ id: "main" }], defaultId: "main", mainKey: "main" };
  return {
    basePath: "",
    resourceBasePath: "",
    navigate: () => undefined,
    gateway: {
      connectionRevision: 0,
      connection: { gatewayUrl, token: "", password: "" },
      snapshot,
      subscribe: silent,
      subscribeEvents: silent,
    },
    theme: {
      settings: { background },
      resolvedMode: document.documentElement.dataset["themeMode"] ?? "dark",
      subscribe: silent,
    },
    agents: { state: { agentsList }, subscribe: silent },
    sessions: { state: { result: { sessions: [] } }, subscribe: silent },
    agentSelection: { state: { selectedId: "main", scopeId: "main" }, subscribe: silent },
  } as unknown as ApplicationContext;
}
const app = createContext(selectBackgroundSource({ kind: "none" }));
const custom = selectBackgroundSource({ kind: "custom", assetId: "asset-a" });

@Component({
  selector: "gallery-session-view",
  imports: [
    GalleryState,
    SessionAttentionIcon,
    SessionBackground,
    SessionBackgroundLayoutScope,
    SessionBackgroundTarget,
    SessionColorDot,
    SessionGitDiff,
    SessionGlyph,
    SessionHovercard,
    SessionIcon,
    SessionLeadingIndicator,
    SessionLink,
    SessionMessageWaitIcon,
    SessionProgressCard,
    SessionProgressHovercardProvider,
    SessionRowBadges,
    SessionRunSpinner,
    SessionTitlePlaceholder,
    SessionUnreadDot,
    SidebarSessionSubtitle,
    TeamSessionSlots,
    ToastHost,
  ],
  templateUrl: "./session-view.html",
  styles: `
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 16px;
      margin: 0 0 12px;
    }

    .rows {
      width: min(100%, 320px);
    }

    .row {
      display: grid;
      grid-template-columns: 20px minmax(0, 1fr) auto;
      gap: 0 8px;
      align-items: center;
      min-height: 32px;
      padding: 4px 8px;
      border-radius: var(--radius-sm);
      color: var(--text);
      font-size: var(--control-ui-text-sm);
      text-decoration: none;
    }

    .row:is(:hover, :focus-visible) {
      background: var(--bg-hover);
    }

    .row > .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .start {
      display: grid;
      place-items: center;
    }

    .row > .below {
      display: flex;
      gap: 4px;
      grid-column: 2 / -1;
      min-width: 0;
    }

    .columns {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
      gap: 24px;
      align-items: start;
    }

    h3 {
      margin: 0 0 8px;
      font-size: var(--control-ui-text-xs);
      font-weight: 400;
    }

    .card {
      width: min(320px, 100%);
      border: 1px solid var(--border);
      border-radius: var(--menu-radius);
      background: var(--popover);
      overflow: hidden;
    }

    .page {
      --content-inline-padding: 0px;

      display: flex;
      flex-direction: column;
      justify-content: space-between;
      height: 260px;
      padding: 16px;
      border: 1px solid var(--border);
      overflow: hidden;
    }

    .page p {
      margin: 0;
      color: var(--text);
    }

    .page small {
      color: var(--muted);
    }

    .composer {
      height: 48px;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--panel-strong);
    }
  `,
  providers: [{ provide: APPLICATION_CONTEXT, useFactory: () => app }, SessionLinkTitles],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SessionViewSection {
  protected readonly attentions = attentions;
  protected readonly rows = rows;
  protected readonly owned = rows.map((row) => ({ row, owner: row.createdActor ?? null }));
  protected readonly icons = ["braces", "book", "🦞", "A"];
  protected readonly colors = ["red", "orange", "yellow", "green", "blue", "purple", "pink"];
  protected readonly teams = [
    { rows: rows.slice(0, 2), children: 2 },
    { rows: rows.slice(2, 4), children: 0 },
    { rows: [rows[3]!, rows[3]!, rows[5]!], children: 12 },
    { rows: [sidebarSession({ status: "failed" })], children: 1 },
  ];
  protected readonly diff = { additions: 1284, deletions: 96, changedFiles: 4 };
  protected readonly noop = () => undefined;

  protected readonly startedAt = NOW - 3 * MINUTE;
  protected readonly endedAt = NOW - MINUTE;
  protected readonly progress = progress();
  protected readonly plan = progress({ markdown: undefined });
  protected readonly note = progress({ steps: [] });
  protected readonly done = progress({
    updatedAt: NOW - MINUTE,
    steps: steps.map((step) => ({ ...step, status: "completed" })),
  });
  protected readonly long = progress({
    steps: Array.from({ length: 14 }, (_, index) => ({
      step: `Step ${index + 1} of a plan that has a longer description than one line can hold`,
      status: index < 5 ? "completed" : index === 5 ? "in_progress" : "pending",
    })),
  });
  protected readonly runtime = {
    known: true,
    connected: true,
    children: { running: 2, queued: 1, waiting: 0, failed: 1 },
  };
  protected readonly refresh = signal<SessionProgressCardRefreshAction>({
    onRefresh: () => {
      this.refresh.update((action) => ({ ...action, state: "pending" }));
      setTimeout(() => this.refresh.update((action) => ({ ...action, state: undefined })), 1_500);
    },
  });
  protected readonly dismissed = signal(false);
  protected readonly dismiss = () => this.dismissed.set(true);

  protected readonly cards = cards;
  protected readonly sidebar = {
    expandedAgentId: () => "main",
    findSidebarHovercardRowByKey: (key: string) =>
      key.endsWith(":work") ? work : key.endsWith(":listed") ? rows[3] : undefined,
  };

  protected readonly themed = createContext(selectBackgroundSource({ kind: "theme" }));
  protected readonly pictured = createContext({ ...custom, showInSessions: true });
  protected readonly bleeding = createContext({
    ...custom,
    presentation: "full-bleed",
    visibility: 1,
  });

  constructor() {
    seedProfileAppearancePrefs(gatewayUrl, PROFILE, {});
    inject(DestroyRef).onDestroy(servePhoto());
  }
}
