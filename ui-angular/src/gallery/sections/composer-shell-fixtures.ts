import type { GatewaySessionRow, SessionGoal } from "@ui/api/types.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import type { ChatComposerCapabilityMenuProps } from "@ui/pages/chat/composer-capability-types.ts";
import type { QuestionPanelProps } from "@ui/pages/chat/components/chat-question-types.ts";
import { createSessionsListResult } from "@ui/test-helpers/chat-model.ts";
import type { ChatComposerView, ComposerViewProps } from "../../app/chat/composer/shell";
import {
  createComposerFixture,
  queued,
  type ComposerFixtureOptions,
} from "../../app/chat/composer/shell/testing/composer-fixture";
import type { ModelControlsOptions } from "../../app/chat/model-controls";
import type { PermissionControl } from "../../app/pages/chat/session-features";
import { ChatPaneModelControl } from "../../app/pages/chat/session-features/substitutes/chat-pane-model-control";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";

const nothing = () => undefined;
const forever = () => new Promise<never>(nothing);
const MINUTE = 60_000;
const NOW = Date.now();
const SESSION = "agent:main:main";

export const app = createCardsContext({ request: forever });
Object.assign(app.context, {
  agentSelection: { state: { selectedId: "main" }, subscribe: () => nothing },
});

const sessions = createSessionsListResult({ model: "claude-opus", modelProvider: "anthropic" });
const session: GatewaySessionRow = {
  kind: "direct",
  updatedAt: NOW,
  ...sessions.sessions[0],
  key: SESSION,
  thinkingLevel: "high",
  thinkingLevels: [
    { id: "low", label: "Low" },
    { id: "high", label: "High" },
  ],
};
const modelOptions: ModelControlsOptions = {
  activeRunId: null,
  connected: true,
  gatewayAvailable: true,
  loading: false,
  modelSwitching: false,
  modelCatalogState: { hasSnapshot: true, status: "ready" },
  sending: false,
  stream: null,
  sessionKey: SESSION,
  modelCatalog: [
    { id: "claude-opus", name: "Claude Opus", provider: "anthropic", supportsFastMode: true },
    { id: "gpt", name: "GPT", provider: "openai" },
  ],
  selectedSession: session,
  thinkingSession: session,
  sessionsResult: sessions,
  onModelSelect: async () => true,
  onThinkingSelect: async () => true,
  onFastModeSelect: async () => true,
};
const composerControls = ChatPaneModelControl({ model: modelOptions });
const permissionPicker: PermissionControl = {
  mode: undefined,
  defaultMode: "guarded",
  label: "Guarded",
  canSelectFull: false,
  participant: false,
  disabled: false,
  disabledReason: undefined,
  pending: false,
  appliesNextTurn: false,
  select: async () => undefined,
};
const capabilityMenu: ChatComposerCapabilityMenuProps = {
  basePath: "",
  skills: [],
  skillsRead: null,
  mcpServers: [],
  mcpServersReadState: "ready",
  toolsEffectiveResult: null,
  toolsEffectiveLoading: false,
  toolsEffectiveError: false,
  toolAccessMutationBlockedReason: null,
  webSearchBaseEnabled: true,
  mutationBlockedReason: null,
  canAdmin: true,
  adminBlockedReason: null,
  onLoadSkills: nothing,
  onPatchToolOverrides: nothing,
  onNavigate: nothing,
};

const PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><path fill="#6b8afd" d="M0 0h160v90H0z"/><circle cx="120" cy="28" r="14" fill="#fff"/><path fill="#1f3a93" d="m0 90 50-50 34 34 20-20 56 36z"/></svg>',
)}`;
const FILES: ChatAttachment[] = [
  { id: "picture", mimeType: "image/svg+xml", fileName: "cover.svg", previewUrl: PICTURE },
  {
    id: "report",
    mimeType: "application/pdf",
    fileName: "report-of-the-third-quarter-with-a-long-name.pdf",
    sizeBytes: 482_000,
  },
];

export const GOAL: SessionGoal = {
  schemaVersion: 1,
  id: "goal",
  objective:
    "Move every page of the settings to the new navigation and keep the old links working.",
  status: "active",
  createdAt: NOW - 90 * MINUTE,
  updatedAt: NOW - 12 * MINUTE,
  tokenStart: 0,
  tokensUsed: 128_400,
  tokenBudget: 400_000,
  continuationTurns: 3,
};

const QUESTION: QuestionPanelProps = {
  model: {
    requestKey: "format",
    title: "Question",
    questions: [
      {
        questionId: "format",
        header: "Format",
        question: "Which format should the release notes have?",
        isOther: true,
        options: [
          { label: "Compact", description: "One line for each change" },
          { label: "Detailed", description: "With the reason for each change" },
        ],
      },
    ],
    sessionKey: SESSION,
    collapsed: false,
    autoFocus: false,
    disabled: false,
    drafts: new Map(),
  },
  onChange: nothing,
  onCollapsedChange: nothing,
  onSubmit: forever,
  onSkip: nothing,
  onDismissError: nothing,
};

export const LONG_REASON =
  "This session is on another computer that is not connected now. Start OpenClaw there, or move the session to this Gateway in its settings, and then send the message again.";

const running: Partial<ComposerViewProps> = {
  canAbort: true,
  onAbort: nothing,
  runActive: true,
  stream: "Working on it",
  sendShortcut: "enter",
};
const queueActions: Partial<ComposerViewProps> = {
  onQueueSteer: nothing,
  onQueueRetry: nothing,
  onQueueMove: nothing,
  onQueueResume: nothing,
  onQueueClear: nothing,
};
const edit = (editingId: string | null): ComposerViewProps["queuedEdit"] => ({
  editingId,
  onEdit: nothing,
  onEditSubmit: nothing,
  onEditChange: nothing,
  onCancel: nothing,
});
const DRAFT = "Write the release notes and send them to @Grace";

export interface ShellState {
  readonly label: string;
  readonly options?: ComposerFixtureOptions;
  readonly prepare?: (composer: ChatComposerView) => void;
}

export const STATES: readonly ShellState[] = [
  { label: "Empty" },
  {
    label: "With a draft that names somebody",
    options: { draft: DRAFT, mentions: [{ profileId: "grace", start: 41, end: 47 }] },
  },
  { label: "Running", options: { props: running } },
  {
    label: "Running, the text steers",
    options: { draft: "Also check the links", props: { ...running, followUpMode: "steer" } },
  },
  {
    label: "Running, the text waits; the first messages stopped",
    options: {
      draft: "And publish it",
      props: {
        ...running,
        ...queueActions,
        followUpMode: "followup",
        pausedQueueIds: new Set(["paused"]),
        queue: [
          queued("paused", { text: "Read the documentation first", sendState: "waiting-idle" }),
          queued("steer", {
            text: "Use the short form",
            queueMode: "steer",
            sendState: "waiting-idle",
            sender: { id: "profile-grace", name: "Grace Hopper" },
          }),
          queued("next", {
            text: "Compare the pictures, and say what changed between the two versions of the page",
            attachments: FILES,
            sendState: "waiting-idle",
          }),
          queued("last", { text: "Then clean up", sendState: "waiting-idle" }),
        ],
        queuedEdit: edit(null),
      },
    },
  },
  {
    label: "Messages that failed, wait for the connection and are edited",
    options: {
      props: {
        ...queueActions,
        connected: false,
        offline: true,
        queue: [
          queued("failed", {
            text: "/reset",
            localCommandName: "reset",
            sendState: "failed",
            sendError: "The command was rejected.",
          }),
          queued("offline", { text: "Try it again later", sendState: "waiting-reconnect" }),
          queued("edited", { text: "Summarise the report", sendState: "waiting-reconnect" }),
        ],
        queuedEdit: edit("edited"),
      },
    },
  },
  { label: "Sending", options: { draft: DRAFT, props: { sending: true } } },
  {
    label: "The text goes out as soon as the conversation is there",
    options: {
      draft: "Ship it",
      props: {
        canSend: false,
        canCompose: true,
        submitPending: true,
        submitDisabledReason: "Loading conversation…",
      },
    },
    prepare: ({ editor }) => editor.submit.submit("Ship it"),
  },
  { label: "Offline", options: { draft: DRAFT, props: { connected: false, offline: true } } },
  {
    label: "Nothing can be sent, with a way out",
    options: {
      props: {
        canSend: false,
        disabledReason: "No model is connected.",
        disabledReasonAction: { label: "Set up a model", href: "#", onNavigate: nothing },
      },
    },
  },
  {
    label: "A long reason that opens",
    options: {
      props: { canSend: false, disabledReason: LONG_REASON, disabledReasonExpandable: true },
    },
  },
  {
    label: "The workspace is prepared",
    options: {
      props: {
        canSend: false,
        disabledReason: "Preparing workspace…",
        disabledReasonTone: "info",
        disabledReasonBusy: true,
      },
    },
  },
  {
    label: "Reply with files; one is still read",
    options: {
      draft: "Is this the right one?",
      attachments: FILES,
      pendingReads: 1,
      reply: {
        messageId: "m",
        text: "Here are the two covers that you asked for. The second one has more contrast.",
        senderLabel: "Molty",
      },
    },
  },
  {
    label: "Goal, progress and a question",
    options: {
      question: QUESTION,
      props: {
        ...running,
        selectedSession: { ...session, goal: GOAL },
        progressCard: {
          sessionKey: SESSION,
          revision: 2,
          updatedAt: NOW - MINUTE,
          steps: [
            { step: "Read the documentation", status: "completed" },
            { step: "Write the summary", status: "in_progress" },
          ],
        },
      },
    },
  },
  {
    label: "Progress of the run",
    options: {
      props: {
        ...running,
        progressCard: {
          sessionKey: SESSION,
          revision: 2,
          updatedAt: NOW - MINUTE,
          steps: [
            { step: "Read the documentation", status: "completed" },
            { step: "Write the summary", status: "in_progress" },
            { step: "Check the links", status: "pending" },
          ],
        },
      },
    },
  },
  {
    label: "A goal is written",
    options: { draft: "Ship the release", goalMode: { action: "start" } },
  },
  {
    label: "Dictation",
    options: {
      draft: "Dear team,",
      dictation: { active: true, recordingAudio: true, transcript: "the release is ready" },
      props: { onToggleRealtimeTalk: nothing },
    },
  },
  {
    label: "Dictation failed",
    options: {
      draft: "Dear team,",
      dictation: { error: "The microphone is used by another application." },
      props: { onToggleRealtimeTalk: nothing },
    },
  },
  {
    label: "Dictation that was interrupted can be put back",
    options: {
      dictation: { recoveredInsertOffered: true, canInsertRecovered: true },
      props: { onToggleRealtimeTalk: nothing },
    },
  },
  { label: "Talk can start", options: { props: { onToggleRealtimeTalk: nothing } } },
  {
    label: "Talk connects",
    options: {
      props: {
        onToggleRealtimeTalk: nothing,
        realtimeTalkActive: true,
        realtimeTalkStatus: "connecting",
        realtimeTalkDetail: "Allow the microphone in the browser.",
      },
    },
  },
  {
    label: "Talk listens",
    options: {
      props: {
        onToggleRealtimeTalk: nothing,
        realtimeTalkActive: true,
        realtimeTalkStatus: "listening",
      },
    },
  },
  {
    label: "The model answers again after another one took over",
    options: {
      props: {
        fallbackStatus: {
          phase: "cleared",
          selected: "anthropic/claude-opus",
          active: "anthropic/claude-opus",
          previous: "openai/gpt",
          attempts: ["rate limit"],
          // It is shown for eight seconds.
          occurredAt: NOW + 10 * MINUTE,
        },
      },
    },
  },
  {
    label: "A local model goes on after Stop",
    options: {
      props: {
        runStatus: {
          phase: "interrupted",
          runId: "run",
          sessionKey: SESSION,
          occurredAt: NOW,
          localModelMayStillBeFinishing: true,
        },
      },
    },
  },
  {
    label: "Only suggestions, with guidance above",
    options: {
      draft: "Could we use the short form?",
      props: {
        suggestionComposer: true,
        disabledBanner: {
          kind: "above-composer",
          text: "The owner of this session decides which suggestions are sent.",
          tone: "neutral",
          icon: "eye",
        },
      },
    },
  },
  { label: "Incognito", options: { props: { incognito: true } } },
  {
    label: "Archived, while a run goes on",
    options: {
      props: {
        ...running,
        disabledBanner: {
          kind: "composer-replacement",
          title: "This session is archived.",
          text: "Unarchive it to continue the conversation.",
          tone: "neutral",
          icon: "archive",
          actionLabel: "Unarchive",
          actionStyle: "primary",
          onAction: nothing,
        },
      },
    },
  },
  {
    label: "Archived, being restored",
    options: {
      props: {
        disabledBanner: {
          kind: "composer-replacement",
          title: "This session is archived.",
          text: "Unarchive it to continue the conversation.",
          tone: "neutral",
          icon: "archive",
          actionLabel: "Unarchive",
          actionStyle: "primary",
          busy: true,
          busyLabel: "Restoring…",
          onAction: nothing,
        },
      },
    },
  },
  {
    label: "Subagent, one line",
    options: {
      props: {
        disabledBanner: {
          kind: "composer-replacement",
          presentation: "compact",
          text: "This subagent works for the main session.",
          stop: { onAbort: nothing },
        },
      },
    },
  },
  {
    label: "The workspace was removed",
    options: { props: { selectedSession: { ...session, worktreeState: "unavailable" } } },
  },
  {
    label: "A plugin works on the draft",
    options: { draft: "make this better" },
    prepare: ({ tasks }) =>
      tasks.tasks
        .start({
          title: "Researching the topic",
          signal: new AbortController().signal,
          retry: nothing,
        })
        .update({
          summary: "Two of five sources",
          steps: [
            { label: "Search the documentation", state: "done" },
            { label: "Read the release notes", state: "running" },
          ],
        }),
  },
];

export const PHONE_STATES: readonly ShellState[] = [
  { label: "Phone, at rest" },
  { label: "Phone, with a draft", options: { draft: "Write the release notes" } },
  { label: "Phone, running", options: { props: running } },
  {
    label: "Phone, running with a draft and messages that wait",
    options: {
      draft: "Also check the links",
      props: {
        ...running,
        ...queueActions,
        followUpMode: "steer",
        queue: [
          queued("one", { text: "Read the documentation first", sendState: "waiting-idle" }),
          queued("two", { text: "Then clean up", sendState: "waiting-idle" }),
        ],
        queuedEdit: edit(null),
      },
    },
  },
  {
    label: "Phone, reply with files",
    options: {
      attachments: FILES,
      reply: { messageId: "m", text: "Here are the two covers.", senderLabel: "Molty" },
    },
  },
  {
    label: "Phone, nothing can be sent",
    options: {
      props: { canSend: false, disabledReason: LONG_REASON, disabledReasonExpandable: true },
    },
  },
  {
    label: "Phone, dictation",
    options: {
      dictation: { active: true, recordingAudio: true, transcript: "the release is ready" },
      props: { onToggleRealtimeTalk: nothing },
    },
  },
  {
    label: "Phone, Talk listens",
    options: {
      props: {
        onToggleRealtimeTalk: nothing,
        realtimeTalkActive: true,
        realtimeTalkStatus: "listening",
      },
    },
  },
  {
    label: "Phone, archived",
    options: {
      props: {
        disabledBanner: {
          kind: "composer-replacement",
          text: "This session is archived.",
          tone: "neutral",
          icon: "archive",
          actionLabel: "Unarchive",
          onAction: nothing,
        },
      },
    },
  },
  {
    label: "Phone, archived while a run goes on",
    options: {
      props: {
        ...running,
        disabledBanner: {
          kind: "composer-replacement",
          title: "This session is archived.",
          text: "Unarchive it to continue the conversation.",
          tone: "neutral",
          icon: "archive",
          actionLabel: "Unarchive",
          actionStyle: "primary",
          onAction: nothing,
        },
      },
    },
  },
];

/** A composer of the gallery with the controls that a pane gives it. */
export function createState({ label, options, prepare }: ShellState, mobileComposer = false) {
  const fixture = createComposerFixture({
    id: label.toLowerCase().replaceAll(/[^a-z]+/gu, "-"),
    ...options,
    props: {
      composerControls,
      permissionPicker,
      capabilityMenu,
      selectedSession: session,
      sessions,
      mobileComposer,
      ...options?.props,
    },
  });
  prepare?.(fixture.composer);
  return { label, composer: fixture.composer };
}
