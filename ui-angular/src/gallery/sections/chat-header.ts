import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  runInInjectionContext,
  signal,
  type Signal,
} from "@angular/core";
import type { GatewaySessionRow, SessionBranch } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { sessionMenuDataFromRow } from "@ui/components/session-menu-data.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { openSlot } from "@ui/pages/chat/sidebar-layout.ts";
import type { PaneMobileHost } from "../../app/chat/contracts/pane-panels";
import {
  ChatBranchActions,
  ChatDashboardMenu,
  ChatPaneHeader,
  ChatPaneMobileHeader,
  ChatPanePlacement,
  type ChatPaneHeaderProps,
  ChatSessionVersionsMobile,
  ChatThreadMenu,
  ContinueInTerminalDialog,
} from "../../app/chat/header/menu";
import {
  ChatSessionSharing,
  ChatSessionSharingOptions,
  createChatSessionSharingMobileAdapter,
} from "../../app/chat/header/sharing";
import {
  ChatSessionAccessMobile,
  ChatSessionSharingMobile,
} from "../../app/chat/header/sharing/chat-session-sharing-mobile";
import { PaneViewOutlet } from "../../app/chat/side-panel/region/pane-view-outlet";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import type {
  SessionMenu,
  SessionMenuModel,
} from "../../app/pages/chat/session-features/session-menu";
import type { PreparedChatSessionSharing } from "../../app/pages/chat/session-features/substitutes/session-sharing-shared";
import { DialogHost } from "../../app/shared/dialogs/dialog-host";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";
import { GalleryState } from "../gallery-state";

const nothing = () => undefined;
const stop = () => nothing;
const done = async () => ({ status: "success" as const });
const LONG = "Compare the release notes with what the build machines have reported since Monday";
const REASON = "Your role may only read sessions.";

const person = (id: string, label: string) => ({
  type: "human" as const,
  id,
  label,
  identity: { type: "profile" as const, id },
});
const ADA = person("ada", "Ada Lovelace");
const PEOPLE = [
  ADA,
  person("grace", "Grace Hopper"),
  person("katherine", "Katherine Johnson, who has a very long name for such a narrow panel"),
  person("mary", "Mary Jackson"),
];

const row = (patch: Partial<GatewaySessionRow> = {}): GatewaySessionRow => ({
  key: "agent:main:release",
  sessionId: "session-1",
  kind: "direct",
  updatedAt: 1,
  visibility: "shared",
  sharingRole: "owner",
  ...patch,
});
const STARTED = Date.now() - 2 * 60 * 60 * 1000;
const placement = {
  state: "active",
  generation: 1,
  createdAtMs: STARTED,
  updatedAtMs: STARTED,
  stateChangedAtMs: STARTED,
  environmentId: "worker-4f2a91c7",
  activeOwnerEpoch: 1,
  workerBundleHash: "a",
  workspaceBaseManifestRef: "base",
  remoteWorkspaceDir: "/workspace",
} as const;
const onDevice = (status: "available" | "offline") =>
  row({ placement: { ...placement, runner: { kind: "device", deviceId: "mini", status } } });

const BRANCHES: readonly SessionBranch[] = [
  { leafEntryId: "now", headline: "Draft of the release notes", messageCount: 14, active: true },
  { leafEntryId: "before", headline: LONG, messageCount: 6, active: false },
  { leafEntryId: "first", headline: "", messageCount: 1, active: false },
];

function sharing(
  visibility: GatewaySessionRow["visibility"],
  patch: Partial<PreparedChatSessionSharing> & { readonly published?: boolean } = {},
): PreparedChatSessionSharing {
  const { published, ...rest } = patch;
  return {
    session: row({ visibility, owner: { actor: ADA } }),
    state: {
      loading: false,
      publicUrl: published ? "https://openclaw.example/chat/main/release-notes-8c41" : undefined,
      result: {
        sessionKey: "agent:main:release",
        role: "owner",
        owner: ADA,
        members: [],
        identities: PEOPLE,
        allowedVisibilities: ["shared", "read-only", "suggest", "draft"],
        permissions: PEOPLE.slice(1).map(({ id }, index) => ({
          identityId: id,
          level: index === 1 ? ("send" as const) : ("read" as const),
          options: index === 2 ? (["read"] as const).slice() : ["read", "send"],
        })),
        publicShare: published ? { token: "synthetic", createdAt: 1 } : undefined,
      },
    },
    ownerViewing: true,
    onOpen: nothing,
    onVisibilityChange: done,
    onMemberChange: done,
    onPublicShareChange: done,
    onCopyPublicLink: done,
    ...rest,
  };
}

function sessionMenu(patch: Partial<SessionMenuModel> = {}): SessionMenu {
  const options = signal([
    ["reasoning", "Reasoning", true],
    ["tool-calls", "Tool calls", true],
    ["commentary", "Keep commentary", false],
    ["speech-bubbles", "Speech bubbles", false],
  ] as [string, string, boolean][]);
  return {
    model: signal({
      session: sessionMenuDataFromRow(row({ category: "Work" }), {
        label: "Release notes",
        pinned: false,
        pinnable: true,
      }),
      blockReasons: {},
      worktreePath: "/Users/ada/openclaw",
      copyMarkdownAllowed: true,
      splitAllowed: true,
      archiveAllowed: true,
      archiveShortcut: true,
      deleteAllowed: true,
      forkDisabled: false,
      forkFromLastCompleted: false,
      mainKey: "main",
      groups: ["Work", "Research", "Travel", "Home", "Reviews", "Train", "Archive", "Notes"],
      currentOwner: null,
      extraActions: [],
      ...patch,
    }),
    viewOptions: computed(() =>
      options().map(([id, label, checked]) => ({
        id,
        label,
        checked,
        disabledReason: undefined,
        toggle: () =>
          options.update((all) =>
            all.map((option) => (option[0] === id ? [id, label, !checked] : option)),
          ),
      })),
    ),
    preferencesBrowserOnly: signal(false),
    owners: signal(undefined),
    opened: nothing,
    run: nothing,
  };
}

const panel = (id: string, label: string, icon: "terminal" | "globe") => ({
  id,
  label,
  icon,
  shortcut: id === "terminal" ? KEYBOARD_SHORTCUT_COMBOS.terminalPanel : undefined,
  onActivate: nothing,
});

function props(patch: Partial<ChatPaneHeaderProps> = {}): ChatPaneHeaderProps {
  return {
    paneId: "pane",
    presented: true,
    narrow: false,
    mergedChrome: false,
    title: "Release notes",
    session: row(),
    catalog: false,
    editing: false,
    renameValue: "Release notes",
    workspaceRoot: "/Users/ada/openclaw",
    workspaceLabel: "openclaw",
    workspaceIcon: null,
    parentSession: null,
    branch: "feature/release-notes",
    branches: BRANCHES,
    branchSwitchDisabledReason: null,
    platform: "darwin",
    canReveal: true,
    copiedAction: null,
    sidebarLayout: { columns: [], open: false },
    panelMenuActions: [
      panel("terminal", "Terminal", "terminal"),
      panel("browser", "Browser", "globe"),
    ],
    sessionMenu: sessionMenu(),
    onToggleSidePanel: nothing,
    onSplitDown: nothing,
    onSplitRight: nothing,
    onBeginRename: nothing,
    onRenameInput: nothing,
    onCommitRename: nothing,
    onCancelRename: nothing,
    onMenuOpenChange: nothing,
    onMenuAction: nothing,
    onOpenParentSession: nothing,
    onOpenAgentSettings: nothing,
    onBranchSelect: nothing,
    ...patch,
  };
}

const activity = { basePath: "", navigate: nothing };
const HEADERS: readonly (readonly [string, Partial<ChatPaneHeaderProps>])[] = [
  ["Plain", {}],
  [
    "Shared with people, panels open",
    {
      showOwnerChip: true,
      session: row({
        createdActor: ADA,
        owner: { actor: ADA },
        participants: PEOPLE.slice(1).map(({ identity, label }) => ({ identity, label })),
        participantCount: 6,
      }),
      personActivity: activity,
      sharingControl: sharing("read-only"),
      sidebarLayout: openSlot({ columns: [] }, "detail"),
      presence: {
        staticUsers: PEOPLE.slice(0, 3).map(({ id, label }) => ({
          id,
          name: label,
          watchedSessions: [],
        })),
        totalCount: 5,
      },
    },
  ],
  ["Before the sharing is known", { sharingPlaceholder: "public" }],
  [
    "Long title below its parent, with subagents and a computer",
    {
      title: LONG,
      parentSession: { key: "agent:main:parent", title: "Preparations for the spring release" },
      runningSubagentCount: 3,
      placementControl: { session: onDevice("available") },
      onClosePane: nothing,
    },
  ],
  ["Renaming", { editing: true }],
  [
    "Disconnected",
    { gatewayStatus: { kind: "offline", queuedCount: 2, onRetry: nothing }, actionsDisabled: true },
  ],
  ["Restoring", { gatewayStatus: { kind: "restoring" } }],
  ["Incognito, title not loaded yet", { incognito: true, titlePending: true }],
  ["Offline device", { session: onDevice("offline"), readMachineName: async () => "Mac mini" }],
  ["Catalog, read only", { catalog: true, session: undefined, sessionMenu: undefined }],
  ["Agent", { agent: { id: "writer", name: "Writer" } }],
  ["Subagent that runs", { runAction: { target: "run", onAbort: nothing } }],
  [
    "Copied, conversation hidden",
    { copiedAction: "copy-path", conversationVisible: false, onToggleConversation: nothing },
  ],
];

const NARROW: readonly (readonly [string, Partial<ChatPaneHeaderProps>])[] = [
  ["Narrow pane", { narrow: true, runningSubagentCount: 2, onClosePane: nothing }],
  [
    "Narrow, in place of the header of the shell",
    { narrow: true, mergedChrome: true, title: LONG },
  ],
  [
    "The same, disconnected",
    {
      narrow: true,
      mergedChrome: true,
      gatewayStatus: { kind: "offline", queuedCount: 2, onRetry: nothing },
    },
  ],
];

const PHONES: readonly (readonly [string, Partial<ChatPaneHeaderProps>])[] = [
  ["Phone", {}],
  [
    "Phone, long title and public",
    { title: LONG, publicAccessIndicator: sharing("shared", { published: true }) },
  ],
  ["Phone, dashboard and incognito", { onOpenDashboard: nothing, incognito: true }],
  ["Phone, disconnected", { gatewayStatus: { kind: "offline", queuedCount: 2, onRetry: nothing } }],
  ["Phone, title not loaded yet", { titlePending: true }],
  ["Phone, agent", { agent: { id: "writer", name: "Writer" } }],
];

/** The phone header above a sheet that only shows the open page. */
@Component({
  selector: "gallery-phone-header",
  imports: [ChatPaneHeader, PaneViewOutlet],
  template: `
    <app-chat-pane-header [props]="shown()" />
    @if (host().open && host().destination.page; as page) {
      <div class="sheet">
        <div class="sheet-title">
          @if (host().destination.backTo) {
            <button type="button" (click)="host().back()">Back</button>
          }
          <strong>{{ page.title }}</strong>
          <ng-container [appPaneView]="page.actionsView" />
        </div>
        <ng-container [appPaneView]="page.view" />
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      max-width: 400px;
    }

    .sheet {
      padding: var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
    }

    .sheet-title {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin-bottom: var(--space-3);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PhoneHeader {
  readonly header = input.required<Partial<ChatPaneHeaderProps>>();
  protected readonly host = signal<PaneMobileHost>({
    scopeKey: "gallery",
    open: false,
    exiting: false,
    suspended: false,
    mode: "dock",
    height: undefined,
    reservedHeight: 0,
    destination: { area: "panels" },
    detailsMount: null,
    setDetailsMount: nothing,
    navigate: (destination) => this.host.update((host) => ({ ...host, open: true, destination })),
    reveal: nothing,
    close: () => this.host.update((host) => ({ ...host, open: false })),
    back: () =>
      this.host.update((host) => ({
        ...host,
        destination: host.destination.backTo ?? { area: "panels" },
      })),
    toggleExpanded: nothing,
    resize: nothing,
    keyboardVisible: false,
    onComposerEditingChange: nothing,
  });
  protected readonly shown = computed(() =>
    props({
      narrow: true,
      mergedChrome: true,
      mobileSharing: sharing("read-only"),
      ...this.header(),
      detailsControl: { mobileHost: this.host() },
    }),
  );
}

/** Every part of the header of a chat pane. */
@Component({
  selector: "gallery-chat-header",
  imports: [
    ChatBranchActions,
    ChatDashboardMenu,
    ChatPaneHeader,
    ChatPaneMobileHeader,
    ChatPanePlacement,
    ChatSessionAccessMobile,
    ChatSessionSharing,
    ChatSessionSharingMobile,
    ChatSessionSharingOptions,
    ChatSessionVersionsMobile,
    ChatThreadMenu,
    ContinueInTerminalDialog,
    DialogHost,
    GalleryState,
    PhoneHeader,
  ],
  providers: [
    {
      provide: APPLICATION_CONTEXT,
      useFactory: () => {
        const { context } = createCardsContext({
          methods: ["users.list", "sessions.describe"],
          request: () => new Promise<never>(nothing),
        });
        // SAFETY: a picture. It has what the menu reads.
        return Object.assign(context, {
          agents: { state: { agentsList: { defaultId: "main", agents: [] } }, subscribe: stop },
          sessions: { captureConnectionScope: () => null, subscribe: stop },
          agentIdentity: { get: nothing, subscribe: stop, ensure: async () => undefined },
          agentSelection: { state: { selectedId: "main", scopeId: "main" }, subscribe: stop },
        }) as unknown as ApplicationContext;
      },
    },
  ],
  template: `
    <div class="wide">
      @for (header of headers; track header[0]) {
        <gallery-state [label]="header[0]">
          <div class="pane"><app-chat-pane-header [props]="header[1]" /></div>
        </gallery-state>
      }
    </div>
    <div class="columns">
      @for (header of narrow; track header[0]) {
        <gallery-state [label]="header[0]">
          <div class="pane phone"><app-chat-pane-header [props]="header[1]" /></div>
        </gallery-state>
      }
      @for (phone of phones; track phone[0]) {
        <gallery-state [label]="phone[0]"
          ><gallery-phone-header [header]="phone[1]"
        /></gallery-state>
      }
      <gallery-state label="Phone, a new session">
        <div class="phone"><app-chat-pane-mobile-header title="New session" /></div>
      </gallery-state>
    </div>

    <gallery-state label="Sharing">
      <div class="row">
        @for (control of controls; track $index) {
          <app-chat-session-sharing [id]="'sharing-' + $index" [sharing]="control" />
        }
      </div>
    </gallery-state>
    <div class="columns">
      @for (page of sharingPages; track page.label) {
        <gallery-state [label]="'Sharing page, ' + page.label">
          <app-chat-session-sharing-mobile class="phone" [sharing]="page.adapter.sharing()" />
        </gallery-state>
      }
      <gallery-state label="Access page">
        <app-chat-session-access-mobile
          class="phone"
          [access]="sharingPages[0]!.adapter.access()"
        />
        <div class="phone gap">
          <app-chat-session-sharing-options visibility="suggest" [publicShare]="false" />
          <app-chat-session-sharing-options visibility="shared" [publicShare]="true" />
          <app-chat-session-sharing-options
            visibility="shared"
            [publicShare]="false"
            openDisabledReason="Not connected"
          />
        </div>
      </gallery-state>
      @for (page of versions; track page.scopeKey) {
        <gallery-state [label]="'Versions, ' + page.scopeKey">
          <div class="phone"><app-chat-session-versions-mobile [versions]="page" /></div>
        </gallery-state>
      }
    </div>

    <gallery-state label="Computers">
      <div class="row">
        @for (item of placements; track $index) {
          <app-chat-pane-placement [id]="'placement-' + $index" [placement]="item" />
        }
      </div>
    </gallery-state>
    <gallery-state label="Branch without a pull request">
      <div class="row">
        <div class="chat-details">
          <app-chat-branch-actions
            id="branch"
            branchName="feature/release-notes"
            status="rate-limited"
            [branch]="branch"
            [presented]="true"
            [dismiss]="hide"
          />
        </div>
        <app-chat-dashboard-menu id="dashboard" [props]="dashboard" />
        <button type="button" class="btn" id="terminal" (click)="terminal.set(true)">
          Terminal
        </button>
        <button type="button" class="btn" id="message" (click)="message.set(true)">
          Message menu
        </button>
      </div>
    </gallery-state>
    @if (message()) {
      <app-chat-thread-menu [request]="messageMenu" />
    }
    @if (terminal()) {
      <app-continue-in-terminal-dialog
        command="openclaw attach --session agent:main:release --handoff synthetic-code"
        (dismiss)="terminal.set(false)"
      />
    }
    <openclaw-dialog-host />
  `,
  styles: `
    .pane {
      container-type: inline-size;
      border: 1px solid var(--border);
      background: var(--bg);
    }

    .phone {
      max-width: 400px;
    }

    .gap {
      display: grid;
      gap: var(--space-2);
      margin-top: var(--space-4);
    }

    .columns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(360px, 100%), 1fr));
      gap: 0 var(--space-4);
      align-items: start;
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ChatHeaderSection {
  private readonly injector = inject(Injector);
  protected readonly headers = HEADERS.map(([label, patch]) => [label, props(patch)] as const);
  protected readonly narrow = NARROW.map(([label, patch]) => [label, props(patch)] as const);
  protected readonly phones = PHONES;
  protected readonly controls = [
    sharing("shared"),
    sharing("read-only", { published: true }),
    sharing("suggest", { visibilityDisabledReason: REASON, publicShareDisabledReason: REASON }),
    sharing("draft", { state: { loading: false, read: new Promise(nothing) } }),
    sharing("read-only", { state: { loading: false, read: new Promise(nothing) } }),
    { ...sharing("draft"), session: row({ visibility: "draft", sharingRole: "member" }) },
  ];
  protected readonly sharingPages = [
    ["people", sharing("read-only", { published: true })],
    ["shared with everyone", sharing("shared")],
    ["loading", sharing("suggest", { state: { loading: false, read: new Promise(nothing) } })],
    [
      "refused",
      sharing("read-only", {
        openDisabledReason: REASON,
        state: { ...sharing("read-only").state!, error: "The gateway did not answer." },
      }),
    ],
  ].map(([label, source]) => ({
    label: label as string,
    adapter: this.adapter(source as PreparedChatSessionSharing),
  }));
  protected readonly versions = [
    { scopeKey: "ready", branches: BRANCHES, query: { status: "ready" as const } },
    { scopeKey: "loading", branches: [], query: { status: "loading" as const } },
    { scopeKey: "none", branches: [], query: { status: "ready" as const } },
    {
      scopeKey: "failed",
      branches: [],
      query: { status: "error" as const, message: "The gateway did not answer." },
      onRetry: nothing,
    },
  ].map((page) => ({ ...page, branchSwitchDisabledReason: null, onBranchSelect: nothing }));
  protected readonly placements = [
    { session: row({ placement }), onPlacementMove: nothing, onPlacementReclaim: nothing },
    {
      session: onDevice("offline"),
      onPlacementMove: nothing,
      placementReclaimDisabledReason: "Reconnect the device to stop and sync its workspace.",
    },
    { session: row({ placement: { ...placement, workspaceResultReconciling: true } }) },
  ];
  protected readonly branch = {
    owner: "openclaw",
    repo: "openclaw",
    branch: "feature/release-notes",
    createUrl: "https://example.test/compare",
  };
  protected readonly dashboard = props({
    layoutMenuActions: [
      { id: "dashboard-default", icon: "check", label: "Open by default", onActivate: nothing },
    ],
  });
  protected readonly terminal = signal(false);
  protected readonly message = signal(false);
  protected readonly messageMenu = {
    ariaLabel: "Actions of the message",
    parent: document.body,
    x: 40,
    y: 120,
    actions: [
      { label: "Reply", onClick: nothing },
      { label: "Copy as markdown", onClick: nothing },
      { label: "Fork from here", tooltip: "Starts a copy of the session here", onClick: nothing },
      { label: "Rewind to here", disabled: true, onClick: nothing },
    ],
  };
  protected readonly hide = nothing;

  private adapter(source: PreparedChatSessionSharing) {
    const read: Signal<PreparedChatSessionSharing> = signal(source);
    return runInInjectionContext(this.injector, () =>
      createChatSessionSharingMobileAdapter(read, {
        onOpenSharing: nothing,
        onOpenAccess: nothing,
        onApplied: nothing,
        accessTarget: nothing,
      }),
    );
  }
}
