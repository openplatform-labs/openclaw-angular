import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
  ViewEncapsulation,
  type Signal,
} from "@angular/core";
import type { ModelAuthStatusProvider } from "@ui/api/types.ts";
import { resolveDaybreakAccessProgram } from "@ui/lib/chat/daybreak-access-program.ts";
import { resolveChatThinkingSelectState } from "@ui/lib/chat/thinking.ts";
import type { ChatModelAccountSection } from "@ui/pages/chat/components/chat-model-account-control.ts";
import {
  ChatContextPanel,
  type ChatContextPanelDetails,
  ChatEffortPicker,
  ChatModelPicker,
  ChatPermissionPicker,
  ContextNotice,
  type ChatModelPickerOption,
  type ContextUsageOptions,
  type EffortPickerOptions,
  type ModelPickerOptions,
} from "../../app/chat/model-controls";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { type PermissionControl, permissionModeLabel } from "../../app/pages/chat/session-features";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";
import { GalleryState } from "../gallery-state";

const nothing = () => undefined;
const forever = () => new Promise<never>(nothing);
const later = <T>(value: T) => new Promise<T>((resolve) => setTimeout(resolve, 700, value));
const SESSION = "agent:main:main";
const HOUR = 3_600_000;

const favorites: Record<string, unknown> = {
  "ui.modelFavorites:main": ["anthropic/claude-opus", "openai/gpt-fast"],
};
const entries = (prefix: string, name: string, count: number, chars: number) =>
  Array.from({ length: count }, (_, index) => ({ name: `${name}-${index + 1}`, chars, prefix }));
const report = {
  source: "run",
  generatedAt: Date.now(),
  systemPrompt: { chars: 46_000, projectContextChars: 18_000, nonProjectContextChars: 28_000 },
  injectedWorkspaceFiles: ["AGENTS.md", "docs/a-rather-long-folder-name/notes/IDENTITY.md"].map(
    (path, index) => ({
      name: path.split("/").at(-1),
      path: `/workspace/${path}`,
      missing: false,
      rawChars: 12_000,
      injectedChars: index ? 6_000 : 12_000,
      truncated: index === 1,
    }),
  ),
  skills: {
    promptChars: 9_600,
    entries: entries("", "skill", 32, 300).map(({ name, chars }) => ({ name, blockChars: chars })),
  },
  tools: {
    listChars: 0,
    schemaChars: 24_000,
    entries: entries("", "tool", 12, 2_000).map(({ name, chars }) => ({
      name,
      summaryChars: 200,
      schemaChars: chars,
    })),
  },
};
const contextOf = (request: (method: string, params: unknown) => unknown) =>
  createCardsContext({
    methods: ["users.prefs.get", "users.prefs.set", "sessions.usage"],
    request: async (method, params) => request(method, params),
  });
const usage = (key: string) => ({
  sessions: [{ key, sessionId: "one", contextWeight: report }],
});
const app = contextOf((method, params) => {
  if (method === "users.prefs.get") {
    return { status: "ok", entries: favorites };
  }
  if (method === "users.prefs.set") {
    Object.assign(favorites, (params as { entries: object }).entries);
    return later({ status: "ok" });
  }
  return usage(SESSION);
});
Object.assign(app.context, {
  agentSelection: { state: { selectedId: "main" }, subscribe: () => nothing },
});
const waiting = contextOf(forever);
const failing = contextOf(() => {
  throw new Error("unavailable");
});

const option = (
  provider: string,
  id: string,
  label: string,
  more: Partial<ChatModelPickerOption> = {},
): ChatModelPickerOption => ({
  provider,
  value: `${provider}/${id}`,
  commitValue: `${provider}/${id}`,
  label,
  isDefault: false,
  contextWindow: 400_000,
  ...more,
});
const MODELS: readonly ChatModelPickerOption[] = [
  option("openai", "gpt", "GPT", { isDefault: true, contextTokens: 272_000 }),
  option("openai", "gpt-fast", "GPT Fast", { recommended: true }),
  option("openai", "gpt-long", "GPT with a name that is much longer than its row can show"),
  ...["Mini", "Nano", "Audio", "Research"].map((name) =>
    option("openai", `gpt-${name.toLowerCase()}`, `GPT ${name}`, { recommended: false }),
  ),
  ...(["openclaw", "claude-cli"] as const).flatMap((agentRuntime) => [
    option("anthropic", "claude-opus", "Claude Opus", {
      agentRuntime,
      agentRuntimeId: agentRuntime,
    }),
    option("anthropic", "claude-sonnet", "Claude Sonnet", {
      agentRuntime,
      agentRuntimeId: agentRuntime,
    }),
  ]),
  option("google", "gemini", "Gemini", {
    disabled: true,
    unavailableReason: "cooldown",
    unavailableUntil: Date.now() + HOUR,
  }),
  option("mistral", "large", "Mistral Large", {
    disabled: true,
    unavailableReason: "missing-auth",
  }),
];

function createModel(
  patch: Partial<ModelPickerOptions> = {},
  start = "openai/gpt",
): Signal<ModelPickerOptions> {
  const value = signal(start);
  const runtime = signal<string | undefined>("openclaw");
  const size = signal("272k");
  return computed(() => ({
    disabled: false,
    modelSelectionLocked: false,
    modelOptions: MODELS,
    modelCatalogState: { hasSnapshot: true, status: "ready" },
    selectedModelValue: value(),
    selectedAgentRuntime: value().startsWith("anthropic") ? runtime() : undefined,
    sessionModelPinned: true,
    sessionKey: SESSION,
    triggerModelLabel: MODELS.find((entry) => entry.value === value())?.label ?? value(),
    triggerModelValue: value(),
    contextWindow: {
      options: [
        { id: "272k", label: "272K", contextWindow: 272_000 },
        { id: "1m", label: "1M", contextWindow: 1_000_000 },
      ],
      selected: size(),
      defaultId: "272k",
      disabled: false,
      onSelect: async (next: string) => size.set(next),
    },
    onModelSetup: nothing,
    onProviderSettings: nothing,
    onModelSelect: async (next: string, _session: string, agentRuntime?: string | null) => {
      value.set(next);
      runtime.set(agentRuntime ?? undefined);
    },
    ...patch,
  }));
}

const accounts = (
  patch: Partial<ReturnType<ChatModelAccountSection["viewProps"]>> = {},
): ChatModelAccountSection => ({
  prefetch: nothing,
  onClose: nothing,
  viewProps: (startIndex) => ({
    selectionKind: "shared",
    disabled: false,
    selectedIdentity: "Work · ada@example.com",
    options: [
      { value: "current", label: "Work", description: "ada@example.com" },
      { value: "account:home", label: "Home", description: "ada.lovelace@home.example" },
      { value: "automatic", label: "Automatic" },
      { value: "manage", label: "Manage accounts" },
    ],
    currentValue: "current",
    open: false,
    error: null,
    loading: null,
    startIndex,
    onToggle: nothing,
    onSelect: nothing,
    onNextPage: undefined,
    ...patch,
  }),
});

const LEVELS = ["off", "low", "medium", "high", "xhigh", "ultra"];
const labelOf = (id: string) => id[0]?.toUpperCase() + id.slice(1);

function createEffort(
  patch: Partial<EffortPickerOptions> = {},
  start = "high",
  levels: readonly string[] = LEVELS,
): Signal<EffortPickerOptions> {
  const level = signal<string | undefined>(start || undefined);
  const speed = signal("off");
  return computed(() => ({
    disabled: false,
    thinkingDisabled: false,
    sessionKey: SESSION,
    thinking: resolveChatThinkingSelectState({
      catalog: [],
      sessionKey: SESSION,
      sessionsResult: null,
      session: {
        thinkingDefault: "medium",
        thinkingLevel: level(),
        thinkingLevels: levels.map((id) => ({ id, label: labelOf(id) })),
      },
    }),
    fastMode: {
      active: speed() !== "off",
      currentOverride: speed(),
      persistedOverride: speed(),
      disabled: false,
      label: speed(),
      nextValue: "on",
      supported: true,
    } as EffortPickerOptions["fastMode"],
    onFastModeSelect: async (next: string) => speed.set(next),
    onThinkingSelect: async (next: string) => level.set(next || undefined),
    ...patch,
  }));
}

function createPermission(patch: Partial<PermissionControl> = {}): Signal<PermissionControl> {
  const mode = signal(patch.mode);
  return computed(() => ({
    defaultMode: "guarded",
    canSelectFull: false,
    participant: false,
    disabled: false,
    disabledReason: undefined,
    pending: false,
    appliesNextTurn: false,
    select: async (next) => mode.set((await later(next)) ?? undefined),
    ...patch,
    mode: mode(),
    label: permissionModeLabel(mode(), patch.defaultMode ?? "guarded"),
  }));
}

const session = (patch: Partial<NonNullable<ContextUsageOptions["session"]>> = {}) => ({
  key: SESSION,
  sessionId: "one",
  kind: "direct" as const,
  updatedAt: null,
  modelProvider: "openai",
  model: "gpt",
  totalTokens: 118_000,
  totalTokensFresh: true,
  contextTokens: 272_000,
  inputTokens: 912_000,
  outputTokens: 48_000,
  estimatedCostUsd: 3.42,
  ...patch,
});
const messages = [
  { role: "user", content: "Hello" },
  {
    role: "assistant",
    provider: "openai",
    content: "Hello",
    usage: { input: 18_200, output: 640, cacheRead: 99_000, cacheWrite: 1_200 },
    cost: { total: 0.12 },
    contextUsage: { state: "available", promptTokens: 118_000, totalTokens: 118_640 },
  },
];
const plan: ModelAuthStatusProvider = {
  provider: "openai",
  displayName: "OpenAI",
  status: "ok",
  profiles: [{ profileId: "openai", type: "oauth", status: "ok" }],
  usage: {
    providerId: "openai",
    authProfileId: "openai",
    windows: [
      { label: "5h", usedPercent: 34, resetAt: Date.now() + 2 * HOUR },
      { label: "Week", usedPercent: 78, resetAt: Date.now() + 60 * HOUR },
      { label: "Month", usedPercent: 94, resetAt: Date.now() + 300 * HOUR },
    ],
  },
};
const context = (patch: Partial<ContextUsageOptions> = {}): ContextUsageOptions => ({
  gateway: app.gateway,
  agentId: "main",
  session: session(),
  messages,
  accountSelection: { kind: "shared", label: "Work", authProfileId: "openai" },
  providerUsage: { modelAuthStatusResult: { ts: Date.now(), providers: [plan] } },
  onOpenContext: nothing,
  onCompact: () => later(undefined),
  ...patch,
});

type Demo = {
  readonly id: string;
  readonly label: string;
  readonly model?: Signal<ModelPickerOptions>;
  readonly effort?: Signal<EffortPickerOptions>;
  readonly permission?: Signal<PermissionControl>;
  readonly context?: ContextUsageOptions;
  readonly narrow?: boolean;
};

const target = (id: string, label: string, promise: Promise<never> | null) => {
  const options = ["Codex", "Aider"].map((name) => ({ label: name, value: name.toLowerCase() }));
  promise?.catch(nothing);
  return {
    id,
    label,
    options: promise ? [] : options,
    errorLabel: `${label} did not answer.`,
    completion: { promise: promise ?? Promise.resolve(options) },
  };
};
const access = (patch: Partial<NonNullable<EffortPickerOptions["accessProgram"]>> = {}) => ({
  accessProgram: {
    daybreak: resolveDaybreakAccessProgram(["standard", "daybreak_blue"], undefined),
    disabled: false,
    sessionKey: SESSION,
    onSelect: () => later(undefined),
    ...patch,
  },
});

const DEMOS: readonly Demo[] = [
  {
    id: "ready",
    label: "Ready",
    model: createModel({ accountSection: accounts() }),
    effort: createEffort(),
    permission: createPermission(),
    context: context(),
  },
  {
    id: "narrow",
    label: "On a phone",
    model: createModel({}, "anthropic/claude-opus"),
    effort: createEffort({}, "ultra"),
    permission: createPermission({ mode: "full", canSelectFull: true }),
    context: context({ session: session({ totalTokens: 251_000 }) }),
    narrow: true,
  },
  {
    id: "pending",
    label: "The model is not known yet; the permission is being saved",
    model: createModel({
      triggerModelLabel: "",
      modelOptions: [],
      modelCatalogState: { hasSnapshot: false, status: "loading" },
    }),
    effort: createEffort({ reserved: true, disabled: true }),
    permission: createPermission({ mode: "workspace", pending: true }),
    context: context({ gateway: waiting.gateway, providerUsage: undefined }),
  },
  {
    id: "locked",
    label: "Read only",
    model: createModel({
      modelSelectionLocked: true,
      disabledReason: "This session keeps its model.",
      accountSection: accounts(),
    }),
    effort: createEffort({ disabled: true, disabledReason: "You can only read this session." }),
    permission: createPermission({
      mode: "guarded",
      disabled: true,
      disabledReason: "You can only read this session.",
    }),
  },
  {
    id: "setup",
    label: "No model is set up",
    model: createModel({ modelOptions: [], triggerModelLabel: "" }),
    permission: createPermission({ appliesNextTurn: true }),
  },
  {
    id: "failed",
    label: "The models cannot be read",
    model: createModel({
      modelOptions: [],
      modelCatalogState: { hasSnapshot: false, status: "error" },
    }),
  },
  {
    id: "signin",
    label: "The provider wants a sign-in",
    model: createModel({}, "mistral/large"),
  },
  {
    id: "targets",
    label: "Agents of other programs",
    model: createModel({
      targetGroups: [
        target("local", "This computer", null),
        target("remote", "Build server", forever()),
        target("away", "Laptop", Promise.reject(new Error("away"))),
      ],
      onTargetSelect: nothing,
      onTargetRetry: nothing,
    }),
  },
  {
    id: "accounts",
    label: "Accounts, open",
    model: createModel({ accountSection: accounts({ open: true }) }),
  },
  {
    id: "accounts-failed",
    label: "Accounts cannot be read",
    model: createModel({
      accountSection: accounts({ open: true, error: "The accounts could not be loaded." }),
    }),
  },
  {
    id: "many",
    label: "Two thousand models",
    model: createModel(
      {
        modelOptions: Array.from({ length: 2_000 }, (_, index) =>
          option(index % 2 ? "openrouter" : "ollama", `model-${index}`, `Model ${index}`),
        ),
      },
      "ollama/model-4",
    ),
  },
  {
    id: "unanchored",
    label: "A level that the model does not have",
    effort: createEffort({}, "max", ["low", "medium", "high"]),
  },
  { id: "access", label: "Access program", effort: createEffort(access()) },
  { id: "one-level", label: "One level", effort: createEffort({}, "", ["medium"]) },
  {
    id: "limits",
    label: "Only the limits are known",
    context: context({ session: session({ totalTokens: undefined, contextTokens: undefined }) }),
  },
  {
    id: "busy",
    label: "A run is active, so nothing can be compacted",
    context: context({ runActive: true, session: session({ totalTokens: 206_000 }) }),
  },
];

const details = (
  gateway: ChatContextPanelDetails["pullRequestsGateway"],
  patch: Partial<ChatContextPanelDetails> = {},
): ChatContextPanelDetails => ({
  currentAgentId: "main",
  pullRequestsGateway: gateway,
  messages,
  runActive: false,
  onCompact: () => later(undefined),
  selectedSession: session(),
  ...patch,
});
const PAGES = [
  { id: "page", label: "Context page", details: details(app.gateway) },
  { id: "page-loading", label: "Loading", details: details(waiting.gateway) },
  { id: "page-failed", label: "Failed", details: details(failing.gateway) },
  {
    id: "page-empty",
    label: "Nothing measured",
    details: details(app.gateway, {
      messages: [],
      selectedSession: session({ totalTokens: undefined, contextTokens: undefined }),
    }),
  },
];

@Component({
  selector: "gallery-model-controls",
  imports: [
    ChatContextPanel,
    ChatEffortPicker,
    ChatModelPicker,
    ChatPermissionPicker,
    ContextNotice,
    GalleryState,
  ],
  providers: [{ provide: APPLICATION_CONTEXT, useValue: app.context }],
  template: `
    @for (demo of demos; track demo.id) {
      <gallery-state [label]="demo.label">
        <div
          class="agent-chat__input demo-composer"
          [class.agent-chat__input--mobile-toolbar]="demo.narrow"
          [id]="demo.id"
        >
          <p class="demo-composer__text">Message</p>
          <div class="agent-chat__composer-footer">
            <div class="agent-chat__composer-lead">
              @if (demo.permission; as permission) {
                <app-chat-permission-picker [control]="permission()" />
              }
            </div>
            <div class="agent-chat__composer-trail">
              @if (demo.context; as context) {
                <div class="agent-chat__composer-context">
                  <app-context-notice [options]="context" />
                </div>
              }
              <div class="agent-chat__composer-controls">
                <div
                  class="chat-controls__session chat-controls__model chat-controls__model-settings"
                  [attr.data-model-pending]="demo.model?.()?.triggerModelLabel === '' ? '' : null"
                >
                  @if (demo.model; as model) {
                    <app-chat-model-picker [options]="model()" />
                  }
                  @if (demo.effort; as effort) {
                    <app-chat-effort-picker [options]="effort()" />
                  }
                </div>
              </div>
            </div>
          </div>
        </div>
      </gallery-state>
    }
    <div class="demo-pages">
      @for (page of pages; track page.id) {
        <gallery-state [label]="page.label">
          <div class="demo-page" [id]="page.id">
            <openclaw-chat-context-panel [details]="page.details" presented />
          </div>
        </gallery-state>
      }
    </div>
  `,
  // The composer around the controls, from ui/src/styles/chat/composer-surface.css.
  styles: `
    .demo-composer {
      --chat-composer-radius: var(--composer-radius);
      --chat-composer-secondary: var(--chat-composer-control-text);
      --chat-composer-control-size: 28px;
      --chat-composer-icon-size: 16px;
      --chat-composer-context-icon-size: 14px;
      --chat-composer-context-stroke: 2.5px;
      --chat-composer-chip-height: 32px;
      --chat-composer-chip-surface-inset: 2px;
      --chat-composer-chip-gap: 4px;
      --chat-composer-chip-padding-inline: 8px;
      --chat-composer-chip-glyph-pull: -1px;
      --chat-composer-chip-text: calc(13px * var(--control-ui-text-scale));
      --chat-composer-chip-icon: 16px;
      --icon-interactive: var(--chat-composer-control-icon);

      position: relative;
      display: flex;
      flex-direction: column;
      min-height: 88px;
      max-width: 760px;
      margin-inline: auto;
      border: 1px solid color-mix(in srgb, var(--text-strong) 16%, transparent);
      border-radius: var(--chat-composer-radius);
      background: var(--chat-composer-surface);
      container: chat-composer / inline-size;

      &.agent-chat__input--mobile-toolbar {
        --chat-composer-icon-size: 18px;
        --chat-composer-context-icon-size: 16px;
        --chat-composer-context-stroke: 2.25px;
        --chat-composer-chip-gap: 2px;
        --chat-composer-chip-padding-inline: 6px;
        --chat-composer-control-size: 32px;
        --chat-mobile-row-target-size: 32px;
        --chat-mobile-row-icon-size: 20px;
        --chat-mobile-row-icon-padding: 0px;
        --chat-mobile-row-chevron-size: 14px;
      }

      .demo-composer__text {
        flex: 1;
        margin: 0;
        padding: 12px 14px 0;
        color: var(--chat-composer-placeholder);
      }

      .agent-chat__composer-footer {
        display: grid;
        grid-template-columns: minmax(0, auto) minmax(0, 1fr);
        align-items: center;
        gap: 4px;
        margin-bottom: 6px;
        padding: 6px 6px 0;
      }

      .agent-chat__composer-lead,
      .agent-chat__composer-trail,
      .agent-chat__composer-context,
      .agent-chat__composer-controls {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }

      .agent-chat__composer-trail {
        justify-content: flex-end;
      }
    }

    .demo-pages {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
      gap: var(--space-4);
    }

    .demo-page {
      display: flex;
      flex-direction: column;
      height: 560px;
      border: 1px solid var(--border);
      background: var(--bg-content, var(--bg));
      overflow: hidden;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ModelControlsSection {
  protected readonly demos = DEMOS;
  protected readonly pages = PAGES;
}
