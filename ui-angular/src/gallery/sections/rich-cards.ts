import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  Injector,
  type Provider,
  type Type,
} from "@angular/core";
import type { ClawHubRecommendation } from "@openclaw-src/shared/clawhub-recommendations.js";
import { retainGatewayResponsePayload } from "@openclaw/gateway-client/protocol-request";
import type { SessionSuggestion } from "@openclaw/gateway-protocol";
import { GatewayErrorDetailCodes } from "@openclaw/gateway-protocol/gateway-error-details";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { ValueSignal } from "@ui/lib/board/provider-signals.ts";
import type { BoardProvider } from "@ui/lib/board/provider.ts";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import type { AgentRunFrameRenderItem } from "@ui/pages/chat/chat-agent-run-grouping.ts";
import type { ChatSubagentActivity as SubagentRow } from "@ui/pages/chat/chat-subagent-wait.ts";
import { pluginInstallOperations } from "@ui/pages/plugins/install-progress.ts";
import { createCronJob } from "@ui/test-helpers/cron.ts";
import {
  AgentRunFrame,
  AssistantViewPreview,
  ChatClawHubCard,
  ChatContinuationActivity,
  ChatCreatedAutomations,
  ChatHandoffResume,
  chatQuickActionEntries,
  ChatSessionActivity,
  ChatSessionSuggestions,
  ChatSkillLearnedNotice,
  ChatSubagentCompletion,
  ChatTemplatePluginCards,
  McpConnectCards,
  SubagentActivity,
} from "../../app/chat/tools/rich-cards";
import { provideTestMessageViews } from "../../app/chat/tools/rich-cards/testing/message-views";
import {
  continuationOf,
  frameOptions,
  messageGroup,
  runFrame,
} from "../../app/chat/tools/rich-cards/testing/run-frames";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";
import { ToastHost } from "../../app/shared/dialogs/toast-host";
import { Menu } from "../../app/shared/floating/menu";
import { MenuTrigger } from "../../app/shared/floating/menu-trigger.directive";
import { createFakeViewOwner, loadedView } from "../../app/shared/mcp-app/testing/fake-view-owner";
import { McpAppView } from "../../app/shared/mcp-app/view/mcp-app-view";
import { MCP_APP_VIEW } from "../../app/shared/mcp-app/view/mcp-app-view.token";
import { MCP_APP_VIEW_OWNER } from "../../app/shared/mcp-app/view/mcp-app-view-owner";
import { Button } from "../../app/shared/ui/button";
import { GalleryState } from "../gallery-state";

type Part = {
  readonly type: Type<unknown>;
  readonly inputs: Record<string, unknown>;
  readonly injector?: Injector;
};
type Picture = { readonly label: string; readonly parts: readonly Part[] };
type Answer = (method: string, params: unknown) => unknown;

const nothing = () => undefined;
const forever = () => new Promise<never>(nothing);
const LONG = "Compare the release notes with what the build machines have reported since Monday";
const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#24a148"/><path d="M10 20l7 7 13-14" fill="none" stroke="#fff" stroke-width="4"/></svg>';

/** The gateway serves the pictures of plugins. There is none here. */
const loadFromServer = window.fetch.bind(window);
window.fetch = async (target, init) =>
  String(target).includes("/__openclaw__/")
    ? new Response(ICON, { headers: { "Content-Type": "image/svg+xml" } })
    : loadFromServer(target, init);

function application(answer: Answer, methods: readonly string[], scopes?: readonly string[]) {
  const cards = createCardsContext({ request: answer, methods, scopes });
  const context = {
    ...cards.context,
    navigate: nothing,
    agentSelection: { set: nothing },
    runtimeConfig: {
      runExternalMutation: async (task: (client: unknown) => Promise<unknown>) => ({
        ok: true,
        value: await task(cards.gateway.snapshot.client),
        refresh: { ok: true },
      }),
    },
  } as unknown as ApplicationContext;
  return { ...cards, context };
}

const PLUGIN_METHODS = [
  "plugins.catalog.get",
  "plugins.inspect",
  "plugins.install",
  "mcp.authLogin",
  "wizard.next",
];

function plugin(
  id: string,
  name: string,
  overrides: Partial<Extract<ClawHubRecommendation, { kind: "plugin" }>> = {},
): ClawHubRecommendation {
  return {
    type: "clawhub",
    kind: "plugin",
    id: "ch_" + id,
    name,
    official: true,
    installed: false,
    ...overrides,
  };
}

type Entry = {
  readonly installed?: boolean;
  readonly official?: boolean;
  readonly action?: string;
  readonly state?: string;
  readonly account?: "authorized" | "requires-authorization";
};

/** What the gateway says about a plugin. */
const pluginAnswers = (card: ClawHubRecommendation, entry: Entry): Answer => {
  let steps = 0;
  return async (method) => {
    switch (method) {
      case "plugins.catalog.get":
        return {
          plugin: {
            id: card.id,
            catalog: { name: card.name, official: entry.official ?? true, author: "@openclaw" },
            local: {
              installed: entry.installed ?? false,
              action: entry.action ?? (entry.installed ? "manage" : "install"),
              state: entry.state,
              pluginId: "fixture",
            },
          },
          detail: { packageName: "@openclaw/fixture" },
        };
      case "plugins.inspect":
        return {
          ok: true,
          plugin: { id: "fixture", name: card.name, installed: true, enabled: true },
          mcpAuth: entry.account ? [{ serverName: "fixture", state: entry.account }] : [],
        };
      case "mcp.authLogin":
        return { done: false, status: "running" };
      case "wizard.next":
        // The gateway answers again only when there is another step.
        steps += 1;
        if (steps > 1) {
          return forever();
        }
        return {
          done: false,
          status: "running",
          step: {
            id: "login",
            type: "progress",
            executor: "gateway",
            externalUrl: "https://authorization.example/connect",
          },
        };
      default:
        return forever();
    }
  };
};

const failed =
  (error: unknown): Answer =>
  () =>
    Promise.reject(error);
const installError = new GatewayRequestError({
  code: "UNAVAILABLE",
  message: "The package could not be read.",
  details: { pluginInstallRejected: true },
});
// Marks it as an answer of the gateway, after which another attempt is safe.
retainGatewayResponsePayload(installError, undefined);
const rejected = failed(installError);
const CALENDAR = plugin("calendar", "Trail Calendar");

const SUGGESTION: SessionSuggestion = {
  id: "suggestion-1",
  sessionKey: "agent:main:main",
  agentId: "main",
  author: { type: "human", id: "alice", label: "Alice Example" },
  text: "Try the focused change",
  createdAt: 1,
  state: "pending",
};
const SUGGESTIONS: readonly SessionSuggestion[] = [
  SUGGESTION,
  {
    ...SUGGESTION,
    id: "suggestion-2",
    author: { type: "human", id: "bo", label: "Bo" },
    text: `${LONG}. Then write down which of them need another look before the release goes out, and who will take care of each of them.`,
  },
  { ...SUGGESTION, id: "suggestion-3", text: "The third one" },
  { ...SUGGESTION, id: "suggestion-4", text: "The fourth one" },
  { ...SUGGESTION, id: "suggestion-5", text: "The fifth one" },
];

const NOW = Date.now();
const subagent = (
  id: string,
  label: string,
  status: SubagentRow["status"],
  more: Record<string, unknown> = {},
) => ({
  key: `agent:main:subagent:${id}`,
  label,
  status,
  listed: true,
  session: {
    key: `agent:main:subagent:${id}`,
    kind: "direct",
    startedAt: NOW - 754_000,
    endedAt: ["done", "failed", "stopped"].includes(status) ? NOW - 60_000 : undefined,
  },
  ...more,
});
const SUBAGENTS = [
  subagent("one", "Backend implementation", "running", {
    activity: "Running the tests of the transcript",
    progress: { completed: 3, total: 7 },
  }),
  subagent("two", LONG, "running"),
  subagent("three", "Collect the notes", "waiting"),
  subagent("four", "Later", "queued"),
  subagent("five", "Screenshots", "done"),
  subagent("six", "Translate", "failed"),
  subagent("seven", "Benchmark", "stopped"),
];
const completions = (count: number, label = "Task") =>
  Array.from({ length: count }, (_, index) => ({
    runId: `run-${index}`,
    sessionKey: `agent:main:subagent:${index}`,
    label: `${label} ${index + 1}`,
  }));

const updates = (kind: string, count: number): MessageGroup => {
  const groups = Array.from({ length: count }, (_, index) =>
    messageGroup(`${kind}-${index}`, {
      timestamp: NOW - 600_000 + index * 60_000,
      provenance: { kind, sourceTool: "sessions_send", sourceSessionKey: "agent:main:icons" },
    }),
  );
  return {
    ...groups[0]!,
    messages: groups.flatMap((group) => group.messages),
    senderSession: { sessionKey: "agent:main:icons", agentId: "research", label: "Icon work" },
  };
};

const WIDGET_HTML =
  "<!doctype html><style>body{margin:0;font:14px system-ui;display:grid;place-items:center;height:100vh;background:#edf5ff;color:#161616}</style><p>A widget without scripts</p>";
const widgetPreview = (id: string, more: Record<string, unknown> = {}) => ({
  kind: "canvas",
  surface: "assistant_message",
  render: "url",
  viewId: id,
  title: "Release overview",
  url: `/__openclaw__/canvas/documents/${id}/index.html`,
  preferredHeight: 160,
  ...more,
});
const widgetAnswers: Answer = async (_method, params) => {
  switch ((params as { docId?: string } | undefined)?.docId) {
    case "cv_failed":
      throw new Error("The document of this widget is too large.");
    case "cv_loading":
      return forever();
    default:
      return { html: WIDGET_HTML, sandboxUrl: "/mcp-app-sandbox", sandboxPort: 8444 };
  }
};

const CONNECT = messageGroup("tool", {
  role: "toolResult",
  toolCallId: "call-1",
  toolName: "calendar",
  content: [{ type: "text", text: "Sign in first" }],
  details: {
    mcpConnect: {
      serverName: "Calendar",
      authorizationUrl: "https://calendar.example/authorize?state=1",
    },
  },
});

function run(): AgentRunFrameRenderItem {
  const stopped = messageGroup("the opening", { timestamp: 1_000 });
  const resumed = messageGroup("the answer", { timestamp: 43_000, ...continuationOf("subagent") });
  return runFrame(
    [
      stopped,
      { kind: "work-group", key: "work", groups: [messageGroup("work")], durationMs: 74_000 },
      resumed,
      CONNECT,
    ],
    { outcome: { kind: "interrupted" } },
  );
}

@Component({
  selector: "gallery-rich-cards",
  imports: [Button, GalleryState, Menu, MenuTrigger, NgComponentOutlet, ToastHost],
  template: `
    <openclaw-toast-host />
    <ng-template #entry let-item>
      <div class="chat-bubble">
        <div class="chat-text">{{ $any(item.message).content }}</div>
      </div>
    </ng-template>
    <ng-template #actions><button appButton kind="ghost" type="button">Reply</button></ng-template>

    @for (picture of pictures; track picture.label) {
      <gallery-state [label]="picture.label">
        <div class="stack chat-thread">
          @for (part of picture.parts; track $index) {
            <ng-container
              [ngComponentOutlet]="part.type"
              [ngComponentOutletInputs]="part.inputs"
              [ngComponentOutletInjector]="part.injector"
            />
          }
        </div>
      </gallery-state>
    }

    <gallery-state
      label="Messages of another session: from an agent, from an automation closed and open"
    >
      <div class="stack">
        @for (group of sessionGroups; track group.key) {
          <ng-container
            [ngComponentOutlet]="sessionActivity"
            [ngComponentOutletInputs]="{
              group,
              options: activityOptions($index === 2),
              content: entry,
              actions,
            }"
            [ngComponentOutletInjector]="messageViews"
          />
        }
      </div>
    </gallery-state>

    <gallery-state label="Quick actions in a menu">
      <button id="quick-actions" appButton kind="tertiary" [appMenuTrigger]="menu">Session</button>
      <app-menu #menu label="Session" [items]="quickActions" />
    </gallery-state>
  `,
  styles: `
    /* A container, as the transcript is: the narrow cards depend on its width. */
    .stack {
      container-type: inline-size;
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      max-width: 800px;
      overflow-x: clip;

      /* Room for the buttons beside a widget. */
      @media (min-width: 600px) {
        padding-inline-end: 40px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class RichCardsSection {
  private readonly injector = inject(Injector);
  protected readonly sessionActivity = ChatSessionActivity;
  protected readonly messageViews = this.with([provideTestMessageViews()]);
  protected readonly sessionGroups = [
    updates("inter_session", 2),
    updates("internal_system", 1),
    updates("internal_system", 3),
  ].map((group, index) => ({ ...group, key: `session-${index}` }));
  protected readonly quickActions = chatQuickActionEntries([
    { kind: "status", id: "branch", label: "On a branch", icon: "info", description: "release/9" },
    { id: "pin", label: "Pinned", icon: "pin", active: true, onActivate: nothing },
    {
      id: "archive",
      label: "Archive",
      description: "It stays in the list of archived sessions",
      icon: "archive",
      onActivate: nothing,
    },
    { id: "delete", label: "Delete", icon: "trash", variant: "danger", onActivate: nothing },
  ]);

  protected readonly pictures: readonly Picture[] = [
    {
      label: "ClawHub: loading, official, community, unavailable, without permission",
      parts: [
        this.card(plugin("loading", "Loading"), forever),
        this.card(
          plugin("artwork", "With a picture", { iconUrl: "https://example.invalid/a.svg" }),
          undefined,
          {
            installed: true,
          },
        ),
        this.card(CALENDAR),
        this.card(plugin("community", LONG, { official: false }), undefined, { official: false }),
        this.card(plugin("closed", "Closed"), undefined, { action: "unavailable" }),
        this.card(plugin("reader", "For readers"), undefined, {}, ["operator.read"]),
      ],
    },
    {
      label: "ClawHub: installed, disabled, sign-in, signed in, preview, status unavailable",
      parts: [
        this.card(plugin("installed", "Installed"), undefined, { installed: true }),
        this.card(plugin("disabled", "Disabled"), undefined, {
          installed: true,
          state: "disabled",
        }),
        this.card(plugin("account", "Needs an account"), undefined, {
          installed: true,
          account: "requires-authorization",
        }),
        this.card(plugin("signed-in", "Signed in"), undefined, {
          installed: true,
          account: "authorized",
        }),
        this.card(
          plugin("preview", "Welcome", { loadOn: "interaction", installed: true }),
          forever,
        ),
        this.card(plugin("unread", "Unreadable"), failed(new Error("The catalog does not answer"))),
      ],
    },
    {
      label: "ClawHub: installing, and an installation that failed",
      parts: [this.installation("installing", forever), this.installation("failed", rejected)],
    },
    {
      label: "Plugins that a template installed",
      parts: [
        {
          type: ChatTemplatePluginCards,
          injector: this.app(application(forever, [])),
          inputs: {
            notices: [
              {
                type: "template_plugin_install",
                pluginId: "one",
                packageName: "@openclaw/calendar",
                displayName: "Calendar",
                official: true,
                status: "installed",
              },
              {
                type: "template_plugin_install",
                pluginId: "two",
                packageName: "@community/a-package-with-a-rather-long-name",
                displayName: LONG,
                status: "error",
                error: "The setup of a dependency failed.",
              },
            ],
          },
        },
      ],
    },
    {
      label: "Automations: one, paused, loading, several, removed, unavailable",
      parts: [
        this.automations(["morning"]),
        this.automations(["paused"]),
        this.automations(["loading"]),
        this.automations(["morning", "paused", "removed", "unavailable", "long"]),
      ],
    },
    {
      label: "A server that needs a sign-in",
      parts: [{ type: McpConnectCards, inputs: { groups: [CONNECT] } }],
    },
    {
      label: "What a run went on for, and the sessions it waited for",
      parts: [
        ...(["exec", "subagent", "restart"] as const).map((source, index) => ({
          type: ChatContinuationActivity,
          inputs: { source, elapsed: 42_000 * (index * 40 + 1) },
        })),
        {
          type: ChatHandoffResume,
          inputs: { handoff: { yieldedAt: 1_000, resumedAt: 450_000 }, sessions: [] },
        },
        {
          type: ChatHandoffResume,
          inputs: {
            handoff: { yieldedAt: 1_000, resumedAt: 450_000 },
            sessions: (
              ["attention", "paused", "background", "running", "failed", "stopped", "done"] as const
            ).map((status, index) => ({
              key: status,
              label: index === 1 ? LONG : `Session ${index + 1}`,
              status,
            })),
            links: (key: string) =>
              key === "paused" ? undefined : { href: "#" + key, open: nothing },
          },
        },
        ...[
          { completions: completions(1), elapsed: 42_000, onOpenSession: nothing },
          { completions: completions(4), elapsed: 42_000, onOpenSession: nothing },
          { completions: completions(2, LONG), elapsed: 742_000, onOpenSession: nothing },
          { completions: completions(1) },
        ].map((inputs) => ({ type: ChatSubagentCompletion, inputs })),
      ],
    },
    {
      label: "Subagents, and the same as facts from an earlier visit",
      parts: [
        { type: SubagentActivity, inputs: { rows: SUBAGENTS, onOpenSubagent: nothing } },
        { type: SubagentActivity, inputs: { rows: [], presentation: SUBAGENTS, limit: 3 } },
      ],
    },
    {
      label: "Suggestions: for the owner, one busy, archived, and as a member sees them",
      parts: [
        this.suggestions({ suggestions: SUGGESTIONS }),
        this.suggestions({ busyIds: new Set(["suggestion-1"]) }),
        this.suggestions({ archived: true }),
        this.suggestions({
          role: "member",
          suggestions: [
            SUGGESTION,
            ...(["accepted", "dismissed"] as const).map((state) => ({
              ...SUGGESTION,
              id: state,
              state,
            })),
          ],
          liveResolutions: new Map([
            ["accepted", true],
            ["dismissed", true],
          ]),
        }),
      ],
    },
    {
      label: "A skill was learned: with Undo, for a reader, long",
      parts: [
        this.skills(
          ["operator.admin"],
          [
            { name: "deploy-staging", action: "updated", summary: "tightened the rollback step" },
            { name: "release-notes", action: "created" },
          ],
        ),
        this.skills(["operator.read"], [{ name: "release-notes", action: "created" }]),
        this.skills(
          ["operator.admin"],
          [
            {
              name: "a-skill-with-a-rather-long-name-that-has-to-wrap",
              action: "updated",
              summary: LONG,
            },
          ],
        ),
      ],
    },
    {
      label: "Widgets: document, loading, failed, withheld, an app of a server",
      parts: [
        this.widget(widgetPreview("cv_ready"), { rawText: '{ "status": "ready" }' }),
        this.widget(widgetPreview("cv_loading")),
        this.widget(widgetPreview("cv_failed")),
        this.widget(widgetPreview("cv_withheld", { preferredHeight: 60 }), {
          mediaReadAllowed: false,
        }),
        this.widget(widgetPreview("cv_app", { mcpApp: { viewId: "app" }, title: "Seat map" }), {
          rawText: '{ "rows": 32, "free": ["12A", "14C"] }',
        }),
      ],
    },
    {
      label: "A run with its parts, and one that has not said anything",
      parts: [
        {
          type: AgentRunFrame,
          injector: this.messageViews,
          inputs: { frame: run(), options: frameOptions() },
        },
      ],
    },
  ];

  protected activityOptions(open: boolean) {
    return {
      showReasoning: false,
      isToolMessageExpanded: () => open,
      onToggleToolMessageExpanded: nothing,
    };
  }

  private with(providers: Provider[]): Injector {
    return Injector.create({ parent: this.injector, providers });
  }

  private app({ context }: { readonly context: ApplicationContext }): Injector {
    return this.with([{ provide: APPLICATION_CONTEXT, useValue: context }]);
  }

  private card(
    recommendation: ClawHubRecommendation,
    answer?: Answer,
    entry: Entry = {},
    scopes?: readonly string[],
  ): Part {
    return {
      type: ChatClawHubCard,
      inputs: { recommendation, agentId: "main", sessionKey: "agent:main:main" },
      injector: this.app(
        application(answer ?? pluginAnswers(recommendation, entry), PLUGIN_METHODS, scopes),
      ),
    };
  }

  private installation(id: string, install: Answer): Part {
    const recommendation = plugin(id, id === "failed" ? "Did not work" : "On its way");
    const answers = pluginAnswers(recommendation, {});
    const source = application(
      (method, params) =>
        method === "plugins.install" ? install(method, params) : answers(method, params),
      PLUGIN_METHODS,
    );
    const { client } = source.gateway.snapshot;
    if (client) {
      pluginInstallOperations(source.gateway)
        .run(
          client,
          { source: "clawhub", packageName: "@openclaw/fixture" },
          "install:" + recommendation.id,
        )
        .catch(nothing);
    }
    return {
      type: ChatClawHubCard,
      inputs: { recommendation, agentId: "main", sessionKey: "agent:main:main" },
      injector: this.app(source),
    };
  }

  private automations(ids: readonly string[]): Part {
    const answer: Answer = async (_method, params) => {
      const { id } = params as { id: string };
      switch (id) {
        case "loading":
          return forever();
        case "removed":
          throw new GatewayRequestError({
            code: "INVALID_REQUEST",
            message: "The automation does not exist.",
            details: { code: GatewayErrorDetailCodes.CRON_JOB_NOT_FOUND, jobId: id },
          });
        case "unavailable":
          throw new Error("The gateway does not answer.");
        default:
          return createCronJob(id, id === "long" ? LONG : "Morning digest", {
            enabled: id !== "paused",
            schedule: { kind: "cron", expr: "0 9 * * 1-5", tz: "Europe/Vienna" },
          });
      }
    };
    const rows = ids.map((jobId) => ({ slotId: jobId, jobId, name: `Saved: ${jobId}` }));
    return {
      type: ChatCreatedAutomations,
      inputs: { plan: { grouped: rows.length > 1, rows } },
      injector: this.app(application(answer, ["cron.get", "cron.update", "cron.run"])),
    };
  }

  private suggestions(inputs: Record<string, unknown>): Part {
    return {
      type: ChatSessionSuggestions,
      inputs: {
        suggestions: [SUGGESTION],
        role: "owner",
        busyIds: new Set(),
        archived: false,
        canResolve: true,
        onResolve: nothing,
        ...inputs,
      },
    };
  }

  private skills(scopes: readonly string[], skills: readonly unknown[]): Part {
    return {
      type: ChatSkillLearnedNotice,
      inputs: { notice: { agentId: "main", runId: "skill-workshop-review:r1", skills } },
      injector: this.app(application(forever, ["skills.workshop.undo"], scopes)),
    };
  }

  private widget(preview: unknown, options: Record<string, unknown> = {}): Part {
    const board = {
      sessionKey: "agent:main:main",
      canPinWidgets: true,
      canPinMcpApps: true,
      pinWidget: forever,
      pinMcpApp: forever,
      snapshot$: new ValueSignal({ widgets: [] }),
    } as unknown as BoardProvider;
    return {
      type: AssistantViewPreview,
      inputs: {
        preview,
        surface: "chat_message",
        options: {
          sessionKey: "agent:main:main",
          embedSandboxMode: "strict",
          boardProvider: board,
          ...options,
        },
      },
      injector: this.with([
        {
          provide: APPLICATION_CONTEXT,
          useValue: application(widgetAnswers, ["canvas.document.view"]).context,
        },
        { provide: MCP_APP_VIEW, useValue: loadedView(McpAppView) },
        { provide: MCP_APP_VIEW_OWNER, useValue: createFakeViewOwner().create },
      ]),
    };
  }
}
