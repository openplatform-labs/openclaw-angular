import { ChangeDetectionStrategy, Component, inject, signal } from "@angular/core";
import type { CronCompactJob } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { EMPTY_SESSION_MENU_DATA } from "@ui/components/session-menu-data.ts";
import { DialogService } from "../../app/core/dialogs/dialog.service";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { showSessionWorkerStopDialog } from "../../app/pages/chat/session-features/substitutes/session-worker-stop-dialog";
import {
  SessionPlacementChoice,
  type SessionPlacementCatalog,
  type SessionPlacementChoiceOptions,
} from "../../app/pages/sessions/state/operations/placement-choice";
import { showSessionPlacementTargetDialog } from "../../app/pages/sessions/state/operations/placement-picker";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";
import { DialogHost } from "../../app/shared/dialogs/dialog-host";
import { ToastHost } from "../../app/shared/dialogs/toast-host";
import {
  showSessionGroupDefaultsDialog,
  type SessionGroupMenu,
} from "../../app/shared/session-actions";
import { createSessionAppearance } from "../../app/shared/session-actions/menu/session-appearance";
import type { SessionMenuProps } from "../../app/shared/session-actions/menu/session-menu.types";
import { BoundAutomationCards } from "../../app/shared/session-actions/views/bound-automation-cards";
import { SessionPlacementPicker } from "../../app/shared/session-actions/views/placement/session-placement-picker";
import { SessionAppearancePanel } from "../../app/shared/session-actions/views/session-appearance-panel";
import { SessionDialogs } from "../../app/shared/session-actions/views/session-dialogs";
import { SessionGroupMenuPanel } from "../../app/shared/session-actions/views/session-group-menu-panel";
import { SessionMenuPanel } from "../../app/shared/session-actions/views/session-menu-panel";
import { iconFor } from "../../app/shared/ui/icons";
import { SidebarCommunityInvite } from "../../app/shell/sidebar/menus/sidebar-community-invite";
import { GalleryState } from "../gallery-state";

type Picture = Partial<Omit<SessionMenuProps, "session">> & {
  id: string;
  label: string;
  session?: Partial<SessionMenuProps["session"]>;
};

const nothing = () => undefined;
const stop = () => nothing;
const LONG = "Compare the release notes with what the build machines have reported since Monday";
const REASON = "Your role may only read sessions.";
const GROUPS = ["Work", "Research", "Travel", "Home", "Reviews", "Release train", "Archive 2025"];
const COMMUNICATION = { effectiveCommunication: { send: "never", receive: "ask" } } as const;

const MENUS: readonly Picture[] = [
  { id: "one", label: "One session", snoozeAllowed: true, splitAllowed: true },
  {
    id: "phone",
    label: "One session on a phone",
    compact: true,
    snoozeAllowed: true,
  },
  { id: "many", label: "Four sessions", selectionCount: 4, snoozeAllowed: true },
  {
    id: "refused",
    label: "Without permission",
    snoozeAllowed: true,
    actionDisabledReasons: {
      rename: REASON,
      "toggle-pin": REASON,
      "move-to-group": REASON,
      "new-group": REASON,
      "assign-owner": REASON,
      snooze: REASON,
      "set-communication": REASON,
      "toggle-archived": REASON,
      delete: REASON,
    },
  },
  {
    id: "archived",
    label: "Archived",
    session: { archived: true, label: LONG },
  },
  {
    id: "worker",
    label: "On another machine",
    cloudWorkerStopAllowed: true,
    session: { placementAction: "move" },
  },
];

const row = (id: string, displayName: string) => ({
  id: `profile-${id}`,
  displayName,
  avatarMime: null,
  mergedInto: null,
  createdAt: 1,
  updatedAt: 1,
  emails: [],
  githubIdentity: null,
  hasAvatar: false,
});

function pictureOfContext(people: "ready" | "failed"): ApplicationContext {
  const { context } = createCardsContext({
    methods: ["users.list", "sessions.describe"],
    request: (method) => {
      if (method !== "users.list") {
        return new Promise<never>(nothing);
      }
      if (people === "failed") {
        throw new Error("The list of people is not available.");
      }
      return {
        profiles: ["Ada Lovelace", "Grace Hopper", "Katherine Johnson", "Mary Jackson"].map(
          (name) => row(name.toLowerCase().split(" ")[0]!, name),
        ),
      };
    },
  });
  const { client } = context.gateway.snapshot;
  Object.assign(client ?? {}, { gatewayUrl: "ws://gateway.example:18789" });
  // SAFETY: a picture. It has what the menu reads.
  return Object.assign(context, {
    agents: {
      state: {
        agentsList: {
          defaultId: "main",
          mainKey: "main",
          scope: "per-sender",
          agents: [
            { id: "main", name: "Molty" },
            { id: "research", name: "Research" },
          ],
        },
      },
      subscribe: stop,
    },
    agentIdentity: { get: nothing, subscribe: stop, ensure: async () => undefined },
    theme: {
      resolvedMode: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
      subscribe: stop,
    },
    agentSelection: { state: { selectedId: "main", scopeId: "main" }, subscribe: stop },
    sessions: {
      captureConnectionScope: () => ({}),
      isConnectionScopeCurrent: () => true,
      subscribe: stop,
    },
  }) as unknown as ApplicationContext;
}

const CATALOG: SessionPlacementCatalog = {
  devices: ["MacBook Pro", "Mac mini", "Studio", "Old laptop", "Lab machine"].map(
    (label, index) => ({
      deviceId: label,
      label,
      facts: index === 3 ? ["Offline"] : ["macOS", "Two sessions"],
      selectable: index !== 3,
      ...(index === 3 && { disabledReason: "Offline since yesterday" }),
      listedFirst: index === 0,
    }),
  ),
  profiles: [
    {
      id: "aws",
      providerId: "aws",
      operatingSystems: [
        { id: "linux", label: "Linux", default: true },
        { id: "windows", label: "Windows" },
      ],
      machines: [
        { id: "small", label: "Small", cpu: 4, memoryGb: 8, default: true },
        { id: "large", label: "Large", cpu: 32, memoryGb: 64 },
      ],
    },
    { id: "hetzner", providerId: "hetzner" },
  ],
};

function choice(options: Partial<SessionPlacementChoiceOptions>, select?: string) {
  const model = new SessionPlacementChoice(
    {
      mode: "move",
      sessionLabel: "Weekly report",
      activeRun: false,
      source: { label: "MacBook Pro", target: { kind: "device", deviceId: "MacBook Pro" } },
      loadCatalog: async () => CATALOG,
      ...options,
    },
    nothing,
  );
  if (select) {
    setTimeout(() => model.select(select), 50);
  }
  return model;
}

const job = (id: string, schedule: CronCompactJob["schedule"]): CronCompactJob => ({
  id,
  name: id,
  enabled: true,
  updatedAtMs: 1,
  nextRunAt: null,
  nextRunAtMs: null,
  scheduleKind: schedule?.kind ?? "every",
  schedule,
  lastRunAt: null,
  lastRunAtMs: null,
  lastRunStatus: null,
  lastRunError: null,
});

/** The menus of sessions and groups, their dialogs, and the parts that also stand in a page. */
@Component({
  selector: "gallery-session-menus",
  imports: [
    BoundAutomationCards,
    DialogHost,
    GalleryState,
    SessionAppearancePanel,
    SessionGroupMenuPanel,
    SessionMenuPanel,
    SessionPlacementPicker,
    SidebarCommunityInvite,
    ToastHost,
  ],
  providers: [
    {
      provide: APPLICATION_CONTEXT,
      useFactory: () =>
        pictureOfContext(location.hash === "#people-failed" ? "failed" : "ready"),
    },
  ],
  template: `
    <gallery-state label="Session menu">
      <div class="row">
        @for (menu of menus; track menu.id) {
          <button type="button" [id]="'menu-' + menu.id" (click)="open($event, menu)">
            {{ menu.label }}
          </button>
        }
        <button type="button" id="group-menu" (click)="openGroup($event)">Group</button>
      </div>
    </gallery-state>

    <gallery-state label="Dialogs">
      <div class="row">
        <button type="button" id="defaults-git" (click)="defaults('git')">Group defaults</button>
        <button type="button" id="defaults-failed" (click)="defaults('failed')">
          Group defaults, no answer
        </button>
        <button type="button" id="move" (click)="move('move')">Move</button>
        <button type="button" id="restart" (click)="move('restart')">Restart</button>
        <button type="button" id="move-loading" (click)="move('loading')">Move, loading</button>
        <button type="button" id="move-failed" (click)="move('failed')">Move, failed</button>
        <button type="button" id="stop-worker" (click)="stopWorker()">Stop a machine</button>
      </div>
    </gallery-state>

    <gallery-state label="Destination, on a page of its own">
      <div class="pages">
        <openclaw-session-placement-picker inline [choice]="ready" />
        <openclaw-session-placement-picker inline [choice]="running" />
      </div>
    </gallery-state>

    <gallery-state label="Automations that stop with a session">
      <div class="cards">
        <app-bound-automation-cards [jobs]="jobs" [total]="5" />
      </div>
    </gallery-state>

    <gallery-state label="Invitation in the sidebar">
      <div class="sidebar-width"><app-sidebar-community-invite /></div>
    </gallery-state>

    <gallery-state label="Appearance, on a page of its own">
      <div class="phone">
        <app-session-appearance-panel layout="page" [picker]="appearance" />
      </div>
    </gallery-state>

    <p id="outcome" role="status">{{ outcome() }}</p>
    <openclaw-session-menu [props]="sessionMenu()" />
    <openclaw-session-group-menu [menu]="groupMenu()" />
    <openclaw-dialog-host />
    <openclaw-toast-host />
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .pages {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(340px, 100%), 1fr));
      gap: var(--space-4);
      align-items: start;
    }

    .cards {
      max-width: 400px;
    }

    .sidebar-width {
      max-width: 286px;
    }

    .phone {
      max-width: 400px;
      height: 720px;
      overflow-y: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SessionMenusSection {
  protected readonly menus = MENUS;
  protected readonly sessionMenu = signal<SessionMenuProps | null>(null);
  protected readonly groupMenu = signal<SessionGroupMenu | null>(null);
  protected readonly outcome = signal("");
  protected readonly ready = choice({}, "cloud:aws");
  protected readonly running = choice({ activeRun: true, gatewayDisabledReason: REASON });
  protected readonly jobs = [
    job("Morning summary", { kind: "cron", expr: "0 8 * * 1-5" }),
    job(LONG, { kind: "every", everyMs: 3_600_000 }),
  ];
  private readonly icon = signal<string | null>("🚀");
  private readonly color = signal<string | null>("blue");
  protected readonly appearance = createSessionAppearance(
    () => ({
      actionDisabledReasons: {},
      session: { icon: this.icon(), color: this.color(), label: LONG },
    }),
    { actionDisabled: () => false, runAction: (action) => this.apply(action) },
  );

  constructor() {
    inject(SessionDialogs);
    inject(DialogService);
  }

  protected open(event: Event, { id: _id, label: _label, session, ...props }: Picture): void {
    const trigger = event.currentTarget as HTMLElement;
    const { left, bottom } = trigger.getBoundingClientRect();
    this.sessionMenu.set({
      actionDisabledReasons: {},
      anchor: { x: left, y: bottom + 4 },
      archiveAllowed: true,
      cloudWorkerStopAllowed: false,
      compact: false,
      copyMarkdownAllowed: true,
      currentOwner: { type: "human", id: "profile-ada" },
      deleteAllowed: true,
      disabled: false,
      forkDisabled: false,
      forkFromLastCompleted: false,
      groups: GROUPS,
      navigationAllowed: true,
      nestedSession: null,
      pluginActions: [],
      selectionCount: 1,
      snoozeAllowed: false,
      splitAllowed: false,
      trigger,
      work: null,
      onAction: (action) => this.outcome.set(action.kind),
      onClose: () => this.sessionMenu.set(null),
      ...props,
      session: {
        ...EMPTY_SESSION_MENU_DATA,
        ...COMMUNICATION,
        label: "Weekly report",
        sessionId: "session-1",
        category: "Work",
        ...session,
      },
    });
  }

  protected openGroup(event: Event): void {
    const trigger = event.currentTarget as HTMLElement;
    const { left, bottom } = trigger.getBoundingClientRect();
    this.groupMenu.set({
      anchor: { x: left, y: bottom + 4 },
      trigger,
      group: "Work",
      label: "Actions for Work",
      entries: [
        { id: "group-defaults", label: "New session defaults", icon: iconFor("settings") },
        { id: "rename-group", label: "Rename group", icon: iconFor("edit"), disabled: true },
        { kind: "separator", id: "separator" },
        {
          id: "delete-group",
          label: "Delete group",
          icon: iconFor("trash"),
          variant: "danger",
        },
      ],
      select: (id) => {
        this.groupMenu.set(null);
        this.outcome.set(id);
      },
      close: () => this.groupMenu.set(null),
    });
  }

  protected defaults(repository: "git" | "failed"): void {
    void showSessionGroupDefaultsDialog({
      group: "Work",
      defaults: { cwd: "/Users/ada/projects/openclaw", worktree: false },
      listDirectory: async () => ({
        path: "/Users/ada/projects",
        parent: "/Users/ada",
        home: "/Users/ada",
        entries: ["openclaw", "website", "notes", ".cache", LONG].map((name) => ({
          name,
          path: `/Users/ada/projects/${name}`,
          ...(name.startsWith(".") && { hidden: true }),
        })),
      }),
      inspectRepository: async () => {
        if (repository === "failed") {
          throw new Error("The Gateway did not answer.");
        }
        return "git";
      },
      submit: async () => "The Gateway did not save the defaults.",
    });
  }

  protected move(state: "move" | "restart" | "loading" | "failed"): void {
    void showSessionPlacementTargetDialog({
      mode: state === "restart" ? "restart" : "move",
      sessionLabel: state === "restart" ? LONG : "Weekly report",
      activeRun: false,
      source: { label: "MacBook Pro", target: { kind: "device", deviceId: "MacBook Pro" } },
      loadCatalog: () => {
        if (state === "loading") {
          return new Promise(nothing);
        }
        return state === "failed"
          ? Promise.reject(new Error("The list of machines is not available."))
          : Promise.resolve(CATALOG);
      },
    }).then((target) => this.outcome.set(target?.kind ?? "cancelled"));
  }

  protected stopWorker(): void {
    void showSessionWorkerStopDialog({
      description: "The machine stops, and the work that was not saved there is lost.",
      confirm: () => new Promise<"close" | "retry">(nothing),
    });
  }

  private apply(action: Parameters<SessionMenuProps["onAction"]>[0]): void {
    if (action.kind === "set-icon") {
      this.icon.set(action.icon);
    } else if (action.kind === "set-color") {
      this.color.set(action.color);
    }
  }
}
