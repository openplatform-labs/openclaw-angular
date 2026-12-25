import { Injector } from "@angular/core";
import type { GatewaySessionRow, SessionGoal } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createSessionCapability } from "@ui/lib/sessions/index.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { compactCronJobFixture, createCronJob } from "@ui/test-helpers/cron.ts";
import {
  sessionBranch,
  pullRequest,
} from "../../app/chat/questions-approvals/delivery/testing/pull-requests";
import { APPLICATION_GATEWAY, GatewayService } from "../../app/core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";

export const nothing = () => undefined;
export const KEY = "agent:main:release";
const MINUTE = 60_000;
export const STARTED = Date.now() - 42 * MINUTE;
export const LONG =
  "Compare the release notes with what the build machines have reported since Monday";
export const REASON = "Your role may only read sessions.";
const SCOPE = {};

type Answer = (params: Readonly<Record<string, unknown>>) => unknown;
export type Answers = Readonly<Record<string, Answer>>;

const METHODS = [
  "chat.history",
  "cron.list",
  "cron.listSuspended",
  "cron.update",
  "sessions.abort",
  "sessions.goal.clear",
  "sessions.goal.update",
  "sessions.list",
  "sessions.processes.list",
  "sessions.processes.stop",
];
const forever = () => new Promise<never>(nothing);
const fail = (message: string) => () => Promise.reject(new Error(message));

/** An application whose gateway gives these answers. Other requests never end. */
export function detailsApp(
  parent: Injector,
  answers: Answers,
  methods: readonly string[] = METHODS,
) {
  const cards = createCardsContext({
    methods,
    request: (method, params) =>
      (answers[method] ?? forever)(
        params !== null && typeof params === "object" ? { ...params } : {},
      ),
  });
  const agentSelection = { state: { selectedId: "main" }, subscribe: () => nothing };
  const context: ApplicationContext = Object.assign(cards.context, {
    agents: { state: { agentsList: null }, subscribe: () => nothing },
    agentSelection,
    navigate: nothing,
    sessions: createSessionCapability(cards.gateway, agentSelection),
  });
  return Injector.create({
    parent,
    providers: [
      GatewayService,
      { provide: APPLICATION_GATEWAY, useValue: cards.gateway },
      { provide: APPLICATION_CONTEXT, useValue: context },
    ],
  });
}

/** The details read the automations through the gateway that they are given. */
export const withGateway = (details: ChatDetailsProps, app: Injector): ChatDetailsProps => ({
  ...details,
  pullRequestsGateway: app.get(APPLICATION_GATEWAY),
});

const person = (id: string, label: string) => ({
  type: "human" as const,
  id,
  label,
  identity: { type: "profile" as const, id },
});
export const ADA = person("ada", "Ada Lovelace");
export const PEOPLE = [
  person("grace", "Grace Hopper"),
  person("katherine", "Katherine Johnson, who has a very long name for such a narrow panel"),
  person("mary", "Mary Jackson"),
];

export const child = (id: string, patch: Partial<GatewaySessionRow> = {}): GatewaySessionRow => ({
  key: `agent:worker:subagent:${id}`,
  agentId: "worker",
  sessionId: `session-${id}`,
  spawnedBy: KEY,
  kind: "direct",
  classification: "subagent",
  status: "running",
  hasActiveRun: true,
  activeRunIds: [`run-${id}`],
  sharingRole: "owner",
  startedAt: STARTED,
  updatedAt: STARTED,
  ...patch,
});
const idle = { hasActiveRun: false, activeRunIds: [], endedAt: STARTED + 5 * MINUTE };
export const CHILDREN: readonly GatewaySessionRow[] = [
  child("notes", {
    label: "Draft the release notes",
    model: "claude-opus",
    modelProvider: "anthropic",
    modelDisplayName: "Claude Opus",
  }),
  child("compare", { label: LONG, model: "gpt", modelProvider: "openai" }),
  child("paused", {
    ...idle,
    label: "Watch the build",
    status: undefined,
    subagentRunState: "paused",
    backgroundProcessCount: 1,
  }),
];
export const FINISHED: readonly GatewaySessionRow[] = [
  child("lint", { ...idle, label: "Fix the lint errors", status: "done", runtimeMs: 96_000 }),
  child("search", { ...idle, label: "Look for old links", status: "done", runtimeMs: 5_000 }),
  child("deploy", { ...idle, label: "Try the deployment", status: "failed", runtimeMs: 700_000 }),
];

const process = (id: string, name: string, patch: Record<string, unknown> = {}) => ({
  processId: id,
  instanceId: `${id}-1`,
  name,
  status: "running",
  startedAt: STARTED,
  tail: "$ pnpm build\n> compiling 214 modules\n> watching for changes",
  truncated: false,
  canStop: true,
  ...patch,
});
export const PROCESSES = [
  process("build", "pnpm build --watch"),
  process("server", "node scripts/serve-the-documentation-with-a-rather-long-name.mjs --port 4173"),
  process("tests", "pnpm test", {
    status: "completed",
    endedAt: STARTED + 3 * MINUTE,
    exitCode: 0,
    canStop: false,
  }),
  process("deploy", "scripts/deploy.sh", {
    status: "failed",
    endedAt: STARTED + 4 * MINUTE,
    exitCode: 2,
    canStop: false,
    tail: "",
  }),
];

const JOBS = [
  createCronJob("digest", "Weekly digest"),
  createCronJob("links", LONG, { enabled: false }),
  createCronJob("backup", "Back up the workspace", {
    schedule: { kind: "every", everyMs: 6 * 60 * MINUTE },
  }),
].map((job) => compactCronJobFixture({ ...job, agentId: "main" }));

const sessionsPage = (rows: readonly GatewaySessionRow[]) => ({
  ts: 1,
  path: "(multiple)",
  count: rows.length,
  defaults: { modelProvider: null, model: null, contextTokens: null },
  sessions: rows,
  hasMore: false,
  nextOffset: null,
});
const cronPage = (jobs: typeof JOBS) => ({
  jobs,
  snapshotRevision: "gallery",
  total: jobs.length,
  offset: 0,
  limit: 50,
  hasMore: false,
  nextOffset: null,
});
const processPage = (processes: typeof PROCESSES) => ({
  sessionId: "session-1",
  truncated: false,
  processes,
});

export const FULL: Answers = {
  "sessions.processes.list": () => processPage(PROCESSES),
  "sessions.list": ({ spawnedBy, subagentView }) =>
    sessionsPage(
      spawnedBy === KEY
        ? subagentView === "working"
          ? CHILDREN
          : subagentView === "finished"
            ? FINISHED
            : [...CHILDREN, ...FINISHED]
        : [],
    ),
  "cron.list": () => cronPage(JOBS),
  "cron.listSuspended": () => cronPage([]),
};
export const EMPTY: Answers = {
  "sessions.processes.list": () => processPage([]),
  "sessions.list": () => sessionsPage([]),
  "cron.list": () => cronPage([]),
  "cron.listSuspended": () => cronPage([]),
};
export const BROKEN: Answers = {
  "sessions.processes.list": fail("The gateway did not answer."),
  "sessions.list": fail("The gateway did not answer."),
  "cron.list": fail("The gateway did not answer."),
  "cron.listSuspended": fail("The gateway did not answer."),
};

export const placement = (status?: "available" | "offline") => ({
  state: "active" as const,
  generation: 1,
  createdAtMs: STARTED,
  updatedAtMs: STARTED,
  stateChangedAtMs: STARTED,
  environmentId: "worker-4f2a91c7",
  activeOwnerEpoch: 1,
  workerBundleHash: "a",
  workspaceBaseManifestRef: "base",
  remoteWorkspaceDir: "/workspace",
  ...(status ? { runner: { kind: "device" as const, deviceId: "mini", status } } : {}),
});

export const goal = (patch: Partial<SessionGoal> = {}): SessionGoal => ({
  schemaVersion: 1,
  id: "goal",
  objective: "Publish the release notes for this week\nKeep the list of known problems",
  status: "active",
  createdAt: STARTED,
  updatedAt: STARTED,
  tokenStart: 0,
  tokensUsed: 48_200,
  continuationTurns: 3,
  ...patch,
});

export const session = (patch: Partial<GatewaySessionRow> = {}): GatewaySessionRow => ({
  key: KEY,
  sessionId: "session-1",
  kind: "direct",
  updatedAt: STARTED,
  visibility: "shared",
  sharingRole: "owner",
  ...patch,
});

const shared = session({
  owner: { actor: ADA },
  createdActor: ADA,
  participants: [ADA, ...PEOPLE].map(({ identity, label }) => ({ identity, label })),
  participantCount: 6,
  placement: placement(),
  goal: goal(),
});

const artifact = (id: string, name: string, type: string) => ({
  id,
  name,
  title: name,
  type,
  mimeType: type === "image" ? "image/png" : "text/markdown",
  sizeBytes: 18_300,
});

const props = (patch: Partial<ChatDetailsProps>): ChatDetailsProps =>
  // SAFETY: only members that .tsx files of ui/src declare are missing; there they are optional.
  ({
    sessionKey: KEY,
    currentAgentId: "main",
    messages: [],
    selectedSession: session(),
    sessionFactsReady: true,
    gatewayScope: SCOPE,
    desktopPresentation: {
      peopleLabel: "People",
      outputsLabel: "Outputs",
      subagentsWorkingLabel: "Working",
    },
    ...patch,
  }) as ChatDetailsProps;

const outputs = (patch: Record<string, unknown> = {}) =>
  ({
    artifacts: [
      artifact("notes", "release-notes.md", "file"),
      artifact("chart", "A chart of the build times with a long name.png", "image"),
    ],
    artifactsError: null,
    dashboard: null,
    dashboardError: null,
    onOpenArtifact: nothing,
    onViewAll: nothing,
    ...patch,
  }) as unknown as NonNullable<ChatDetailsProps["outputs"]>;

const progressCard = (completed: number) => ({
  sessionKey: KEY,
  revision: 1,
  updatedAt: STARTED,
  steps: ["Read the merged pull requests", "Write a first version", LONG, "Ask for a review"].map(
    (step, index) => ({
      step,
      status:
        index < completed
          ? ("completed" as const)
          : index === completed
            ? ("in_progress" as const)
            : ("pending" as const),
    }),
  ),
});

export const FULL_DETAILS = props({
  selectedSession: shared,
  detailsWorkspace: { root: "/workspace/openclaw", label: "openclaw", branch: "claude/notes" },
  environment: {
    uncommitted: {
      sessionKey: KEY,
      baseRef: "HEAD",
      branch: "claude/notes",
      files: [{ path: "notes.md", status: "modified", additions: 128, deletions: 9 }],
      additions: 128,
      deletions: 9,
    },
    onRequestUncommitted: nothing,
    onOpenUncommitted: nothing,
    placement: {
      machineName: "Build machine 7",
      session: shared,
      onPlacementMove: nothing,
      onPlacementReclaim: nothing,
    },
  },
  pullRequests: [
    pullRequest(),
    pullRequest({
      number: 103_470,
      title: LONG,
      checks: { state: "failing", passed: 3, failed: 2, skipped: 0, running: 1 },
    }),
  ],
  displayPullRequests: [
    pullRequest(),
    pullRequest({
      number: 103_470,
      title: LONG,
      checks: { state: "failing", passed: 3, failed: 2, skipped: 0, running: 1 },
    }),
  ],
  pullRequestsStatus: "ready",
  pullRequestsSessionId: "session-1",
  subagentSessions: [...CHILDREN, ...FINISHED],
  subagentParentKey: KEY,
  subagentSessionsHydrated: true,
  outputs: outputs({ dashboard: { title: "Dashboard", onOpen: nothing } }),
  progressCard: progressCard(2),
  showTaskProgress: true,
  onShowTaskProgressChange: nothing,
  onCollapseTaskProgressChange: nothing,
  onOpenTaskProgressSettings: nothing,
  onHideTaskProgress: nothing,
  onDismissPullRequest: nothing,
  onOpenProcesses: nothing,
  onOpenSubagent: nothing,
  onOpenSubagents: nothing,
  onOpenSessionDiff: nothing,
  onOpenWorkspace: nothing,
});

export const PLAIN_DETAILS = props({
  detailsWorkspace: { root: "/workspace/openclaw", label: "openclaw", branch: "main" },
  subagentSessions: [],
  subagentSessionsHydrated: true,
  outputs: outputs({ artifacts: [] }),
});

export const BRANCH_DETAILS = props({
  selectedSession: session({ placement: placement("offline") }),
  detailsWorkspace: { root: "/workspace/openclaw", label: "openclaw", branch: "claude/notes" },
  environment: {
    placement: {
      machineName: "Mac mini in the office on the second floor, beside the window",
      session: session({ placement: placement("offline") }),
      placementReclaimDisabledReason: "Reconnect the device to stop and sync its workspace.",
      onPlacementMove: nothing,
    },
  },
  pullRequestsBranch: sessionBranch(),
  onDismissPullRequestsBranch: nothing,
  progressCard: progressCard(0),
  progressCardError: "unavailable",
  showTaskProgress: true,
  outputs: outputs({ artifacts: null, artifactsError: "The files could not be read." }),
});

/** Nothing has arrived yet. */
export const PENDING_DETAILS = props({
  selectedSession: undefined,
  sessionFactsReady: false,
  progressCardInitialLoading: true,
});
