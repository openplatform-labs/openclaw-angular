import { NgComponentOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from "@angular/core";
import type { SessionsSearchResult } from "@openclaw/gateway-protocol";
import type { SessionsListResult } from "@ui/api/types.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import { createChatSubmissions } from "@ui/app/chat-submissions.ts";
import { createApplicationConfigCapability } from "@ui/app/config.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import { createAgentIdentityCapability } from "@ui/lib/agents/identity.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
  normalizeApplicationContext,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import type { SaveIndicatorInput } from "../../app/pages/config/shell/save-indicator";
import {
  createSettingsSidebar,
  type SettingsSidebarInput,
} from "../../app/pages/config/shell/settings-sidebar-state";
import { CommandPalette } from "../../app/shell/command-palette/command-palette";
import { CommandPaletteElement } from "../../app/shell/command-palette/command-palette.element";
import { CommandPaletteLoading } from "../../app/shell/command-palette/command-palette-loading";
import { ShellCommandPaletteOwner } from "../../app/shell/frame/substitutes/command-palette-loading";
import { createSettingsAgentChoice } from "../../app/shell/settings-sidebar/settings-agent-choice";
import { SettingsSaveIndicator } from "../../app/shell/settings-sidebar/settings-save-indicator";
import { SettingsSidebar } from "../../app/shell/settings-sidebar/settings-sidebar";
import { SettingsSidebarFallback } from "../../app/shell/settings-sidebar/settings-sidebar-fallback";
import type { SettingsSidebarProps } from "../../app/shell/settings-sidebar/settings-sidebar-props";
import { GalleryState } from "../gallery-state";

const none = () => undefined;
const nothing = async () => undefined;
const forever = () => new Promise<never>(none);
const subscribe = () => none;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const AGENTS = [
  { id: "main", name: "Gardener", workspace: "/home/ada/garden", model: { primary: "acme/large" } },
  { id: "research", name: "Research", creatorAgentId: "main" },
  { id: "travel", name: "A travel planner with a rather long name" },
];

const session = (key: string, displayName: string, age: number, more: object = {}) => ({
  key,
  kind: "direct",
  displayName,
  updatedAt: Date.now() - age,
  ...more,
});
const SESSIONS = [
  session("agent:main:roses", "Plan the garden for spring", 4 * MINUTE),
  session("agent:research:soil", "Soil of the garden, compared with last year", 3 * DAY),
  session(
    "agent:travel:gardens",
    "Botanical gardens on the way from Lisbon to Porto, with opening hours and tickets",
    20 * DAY,
  ),
];

type Answers = {
  /** What the search of sessions by title finds. By default the sessions above. */
  sessions?: () => Promise<unknown>;
  messages?: () => Promise<unknown>;
  /** Of the catalogs of models, skills, plugins and automations. */
  catalogs?: () => Promise<unknown>;
  phase?: "connected" | "reconnecting";
  scopes?: readonly string[];
};

const found = (sessions: readonly object[]) =>
  // SAFETY: the palette reads the rows only.
  ({
    ts: 1,
    path: "",
    count: sessions.length,
    defaults: {},
    sessions,
  }) as unknown as SessionsListResult;

const messages = (): SessionsSearchResult =>
  // SAFETY: the palette reads these members of the rows.
  ({
    sessions: SESSIONS,
    results: [
      {
        sessionKey: "agent:main:roses",
        sessionId: "roses",
        messageId: "m1",
        role: "assistant",
        timestamp: Date.now() - DAY,
        score: 1,
        snippet: "… the garden needs water twice a day while the roses take root …",
      },
      {
        sessionKey: "agent:travel:gardens",
        sessionId: "gardens",
        messageId: "m2",
        role: "user",
        timestamp: Date.now() - 20 * DAY,
        score: 0.5,
        snippet: "Which garden is open on Mondays?",
      },
    ],
  }) as unknown as SessionsSearchResult;

/** The members of an application that the palette and the settings navigation read. */
function createContext(answers: Answers = {}): ApplicationContext {
  const request = async (method: string): Promise<unknown> => {
    switch (method) {
      case "sessions.search":
        return answers.messages?.() ?? messages();
      case "agents.list":
        return {
          defaultId: "main",
          mainKey: "main",
          scope: "per-sender",
          sessionPlacement: {},
          agents: AGENTS,
        };
      case "agent.identity.get":
        return null;
      case "environments.list":
        return { environments: [], profiles: [] };
      case "users.mentionable":
        return {
          users: [
            { profileId: "grace", displayName: "Grace Hopper", online: true },
            { profileId: "alan", displayName: "Alan Turing", online: false },
          ],
          truncated: false,
        };
      case "models.list":
        return (
          answers.catalogs?.() ?? {
            models: [{ provider: "acme", id: "garden-large", name: "Acme Garden Large" }],
          }
        );
      default:
        return answers.catalogs?.() ?? {};
    }
  };
  const client = {
    request,
    recoveryScope: "gallery",
    recoveryScopeReady: true,
    addEventListener: subscribe,
  };
  const { gateway } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      // SAFETY: requests are all that the parts below ask of the client.
      client: client as never,
      phase: answers.phase ?? "connected",
      hello: {
        auth: {
          role: "operator",
          scopes: answers.scopes ?? ["operator.admin"],
          recoveryScope: "gallery",
        },
        features: { methods: ["sessions.search", "sessions.create", "models.list"] },
        server: { version: "2026.12.1", bootId: "gallery" },
      } as never,
      selfUser: { id: "ada", identity: { type: "profile", id: "ada" } } as never,
      assistantAgentId: "main",
      sessionKey: "agent:main:main",
    }),
  );
  Object.assign(gateway, { connectionRevision: 1, setSessionKey: none });
  const agents = createAgentCapability(gateway);
  // SAFETY: a roster as the gateway sends it.
  const roster = {
    defaultId: "main",
    mainKey: "main",
    scope: "per-sender",
    sessionPlacement: {},
    agents: AGENTS,
  } as never;
  Object.assign(agents.state, { agentsList: roster, connected: true, client });
  agents.ensureList = async () => roster;
  const selection = { selectedId: "main", scopeId: "main" };
  // SAFETY: the parts below read only these members.
  return normalizeApplicationContext({
    basePath: "",
    resourceBasePath: "",
    gateway,
    config: createApplicationConfigCapability({ resourceBasePath: "" }),
    agents,
    agentSelection: createAgentSelectionCapability(gateway, agents),
    settingsAgentSelection: { state: selection, set: none, subscribe },
    agentIdentity: createAgentIdentityCapability(gateway),
    sessions: {
      list: async (options?: { archivedFilter?: string }) =>
        options?.archivedFilter === "archived"
          ? found([session("agent:main:old", "Old garden plans", 200 * DAY, { archived: true })])
          : (answers.sessions?.() ?? found(SESSIONS)),
      state: { result: null },
      subscribe,
      createResult: async () => {
        throw new Error("The gateway did not start the session: the disk is full.");
      },
    },
    placementStartup: {
      get: none,
      hasPendingTurn: () => false,
      hasPendingStoredTurn: () => false,
    },
    chatSubmissions: createChatSubmissions(),
    webPush: { snapshot: {}, subscribe },
    runtimeConfig: {
      state: { configSnapshot: null, configSchema: null, configUiHints: {} },
      schemaRead: null,
      ensureLoaded: nothing,
      ensureSchemaLoaded: nothing,
      refreshSchema: nothing,
      subscribe,
    },
    navigateAndWait: nothing,
    preload: nothing,
    navigate: none,
    replace: none,
    lifecycleAbortSignal: new AbortController().signal,
  } as unknown as ApplicationContext);
}

type PictureOfPalette = {
  readonly id: string;
  readonly label: string;
  readonly value?: string;
  readonly mode?: "search" | "compose";
  readonly answers?: Answers;
  readonly mention?: true;
  readonly attach?: true;
  readonly submit?: true;
};

const PALETTES: readonly PictureOfPalette[] = [
  { id: "empty", label: "Nothing typed" },
  { id: "results", label: "Results", value: "garden" },
  { id: "settings", label: "Settings and pages", value: "appearance" },
  {
    id: "searching",
    label: "Searching",
    value: "garden",
    answers: { sessions: forever, messages: forever, catalogs: forever },
  },
  {
    id: "nothing",
    label: "Nothing found",
    value: "zzzz",
    answers: {
      sessions: async () => found([]),
      messages: async () => ({ sessions: [], results: [] }),
    },
  },
  {
    id: "failed",
    label: "Failed",
    value: "garden",
    answers: {
      sessions: () => Promise.reject(new Error("no")),
      messages: () => Promise.reject(new Error("no")),
      catalogs: () => Promise.reject(new Error("no")),
    },
  },
  { id: "offline", label: "Offline", value: "models", answers: { phase: "reconnecting" } },
  { id: "compose", label: "Compose", mode: "compose" },
  {
    id: "compose-text",
    label: "Compose, with a text",
    mode: "compose",
    value: "Water the garden every morning until the roses have taken root.\nThen write a report.",
  },
  { id: "compose-mention", label: "Compose, with a mention", mode: "compose", mention: true },
  { id: "compose-files", label: "Compose, with files", mode: "compose", attach: true },
  {
    id: "compose-error",
    label: "Compose, not allowed",
    answers: { scopes: ["operator.read"] },
    mode: "compose",
    value: "Water the garden",
    submit: true,
  },
];

const image = () =>
  new File(
    [
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#33485c"/><circle cx="230" cy="70" r="30" fill="#e0a458"/></svg>',
    ],
    "garden.svg",
    { type: "image/svg+xml" },
  );
const table = () =>
  new File(["plant,litres\nrose,2\n"], "a plan of the garden.csv", { type: "text/csv" });

/** A palette with an application of its own, opened at once. */
@Component({
  selector: "gallery-palette-picture",
  imports: [CommandPalette],
  template: `
    <openclaw-command-palette
      #palette
      [desktopAvailable]="true"
      [custodianAvailable]="true"
      [onNavigate]="none"
      [onSelectSession]="none"
      [onSlashCommand]="none"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PalettePicture {
  readonly picture = input.required<PictureOfPalette>();
  protected readonly none = none;
  private readonly palette = viewChild.required("palette", { read: ElementRef });

  constructor() {
    afterNextRender(() => {
      const element: unknown = this.palette().nativeElement;
      if (!(element instanceof CommandPaletteElement)) {
        throw new Error("The palette has no element.");
      }
      const { value = "", mode = "search", mention, attach, submit } = this.picture();
      const text = mention ? "Show the plan to @" : value;
      element.openPalette({
        value: text,
        selectionStart: text.length,
        selectionEnd: text.length,
        selectionDirection: "none",
        mode,
        ...(mention && { mentionTrigger: text.length - 1 }),
        ...(attach && { attachmentFiles: [image(), table()] }),
        ...(submit && { submitRequested: true }),
      });
    });
  }
}

/** One look of the settings navigation. */
@Component({
  selector: "gallery-settings-picture",
  imports: [SettingsSidebar],
  template: `
    <app-settings-sidebar
      [presentation]="presentation()"
      [navigation]="navigation"
      [agents]="agents"
      pageTitle="Models"
      [connection]="connection()"
      [saveState]="saveState()"
      [footerStatus]="footerStatus()"
      gatewayVersion="2026.12.1"
    />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
      height: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SettingsPicture {
  readonly presentation = input<SettingsSidebarProps["presentation"]>("sidebar");
  readonly query = input("");
  readonly schema = input<"ready" | "loading" | "failed">("ready");
  readonly connection = input<GatewayStatusProps | null>(null);
  readonly footerStatus = input<GatewayStatusProps | null>(null);
  readonly saveState = input<SaveIndicatorInput>(save());

  private readonly typed = signal<string | null>(null);
  private readonly context = createContext();
  protected readonly navigation = createSettingsSidebar(
    this.schemaContext(),
    computed<SettingsSidebarInput>(() => ({
      activeRouteId: "appearance",
      location: { pathname: "/settings/appearance", search: "", hash: "" },
      canAdmin: true,
      pluginTabs: [],
      activePluginTab: null,
      query: this.typed() ?? this.query(),
    })),
    { navigate: none, setQuery: (query) => this.typed.set(query) },
  );
  protected readonly agents = createSettingsAgentChoice(this.context);

  /** The schema of the configuration, which the search waits for. */
  private schemaContext(): ApplicationContext {
    const { schema } = this;
    const reads = {
      ready: Promise.resolve({ ok: true, value: undefined }),
      loading: forever(),
      failed: Promise.resolve({ ok: false, error: "The gateway did not answer." }),
    };
    const state = { ...this.context.runtimeConfig.state, configSchema: { type: "object" } };
    // SAFETY: a part of the capability, as in createContext.
    const runtimeConfig = {
      ...this.context.runtimeConfig,
      state,
      get schemaRead() {
        return reads[schema()];
      },
    } as unknown as ApplicationContext["runtimeConfig"];
    return { ...this.context, runtimeConfig };
  }
}

function save(change: Partial<SaveIndicatorInput> = {}): SaveIndicatorInput {
  const run = async () => false;
  return {
    status: "idle",
    lastError: null,
    needsApply: false,
    pending: false,
    savedNotice: false,
    saving: false,
    applying: false,
    applyDisabled: false,
    presentationRetired: forever,
    retryBlockedByGateway: false,
    run: { retry: run, save: run, reload: run, refresh: run, apply: run },
    ...change,
  };
}

const REASON =
  "The gateway could not write openclaw.json: permission denied. Give the user of the gateway access to the file.";

/** The command palette (one button for each state) and the navigation of the settings. */
@Component({
  selector: "gallery-palette-settings-nav",
  imports: [
    CommandPaletteLoading,
    GalleryState,
    NgComponentOutlet,
    SettingsPicture,
    SettingsSaveIndicator,
    SettingsSidebarFallback,
  ],
  template: `
    <gallery-state label="Command palette">
      <p class="buttons">
        @for (picture of palettes; track picture.id) {
          <button type="button" [id]="picture.id" (click)="show(picture)">
            {{ picture.label }}
          </button>
        }
        <button type="button" id="stand-in" (click)="stand('')">Its code loads</button>
        <button type="button" id="stand-in-text" (click)="stand('Water the garden\\nand report')">
          … after a text
        </button>
      </p>
      @if (shown(); as shown) {
        <ng-container
          *ngComponentOutlet="palettePicture; inputs: shown.inputs; injector: shown.injector"
        />
      }
      @if (loading.active()) {
        <app-command-palette-loading [state]="loading" (dismiss)="loading.clear()" />
      }
    </gallery-state>

    <gallery-state label="Settings: all pages, a search, and a gateway that is away">
      <div class="columns">
        <div class="column"><gallery-settings-picture /></div>
        <div class="column"><gallery-settings-picture query="collapse" /></div>
        <div class="column"><gallery-settings-picture [footerStatus]="offline" /></div>
      </div>
    </gallery-state>
    <gallery-state label="Settings: the search waits, finds nothing, and fails">
      <div class="columns">
        <div class="column short"><gallery-settings-picture query="zzzz" schema="loading" /></div>
        <div class="column short"><gallery-settings-picture query="zzzz" /></div>
        <div class="column short"><gallery-settings-picture query="zzzz" schema="failed" /></div>
      </div>
    </gallery-state>
    <gallery-state label="Settings: the code loads, failed, and loads again">
      <div class="columns">
        <div class="column"><app-settings-sidebar-fallback [sidebarProps]="fallback" /></div>
        <div class="column short">
          <app-settings-sidebar-fallback failed [sidebarProps]="fallback" />
        </div>
        <div class="column short">
          <app-settings-sidebar-fallback failed retrying [sidebarProps]="fallback" />
        </div>
      </div>
    </gallery-state>
    <gallery-state label="Settings in a native app: the list">
      <div class="phone">
        <gallery-settings-picture presentation="embed-list" [saveState]="states[6].state" />
      </div>
    </gallery-state>
    <gallery-state label="Settings in a native app: above a page, also offline, and while it loads">
      <gallery-settings-picture presentation="embed-page" />
      <gallery-settings-picture presentation="embed-page" [connection]="offline" />
      <app-settings-sidebar-fallback [sidebarProps]="embedded" />
      <app-settings-sidebar-fallback failed [sidebarProps]="embedded" />
    </gallery-state>

    <gallery-state label="State of the automatic save, below a page">
      <div class="saves">
        @for (item of states; track item.label) {
          <div class="save">
            <p>{{ item.label }}</p>
            <openclaw-settings-save-indicator [state]="item.state" />
          </div>
        }
      </div>
    </gallery-state>
  `,
  styles: `
    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin: 0;
    }

    .columns {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
    }

    .column {
      width: 258px;
      height: 900px;
      overflow: hidden;
      border: 1px dashed var(--border);
    }

    .short {
      height: 320px;
    }

    .phone {
      max-width: 430px;
    }

    .saves {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(360px, 100%), 1fr));
      gap: var(--space-4);
    }

    .save > p {
      margin: 0 0 var(--space-2);
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class PaletteSettingsNavSection {
  private readonly injector = inject(Injector);

  protected readonly palettes = PALETTES;
  protected readonly palettePicture = PalettePicture;
  protected readonly shown = signal<{
    inputs: { picture: PictureOfPalette };
    injector: Injector;
  } | null>(null);

  /** The one of the shell, without a shell. Its context stays away, so that nothing takes over. */
  protected readonly loading = new ShellCommandPaletteOwner(
    { elements: {}, shellNavigation: { chatNavigationOptions: none, navigate: none } },
    { request: none, clear: none, cancel: none, pending: () => false },
  ).loading;

  protected readonly offline: GatewayStatusProps = {
    kind: "offline",
    lastError: "The gateway closed the connection.",
    onRetry: none,
  };
  protected readonly fallback: SettingsSidebarProps = {
    activeRouteId: "model-providers",
    connectionStatus: null,
    canAdmin: true,
    onExit: none,
  };
  protected readonly embedded: SettingsSidebarProps = {
    ...this.fallback,
    presentation: "embed-page",
  };
  protected readonly states = [
    { label: "Saving", state: save({ status: "saving", saving: true }) },
    { label: "Saved", state: save({ savedNotice: true }) },
    { label: "Edits wait", state: save({ pending: true }) },
    { label: "Restart needed", state: save({ needsApply: true }) },
    { label: "Restarting", state: save({ needsApply: true, applying: true }) },
    { label: "Changed elsewhere", state: save({ status: "conflict" }) },
    { label: "Failed", state: save({ status: "error", lastError: REASON }) },
    {
      label: "Failed, trying again",
      state: save({ status: "error", lastError: REASON, saving: true }),
    },
    {
      label: "Failed, for another gateway",
      state: save({ status: "error", lastError: REASON, retryBlockedByGateway: true }),
    },
    { label: "Paused", state: save({ status: "paused", pending: true }) },
    { label: "Not confirmed", state: save({ status: "unconfirmed", lastError: REASON }) },
    { label: "Rejected", state: save({ status: "rejected", lastError: REASON }) },
    { label: "Restored after a reload", state: save({ status: "recovery" }) },
  ] as const;

  protected show(picture: PictureOfPalette): void {
    this.shown.set({
      inputs: { picture },
      injector: Injector.create({
        parent: this.injector,
        providers: [{ provide: APPLICATION_CONTEXT, useValue: createContext(picture.answers) }],
      }),
    });
  }

  protected stand(text: string): void {
    this.loading.begin();
    if (text) {
      this.loading.setMode("compose");
    }
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLTextAreaElement>(".cmd-palette__input");
      if (field && text) {
        field.value = text;
        field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
      }
    });
  }
}
