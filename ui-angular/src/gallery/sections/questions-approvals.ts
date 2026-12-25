import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, inject, Injector, signal } from "@angular/core";
import type { SessionMemberPermissionLevel } from "@openclaw/gateway-protocol";
import type { NodePermissionRequest } from "@openclaw/gateway-protocol/node-permissions";
import type { SessionGoal } from "@ui/api/types.ts";
import type { QuestionDraft, QuestionPrompt } from "@ui/app/question-prompt.ts";
import type { ChatQueueItem, HumanMention } from "@ui/lib/chat/chat-types.ts";
import { readAsyncQuestions } from "@ui/pages/chat/components/chat-async-question-content.ts";
import { createAsyncQuestionPresentation } from "@ui/pages/chat/components/chat-async-question.ts";
import type { AsyncQuestionDraft } from "@ui/pages/chat/components/chat-async-question.types.ts";
import type {
  QuestionPanelProps,
  QuestionPanelQuestion,
  QuestionPanelViewModel,
} from "@ui/pages/chat/components/chat-question-types.ts";
import { projectChatSessionToolGrants } from "@ui/pages/chat/components/chat-session-tool-grants-data.ts";
import { createNativeDeviceSettingsSnapshot } from "@ui/test-helpers/native-device-settings.ts";
import { ChatInlineApproval } from "../../app/chat/questions-approvals/approvals";
import {
  AsyncQuestionSummary,
  ChatBrowserSignIn,
  ChatInviteAccess,
  ChatPermissionCard,
  ChatQuestionSummary,
  ChatSessionToolGrants,
  ComposerGoal,
  ComposerProgressSlot,
  ComposerQuestionDock,
  ComposerTaskCardView,
  createComposerTaskSlot,
  createGoalCard,
  GoalComposerMode,
  type ComposerProgressCard,
  type ComposerTaskSlot,
  type GoalCardProps,
} from "../../app/chat/questions-approvals/questions";
import { APPLICATION_GATEWAY } from "../../app/core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { ComposerElement } from "../../app/pages/chat/composer-state";
import type { ExecApprovalCardProps } from "../../app/shell/approvals/exec-approval-card";
import {
  createApprovalContext,
  execApproval,
} from "../../app/shell/approvals/testing/approval-fixture";
import { GalleryState } from "../gallery-state";

const MINUTE = 60_000;
const NOW = Date.now();
const SESSION = "agent:main:main";
const noop = () => undefined;
const never = () => new Promise<never>(noop);

const { context } = createApprovalContext({
  methods: ["mcp.app.formResource"],
  request: (method) =>
    method === "mcp.app.formResource"
      ? { preview: { contents: [{ uri: "files://a", text: "Report of the third quarter\n…" }] } }
      : never(),
});

const PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><path fill="#6b8afd" d="M0 0h160v90H0z"/><circle cx="120" cy="28" r="14" fill="#fff"/><path fill="#1f3a93" d="m0 90 50-50 34 34 20-20 56 36z"/></svg>',
)}`;

const FORMAT: QuestionPanelQuestion = {
  questionId: "format",
  header: "Format",
  question: "Which format should the release notes have?",
  isOther: true,
  options: [
    { label: "Compact", description: "One line for each change, grouped by package" },
    { label: "Detailed", description: "With the reason for each change and how to migrate" },
    { label: "For customers" },
  ],
};
const AREAS: QuestionPanelQuestion = {
  questionId: "areas",
  header: "Areas",
  question: "Which parts should I look at first?",
  multiSelect: true,
  options: ["Gateway", "Control UI", "Plugins", "Documentation"].map((label) => ({ label })),
};
const free = (extra: Partial<QuestionPanelQuestion>): QuestionPanelQuestion => ({
  questionId: "value",
  header: "Value",
  question: "What should the pull request be called?",
  options: [],
  ...extra,
});

const draft = (selected: string[], freeText = ""): QuestionDraft => ({
  selected: new Set(selected),
  freeText,
});

function panel(
  label: string,
  questions: QuestionPanelQuestion[],
  model: Partial<QuestionPanelViewModel> = {},
  more: Partial<QuestionPanelProps> = {},
) {
  const props = signal<QuestionPanelProps | null>(null);
  const change = (patch: Partial<QuestionPanelViewModel> = {}) =>
    props.update((current) => current && { ...current, model: { ...current.model, ...patch } });
  props.set({
    model: {
      requestKey: label,
      title: "Question",
      questions,
      sessionKey: SESSION,
      collapsed: false,
      autoFocus: false,
      disabled: false,
      drafts: new Map(),
      ...model,
    },
    onChange: () => change(),
    onCollapsedChange: (collapsed) => change({ collapsed }),
    onSubmit: never,
    onSkip: noop,
    onDismissError: () => change({ error: null }),
    ...more,
  });
  return { label, props };
}

const PANELS = [
  panel("One choice, with an own answer", [FORMAT], {
    message:
      "The last release had **214 changes**. The notes go to the [changelog](https://example.com).",
    drafts: new Map([["format", draft(["Detailed"])]]),
  }),
  panel("Several choices, the first of three questions", [AREAS, FORMAT, free({})], {
    drafts: new Map([["areas", draft(["Gateway", "Plugins"])]]),
  }),
  panel(
    "Another session asks; one of two requests",
    [FORMAT],
    {
      requestedBySession:
        "Investigate why the nightly build of the documentation takes forty minutes",
      requestedBySessionHref: "/chat?session=agent%3Amain%3Aother",
      requestPosition: { current: 1, total: 2 },
    },
    { onOpenSession: noop, onPreviousRequest: noop, onNextRequest: noop },
  ),
  panel("Closed", [FORMAT], { collapsed: true }),
  panel("A text, the answer was refused", [free({})], {
    drafts: new Map([["value", draft([], "Keep the draft when the Gateway restarts")]]),
    error: "Couldn’t send the answer. The Gateway did not answer in time.",
  }),
  panel("A secret for the store", [
    {
      ...free({
        header: "API key",
        question: "Paste the key of the test account.",
        isSecret: true,
        secretStore: {
          name: "EXAMPLE_API_KEY",
          kind: "secret",
          allowedHosts: ["api.example.com"],
          reason: "The agent runs the integration tests with it.",
        },
      }),
      secretStoreExisting: { updatedAtMs: NOW - 26 * 60 * MINUTE, updatedBy: "Mia" },
    },
  ]),
  panel("With pictures", [
    {
      ...FORMAT,
      isOther: false,
      question: "Which cover do you like?",
      options: ["Morning", "Noon", "Evening"].map((label) => ({ label, thumbnail: PICTURE })),
    },
  ]),
  panel("A form with files and a page to open", [
    {
      ...free({
        question: "Which files belong to the report?",
        presentation: "form",
        url: "https://example.com/confirm",
        resource: {
          viewId: "form",
          selection: "implicit",
          userOptions: { kind: "file", accept: [".pdf"] },
        },
        multiSelect: true,
        allowEmpty: true,
        defaultAnswers: ["a"],
      }),
      options: [
        {
          label: "report-2026-q3.pdf",
          value: "a",
          preview: { type: "resource_link", name: "Report", uri: "files://a" },
        },
        { label: "appendix-with-a-name-that-is-much-longer-than-the-row.pdf", value: "b" },
      ],
    },
  ]),
  panel("With the desktop, being sent", [{ ...FORMAT, desktop: { source: { kind: "host" } } }], {
    submitting: true,
    drafts: new Map([["format", draft(["Compact"])]]),
  }),
  panel("Closed, it can wait", [FORMAT], {
    collapsed: true,
    nonBlocking: true,
    title: "Questions that can wait",
    collapsedLabel: "1 question",
  }),
  panel("Open, it can wait", [FORMAT], { nonBlocking: true }),
];

const prompt = (id: string, extra: Partial<QuestionPrompt>): QuestionPrompt => ({
  id,
  questions: [FORMAT],
  sessionKey: SESSION,
  createdAtMs: NOW - MINUTE,
  expiresAtMs: NOW + MINUTE,
  status: "answered",
  answeredElsewhere: false,
  localResolutionConfirmed: true,
  locallyExpired: false,
  submitting: false,
  error: null,
  drafts: new Map(),
  revision: 1,
  ...extra,
});
const SETTLED = [
  prompt("given", {
    questions: [FORMAT, AREAS],
    answers: { answers: { format: ["Detailed"], areas: ["Gateway", "Plugins"] } },
  }),
  prompt("skipped", { status: "cancelled" }),
  prompt("expired", { status: "expired" }),
  prompt("elsewhere", { answeredElsewhere: true }),
  prompt("secret", {
    questions: [free({ header: "API key", isSecret: true })],
    answers: { answers: { value: ["gallery"] } },
  }),
];

type OptionalState = {
  queue?: Partial<ChatQueueItem>;
  saved?: boolean;
  archived?: boolean;
};
const memory = () => ({
  asyncQuestionDrafts: new Map<string, AsyncQuestionDraft>(),
  asyncQuestionRevision: 0,
  transcriptRenderContext: { onAsyncQuestionSubmit: async () => true },
});
function optional({ queue, saved, archived }: OptionalState, state = memory()) {
  const answer = "> Which audience?\n\nEveryone";
  const message = {
    role: "assistant",
    runId: "run-1",
    content: "Which audience?",
    phase: "final_answer",
    openclawAsyncDelivery: {
      itemId: "audience",
      questions: [{ title: "Which audience?", options: ["Engineers", "Everyone"] }],
    },
  };
  const done = (runId: string) => ({
    role: "assistant",
    runId,
    phase: "final_answer",
    stopReason: "stop",
    content: "Done.",
    __openclaw: { id: `final-${runId}`, runTerminal: true },
  });
  const presentation = createAsyncQuestionPresentation(state, {
    sessionKey: SESSION,
    messages: [
      message,
      ...(saved ? [{ role: "user", content: answer, __openclaw: { id: "saved", seq: 2 } }] : []),
      ...(archived ? [done("run-1"), done("run-2")] : []),
    ],
    onAsyncQuestionSubmit: state.transcriptRenderContext.onAsyncQuestionSubmit,
    queue: queue
      ? [{ id: "row", asyncQuestionItemId: "audience", text: answer, createdAt: 1, ...queue }]
      : [],
    onQueueRetry: noop,
  });
  return { questions: readAsyncQuestions(message)!, presentation };
}
const OPTIONAL = [
  optional({}),
  optional({ queue: { sendState: "waiting-idle" } }),
  optional({ queue: { sendState: "failed", sendError: "The session is archived." } }),
  optional({ saved: true }),
  optional({ archived: true }),
];

const APPROVAL: ExecApprovalCardProps = {
  approval: execApproval({
    request: {
      command: "pnpm install --frozen-lockfile && pnpm test -- --reporter=dot",
      cwd: "/srv/app",
      host: "gateway",
      ask: "on-request",
      agentId: "main",
      sessionKey: SESSION,
      allowedDecisions: ["allow-once", "allow-always", "deny"],
    },
    expiresAtMs: NOW + 25 * MINUTE,
  }),
  busy: false,
  connected: true,
  canGrant: true,
  error: null,
  variant: "inline",
  onDecision: noop,
};

const PERMISSION: NodePermissionRequest = {
  nodeId: "node-mac",
  nodeName: "Example Mac",
  command: "screen.capture",
  capabilities: ["accessibility", "screenRecording"],
  state: "not-determined",
};
type Entries = ReturnType<typeof createNativeDeviceSettingsSnapshot>["permissions"]["entries"];
function nativeDevice(entries: Entries, resolvePermission: () => Promise<void> = never) {
  const snapshot = createNativeDeviceSettingsSnapshot();
  snapshot.device.nodeId = PERMISSION.nodeId;
  snapshot.permissions.entries = entries;
  return { snapshot, resolvePermission, subscribe: () => noop };
}
const NATIVE = [
  { label: "Permission of another device", native: undefined },
  {
    label: "Permission of this device; a click shows that it failed",
    native: nativeDevice(
      [
        { id: "accessibility", status: "notDetermined" },
        { id: "screenRecording", status: "notDetermined" },
      ],
      async () => {
        throw new Error("System Settings could not be opened.");
      },
    ),
  },
  {
    label: "Permission of this device: it is there",
    native: nativeDevice([
      { id: "accessibility", status: "granted" },
      { id: "screenRecording", status: "granted" },
    ]),
  },
];

const SIGN_INS = [
  { label: "Sign-in for the browser of an agent", form: { site: "example.com", canSubmit: true } },
  { label: "Sign-in that only the page can take", form: {} },
];
const signInGateway = (form: object) =>
  createApprovalContext({
    request: (method) =>
      method === "browser.request" ? { pendingLoginId: "pending", ...form } : never(),
  }).context.gateway;

const GRANTS =
  projectChatSessionToolGrants({
    sessionKey: SESSION,
    members: [],
    role: "owner",
    allowedVisibilities: [],
    identities: [{ type: "human", id: "owner", label: "Mia" }],
    toolGrants: ["write", "browser_navigate_to_a_page_with_a_long_name"]
      .map((tool) => ({
        identityId: "guest",
        tool,
        grantedBy: "owner",
        grantedAt: 1,
        actions: ["revoke", "makePermanent"] as const,
      }))
      .map((grant) => ({ ...grant, actions: [...grant.actions] })),
  }).get("guest") ?? [];

const GOAL: SessionGoal = {
  schemaVersion: 1,
  id: "goal",
  objective:
    "Move every page of the settings to the new navigation, keep the old links working, and show the result in the staging environment.",
  status: "active",
  createdAt: NOW - 90 * MINUTE,
  updatedAt: NOW - 12 * MINUTE,
  tokenStart: 0,
  tokensUsed: 128_400,
  tokenBudget: 400_000,
  continuationTurns: 3,
};
const GOALS: readonly { label: string; props: Partial<GoalCardProps>; open?: boolean }[] = [
  { label: "Goal", props: {} },
  { label: "Goal, open", props: {}, open: true },
  {
    label: "Goal that is blocked; Resume asks first",
    props: {
      goal: { ...GOAL, status: "blocked", lastStatusNote: "The staging environment is down." },
      resumeBusy: false,
    },
  },
  {
    label: "Goal that is paused, open",
    props: { goal: { ...GOAL, status: "paused", lastStatusNote: "Paused by Mia" } },
    open: true,
  },
  { label: "Goal that is being resumed", props: { resuming: true } },
  { label: "Goal that is complete", props: { goal: { ...GOAL, status: "complete" } } },
  { label: "Goal without the right to change it", props: { canAct: false } },
];
const GOAL_MODE = {
  label: "Set a goal",
  text: "Set a goal",
  cancelLabel: "Cancel goal",
  submitLabel: "Start",
  pending: false,
};

function taskSlot(prepare: (slot: ComposerTaskSlot) => void): ComposerTaskSlot {
  const textarea = document.createElement("textarea");
  textarea.value = "my draft";
  const draft = signal(textarea.value);
  textarea.addEventListener("input", () => draft.set(textarea.value));
  const element = new ComposerElement();
  element.attach(textarea);
  const slot = createComposerTaskSlot({
    composer: { draft, element },
    canCompose: signal(true),
    locked: signal(false),
    keyHints: signal(true),
    send: () => true,
    draftKey: signal("session"),
  });
  prepare(slot);
  return slot;
}
const start = (slot: ComposerTaskSlot, title: string) =>
  slot.tasks.start({ title, signal: new AbortController().signal, retry: noop });

/** Questions, approvals, goals and the other cards that ask the user for something. */
@Component({
  imports: [
    AsyncQuestionSummary,
    ChatInlineApproval,
    ChatInviteAccess,
    ChatQuestionSummary,
    ChatSessionToolGrants,
    ComposerGoal,
    ComposerProgressSlot,
    ComposerQuestionDock,
    ComposerTaskCardView,
    GalleryState,
    GoalComposerMode,
    NgComponentOutlet,
  ],
  templateUrl: "./questions-approvals.html",
  styles: `
    .stack {
      max-width: 800px;
    }

    .column {
      display: grid;
      gap: var(--space-3);
    }

    .narrow {
      max-width: 340px;
    }
  `,
  providers: [
    { provide: APPLICATION_CONTEXT, useValue: context },
    { provide: APPLICATION_GATEWAY, useValue: context.gateway },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class QuestionsApprovalsSection {
  private readonly injector = inject(Injector);

  protected readonly noop = noop;
  protected readonly panels = PANELS;
  protected readonly settled = SETTLED;
  protected readonly optional = signal(OPTIONAL);
  protected readonly approval = APPROVAL;
  protected readonly phoneApproval: ExecApprovalCardProps = {
    ...APPROVAL,
    presentation: "mobile",
  };

  protected readonly permissionCard = ChatPermissionCard;
  protected readonly permissions = NATIVE.map(({ label, native }) => ({
    label,
    inputs: { request: PERMISSION, onRetry: noop },
    injector: Injector.create({
      parent: this.injector,
      providers: [{ provide: APPLICATION_CONTEXT, useValue: { nativeDeviceSettings: native } }],
    }),
  }));
  protected readonly signInCard = ChatBrowserSignIn;
  protected readonly signInInputs = {
    sessionKey: SESSION,
    messages: [
      {
        role: "toolResult",
        toolCallId: "sign-in",
        toolName: "browser",
        content: "ok",
        details: { browserTab: { target: "host", profile: "managed", targetId: "tab-1" } },
      },
    ],
  };
  protected readonly signIns = SIGN_INS.map(({ label, form }) => ({
    label,
    injector: Injector.create({
      parent: this.injector,
      providers: [{ provide: APPLICATION_GATEWAY, useValue: signInGateway(form) }],
    }),
  }));

  protected readonly grants = GRANTS;
  protected readonly clearGrants = async () => true;
  protected readonly mentions = signal<readonly HumanMention[]>([
    { profileId: "noah", start: 0, end: 5, access: "read" },
    { profileId: "alexandra", start: 6, end: 39, access: "send" },
  ]);
  protected readonly inviteOptions = new Map<string, readonly SessionMemberPermissionLevel[]>([
    ["noah", ["read", "suggest", "send"]],
    ["alexandra", ["read", "suggest", "send"]],
  ]);

  constructor() {
    const state = memory();
    void optional({}, state)
      .presentation.dismiss("audience")
      .then(() => this.optional.update((items) => [...items, optional({}, state)]));
  }

  protected readonly goals = GOALS.map(({ label, props, open }) => {
    const card = createGoalCard(
      signal<GoalCardProps>({
        goal: GOAL,
        canAct: true,
        resumeBusy: true,
        onGoalAction: never,
        onGoalEdit: noop,
        ...props,
      }),
    );
    if (open) {
      card.toggle();
    }
    return { label, card };
  });
  protected readonly goalMode = GOAL_MODE;
  protected readonly goalModePending = { ...GOAL_MODE, pending: true };

  protected readonly tasks = [
    {
      label: "A plugin works on the draft",
      slot: taskSlot((slot) =>
        start(slot, "Researching the topic").update({
          summary: "Two of five sources",
          steps: [
            { label: "Search the documentation", state: "done" },
            { label: "Read the release notes of the last three versions", state: "running" },
          ],
        }),
      ),
    },
    {
      label: "It proposes a text",
      slot: taskSlot((slot) => {
        const text =
          "Please summarise the release notes of the last three versions, name the breaking changes first, and say who has to act.";
        void slot.tasks.offer(text, { title: "Clearer request" }, new AbortController().signal);
      }),
    },
    {
      label: "It failed",
      slot: taskSlot((slot) => start(slot, "Researching the topic").fail("No network connection.")),
    },
    {
      label: "The text was put in",
      slot: taskSlot((slot) => {
        void slot.tasks.offer("Text", { title: "Clearer request" }, new AbortController().signal);
        slot.accept();
      }),
    },
  ];

  protected readonly progress: ComposerProgressCard = {
    card: {
      sessionKey: SESSION,
      revision: 2,
      updatedAt: NOW - MINUTE,
      steps: [
        { step: "Read the documentation", status: "completed" },
        { step: "Write the summary", status: "in_progress" },
        { step: "Check the links", status: "pending" },
      ],
    },
    sessionStatus: "running",
    startedAt: NOW - 3 * MINUTE,
    endedAt: undefined,
    hasActiveRun: true,
    runtime: {
      known: true,
      connected: true,
      children: { running: 1, queued: 0, waiting: 0, failed: 0 },
    },
    startsCollapsed: false,
    refresh: { onRefresh: noop },
    onDismiss: noop,
    onClearSaved: undefined,
    disclosure: {
      gatewayScope: undefined,
      sessionIdentity: undefined,
      cardLifetime: undefined,
      readingHistory: undefined,
      getTranscriptElement: undefined,
      onManipulate: undefined,
    },
  };
}
