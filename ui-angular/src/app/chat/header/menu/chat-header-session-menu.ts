import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { IconName } from "@ui/components/icon-data.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { HeaderMenuAction } from "@ui/pages/chat/chat-pane-session-menu-contract.ts";
import type { SessionMenu as ChatSessionMenu } from "../../../pages/chat/session-features/session-menu";
import { canManageChatSessionSharing } from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../../shared/floating/menu";
import type { MenuItem } from "../../../shared/floating/menu-types";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { createChatSessionMenu } from "../../../shared/session-actions/adapters/chat-session-menu";
import { drawSessionMenu } from "../../../shared/session-actions/menu/draw-session-menu";
import { backRow, separator } from "../../../shared/session-actions/menu/session-menu-entries";
import type {
  SessionMenuEntry,
  SessionMenuItem,
} from "../../../shared/session-actions/menu/session-menu.types";
import { SessionDialogs } from "../../../shared/session-actions/views/session-dialogs";
import { SESSION_MENU_VIEWS } from "../../../shared/session-actions/views/session-menu-views";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { afterRender } from "../../side-panel/viewers/after-render";
import {
  type ChatQuickAction,
  chatQuickActionEntries,
  type HeaderMenuSessionAction,
} from "../../tools/rich-cards/quick-action";
import { createChatSessionSharingMenu } from "../sharing/chat-session-sharing-menu";
import { BoardWidgetMenuHeading, boardWidgetMenuEntries } from "./board-widget-menu";
import { chatPaneLayoutModel } from "./layout-model";
import type { ChatPaneHeaderProps } from "./pane-header.types";
import { ChatPaneLayoutHeaderActions } from "./panel-header-actions";
import {
  createSessionMenuPages,
  type HeaderSessionMenuMobileHost,
  plainLabel,
  SessionActionsLabel,
} from "./session-menu-pages";
import { HeaderMenuNote, type HeaderMenuVersions, versionMenuEntries } from "./versions-menu";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerSessionMenuEnglish);

/** What the phone layout adds to the session menu. */
export type HeaderSessionMenuPhone = {
  readonly host: HeaderSessionMenuMobileHost;
  /** A page of the menu is open in the sheet. */
  readonly pageOpen: boolean;
  /** There is no room for the buttons beside the menu. */
  readonly compact: boolean;
  /** False while the gateway is away: the session cannot be changed then. */
  readonly commands: boolean;
  readonly onPanels: () => void;
  readonly onMove: () => void;
  readonly onMachine?: () => void;
  readonly onSharing?: () => void;
};

/** The element, as `openclaw-chat-header-session-menu` offers it to the native apps. */
export type ChatHeaderSessionMenuElement = HTMLElement & {
  readonly updateComplete: Promise<unknown>;
  openMenu(): boolean;
  readTrigger(): HTMLElement | undefined;
};

type OwnPage = "sharing" | "view" | "versions";
const isOwnPage = (page: string): page is OwnPage =>
  page === "sharing" || page === "view" || page === "versions";
const isItem = (entry: MenuEntry): entry is MenuItem =>
  entry.kind === undefined || entry.kind === "item";

/** On a phone these are the header itself, a page of the sheet or part of another row. */
const HIDDEN_ON_PHONE = new Set([
  "open-command-palette",
  "compact:open-view",
  "compact:open-sharing",
  "compact:open-advanced",
  "copy-session-link",
]);
const FIRST_ON_PHONE = [
  "toggle-pin",
  "rename",
  "toggle-unread",
  "compact:open-assign-owner",
  "compact:open-group",
  "toggle-archived",
];
const PHONE_COPIES = [
  ["copy-session-preview-link", "sessionsView.mobileCopyPreviewLink"],
  ["copy-session-id", "sessionsView.mobileCopySessionId"],
  ["copy-markdown", "sessionsView.mobileCopyMarkdown"],
] as const;

/**
 * The menu of the session in the header of a pane. The rows about the session, their reasons and
 * their submenus are those of every session menu; the header puts its own between them. Source:
 * ui/src/pages/chat/components/chat-header-session-menu{,-content,-mobile}.tsx.
 */
@Component({
  selector: "openclaw-chat-header-session-menu",
  imports: [IconButton, Menu, MenuTrigger],
  template: `
    <button
      #trigger
      appIconButton
      class="chat-header-session-menu__trigger"
      [size]="28"
      [icon]="icon"
      [label]="label()"
      [tooltip]="false"
      [appMenuTrigger]="view"
    ></button>
    <app-menu
      #view
      transient
      class="session-menu chat-header-session-menu"
      [class.session-menu--compact]="compact()"
      [class.chat-header-session-menu--compact]="compact()"
      [class.chat-header-session-menu--mobile]="phoneMenu() !== undefined"
      [class.chat-header-session-menu--compact-sharing]="compact() && menu.page() === 'sharing'"
      panelClass="session-menu__panel chat-header-session-menu__panel"
      placement="bottom-end"
      [label]="label()"
      [items]="items"
      [escape]="menu.escape"
      (beforeShow)="opened()"
      (openChange)="shown.set($event)"
      (itemSelect)="select($event)"
    />
  `,
  styleUrls: [
    "../../../shared/session-actions/views/session-menu.css",
    "./styles/session-menu.css",
  ],
  // Reaches the submenus, which app-menu draws.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatHeaderSessionMenu {
  readonly header = input.required<ChatPaneHeaderProps>();
  /** Set in the phone layout. */
  readonly phone = input<HeaderSessionMenuPhone>();

  protected readonly icon = iconFor("moreHorizontal");
  private readonly view = viewChild.required(Menu);
  private readonly trigger = viewChild.required("trigger", { read: ElementRef });
  protected readonly shown = signal(false);
  private readonly anchor = signal({ x: 0, y: 0 });
  private readonly versionsOpen = signal(false);

  /** Without a session, or without a gateway to change it, the menu only has rows of the pane. */
  private readonly session = computed(() => {
    const available = this.phone()?.commands ?? true;
    return available ? (this.header().sessionMenu?.model() ?? null) : null;
  });
  private readonly board = computed(() =>
    this.session() ? this.header().sessionMenuWidgetMenu : undefined,
  );
  protected readonly phoneMenu = computed(() => (this.board() ? undefined : this.phone()));
  protected readonly compact = computed(
    () => this.phoneMenu() !== undefined || (this.header().narrow && this.session() !== null),
  );
  protected readonly label = computed(() =>
    t("chat.sidebar.sessionMenu", {
      session: this.session()?.session.label ?? this.header().title,
    }),
  );

  /** The menu of the pane, with the actions that the header does itself. */
  private readonly source: ChatSessionMenu = {
    model: this.session,
    viewOptions: computed(() => this.header().sessionMenu?.viewOptions() ?? []),
    preferencesBrowserOnly: computed(
      () => this.header().sessionMenu?.preferencesBrowserOnly() ?? false,
    ),
    owners: computed(() => this.header().sessionMenu?.owners()),
    opened: () => {
      if (untracked(this.session)) {
        untracked(this.header).sessionMenu?.opened();
      }
    },
    run: (action) => this.run(action),
  };
  protected readonly menu = createChatSessionMenu(this.source, {
    anchor: this.anchor,
    trigger: () => this.readTrigger() ?? null,
    compact: this.compact,
    // This component draws these two pages itself, since their rows are no session rows.
    pages: { sharing: () => [], versions: () => [] },
    select: (id) => {
      if (id === "compact:open-sharing") {
        this.openSharing();
        return true;
      }
      return id === "compact:open-versions";
    },
    onClose: () => {},
  });
  private readonly sharing = createChatSessionSharingMenu(() => this.header().mobileSharing);
  private readonly pages = createSessionMenuPages({
    parts: this.menu.parts,
    currentOwner: () => this.session()?.currentOwner ?? null,
    viewRows: () => this.viewRows(),
    closePane: () => {
      const close = this.layoutActions().find(({ id }) => id === "close-pane");
      return close && close.kind !== "status"
        ? {
            id: "layout:close-pane",
            label: close.label,
            icon: iconFor(close.icon),
            disabled: close.disabled,
          }
        : undefined;
    },
    host: () => this.phone()?.host,
    source: () => this.readTrigger(),
    closeMenu: () => this.view().close(),
    select: (id) => {
      if (!this.selectOwn(id)) {
        this.menu.select(id);
      }
    },
  });

  private readonly layout = computed(() => {
    const header = this.header();
    return chatPaneLayoutModel({ ...header, mobile: header.mergedChrome });
  });
  private readonly layoutActions = computed((): readonly ChatQuickAction[] =>
    this.phone()
      ? this.layout().allActions
      : this.layout().actions.filter(({ id }) => id === "close-pane"),
  );
  private readonly versions = computed((): HeaderMenuVersions | undefined => {
    const header = this.header();
    return this.phone() || header.catalog
      ? undefined
      : {
          branches: header.branches,
          disabledReason: header.branchSwitchDisabledReason,
          hidden: header.hasVersions === false,
          query: header.mobileVersions?.query,
          onSelect: header.onBranchSelect,
          onOpenChange: header.onVersionsOpenChange,
          onRetry: header.mobileVersions?.onRetry,
        };
  });
  /** The rows of the pane: those that only some sessions have, and what the header offers. */
  private readonly quickActions = computed((): readonly HeaderMenuSessionAction[] => {
    const extra = (this.session()?.extraActions ?? []).map(
      ({ action, danger, description, disabled, icon, id, label }): HeaderMenuSessionAction => ({
        id,
        label,
        icon,
        description,
        disabled,
        variant: danger ? "danger" : undefined,
        onActivate: () => void this.run(action),
      }),
    );
    return this.phone() ? this.phoneActions(extra) : [...extra, ...this.splitView()];
  });
  private readonly quickEntries = computed(() =>
    chatQuickActionEntries(this.quickActions(), false, "quick:"),
  );
  /** The present page of the menu holds the versions, or their submenu is open. */
  private readonly showsVersions = computed(
    () =>
      this.shown() &&
      (this.versionsOpen() ||
        (this.compact() &&
          !this.phoneMenu() &&
          this.menu.page() === "versions" &&
          this.versions() !== undefined)),
  );

  protected readonly items = computed((): readonly MenuEntry[] => {
    const page = this.menu.page();
    if (this.phoneMenu()) {
      return page === "snooze" || page === "open-in" ? this.sessionPage() : this.phoneRoot();
    }
    if (!this.compact() || page === "root") {
      return this.root();
    }
    return isOwnPage(page)
      ? [...draw([backRow("compact:back"), separator("back-divider")]), ...this.ownPage(page)]
      : this.sessionPage();
  });

  constructor() {
    inject(SessionDialogs);
    const injector = inject(Injector);
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    Object.defineProperties(element, {
      openMenu: { configurable: true, value: () => this.openMenu() },
      readTrigger: { configurable: true, value: () => this.readTrigger() },
      updateComplete: { configurable: true, get: () => afterRender(injector) },
    });

    effect((onCleanup) => {
      if (!this.showsVersions()) {
        return;
      }
      // The list may be gone by the time that this ends, so its owner is kept.
      const report = untracked(this.versions)?.onOpenChange;
      if (report) {
        untracked(() => report(true, () => this.view().close()));
        onCleanup(() => untracked(() => report(false)));
      }
    });
    // A page of the phone uses the same data after the menu itself is closed.
    const inUse = computed(() => this.shown() || (this.phone()?.pageOpen ?? false));
    effect((onCleanup) => {
      if (inUse()) {
        onCleanup(() => untracked(() => this.menu.closed()));
      }
    });
  }

  openMenu(): boolean {
    const trigger = this.readTrigger();
    return trigger !== undefined && this.view().openFrom(trigger);
  }

  readTrigger(): HTMLElement | undefined {
    return this.trigger().nativeElement as HTMLElement;
  }

  protected opened(): void {
    this.anchor.set({ x: 0, y: 0 });
    this.menu.opened(this.view());
  }

  protected select(event: MenuSelectEvent): void {
    const { closeOnSelect, id } = event.detail;
    if (this.phoneMenu() && this.pages.open(id)) {
      event.preventDefault();
    } else if (this.selectOwn(id)) {
      if (closeOnSelect === false) {
        event.preventDefault();
      }
    } else {
      this.menu.itemSelect(event);
    }
  }

  /** True for a row that is not one of the session menu itself. */
  private selectOwn(id: string): boolean {
    const header = this.header();
    const rest = id.slice(id.indexOf(":") + 1);
    if (id === "session-details") {
      this.view().close();
      const trigger = this.readTrigger();
      if (trigger) {
        header.onOpenDetails?.(trigger);
      }
    } else if (id === "open-command-palette") {
      this.view().close();
      const trigger = this.readTrigger();
      if (trigger) {
        header.onOpenCommandPalette?.(trigger);
      }
    } else if (id.startsWith("board-widget:")) {
      this.board()?.onSelect(rest);
    } else if (id.startsWith("layout:")) {
      this.activate(this.layoutActions().find((action) => action.id === rest));
    } else if (id.startsWith("quick:")) {
      this.activate(this.quickActions().find((action) => action.id === rest));
    } else if (id.startsWith("version:")) {
      this.versions()?.onSelect(rest);
    } else if (id === "versions-retry") {
      this.versions()?.onRetry?.();
    } else if (/^(?:visibility|permission|public):/u.test(id)) {
      void this.sharing.select(id);
    } else {
      return false;
    }
    return true;
  }

  private activate(action: ChatQuickAction | undefined): void {
    if (action && action.kind !== "status" && !action.disabled) {
      this.view().close();
      void action.onActivate();
    }
  }

  private run(action: HeaderMenuAction): ReturnType<ChatSessionMenu["run"]> {
    const header = this.header();
    const phone = this.phone();
    if (phone && action.kind === "move-session") {
      phone.onMove();
      return undefined;
    }
    if (!phone && action.kind === "split-right" && header.onSplitRight) {
      header.onSplitRight(header.paneId);
      return undefined;
    }
    if (!phone && action.kind === "split-below" && header.onSplitDown) {
      header.onSplitDown(header.paneId);
      return undefined;
    }
    return header.sessionMenu?.run(action);
  }

  private openSharing(): void {
    const sharing = this.header().mobileSharing;
    if (!sharing?.openDisabledReason) {
      sharing?.onOpen();
    }
  }

  private splitView(): readonly HeaderMenuSessionAction[] {
    const split = this.header().mergedChrome
      ? undefined
      : this.layout().actions.find(({ id }) => id === "open-split-view");
    return split && split.kind !== "status" ? [split] : [];
  }

  /** Source: headerPresentationActions. */
  private phoneActions(
    extra: readonly HeaderMenuSessionAction[],
  ): readonly HeaderMenuSessionAction[] {
    const phone = this.phone();
    const { agent, onOpenAgentSettings, onOpenDashboard, runAction } = this.header();
    if (!phone) {
      return extra;
    }
    const row = (
      id: string,
      label: string,
      icon: IconName,
      onActivate: () => void,
    ): HeaderMenuSessionAction => ({ id, label, icon, onActivate });
    return [
      ...(phone.compact && onOpenDashboard
        ? [
            row("header-dashboard", t("pluginUi.dashboardTitle"), "layoutDashboard", () => {
              const trigger = this.readTrigger();
              if (trigger) {
                onOpenDashboard(trigger);
              }
            }),
          ]
        : []),
      ...(phone.compact
        ? [row("header-panels", t("chat.sessionHeader.panels"), "sessionPanels", phone.onPanels)]
        : []),
      ...(phone.commands
        ? [
            ...(runAction
              ? [
                  row(
                    "stop-running-subagent",
                    t("chat.runControls.stopGenerating"),
                    "stop",
                    runAction.onAbort,
                  ),
                ]
              : []),
            ...extra,
            ...(phone.onMachine
              ? [
                  row(
                    "header-machine",
                    t("sessionsView.placementFactMachine"),
                    "monitor",
                    phone.onMachine,
                  ),
                ]
              : []),
            ...(agent
              ? [
                  row(
                    "header-agent-settings",
                    t("agentChip.namedSettings", { name: agent.name }),
                    "settings",
                    () => onOpenAgentSettings?.(agent.id),
                  ),
                ]
              : []),
            ...(phone.onSharing
              ? [
                  row(
                    "header-sharing",
                    t("chat.sessionSharing.sharingOptions"),
                    "users",
                    phone.onSharing,
                  ),
                ]
              : []),
          ]
        : []),
    ];
  }

  private viewRows() {
    return this.source.viewOptions().map(({ checked, disabledReason, id, label }) => ({
      id: `view:${id}`,
      label,
      type: "checkbox" as const,
      checked,
      disabled: disabledReason !== undefined,
      title: disabledReason,
      closeOnSelect: false,
    }));
  }

  private viewEntries(): readonly MenuEntry[] {
    const layout = chatQuickActionEntries(this.layoutActions(), true, "layout:");
    if (!this.session()) {
      return [...this.viewRows().filter(({ id }) => id === "view:speech-bubbles"), ...layout];
    }
    const { main, side } = this.header().panelActionDestinations ?? {};
    return [
      ...this.viewRows(),
      ...layout,
      ...(this.phone()
        ? [
            {
              kind: "content" as const,
              id: "native-header-actions",
              content: {
                component: ChatPaneLayoutHeaderActions,
                inputs: { model: this.layout(), omitMain: main ?? false, omitSide: side ?? false },
              },
            },
          ]
        : []),
      ...(this.source.preferencesBrowserOnly()
        ? [
            {
              kind: "content" as const,
              id: "browser-only",
              content: {
                component: HeaderMenuNote,
                inputs: { text: t("quickSettings.personal.browserOnly") },
              },
            },
          ]
        : []),
    ];
  }

  private ownPage(page: OwnPage): readonly MenuEntry[] {
    const versions = this.versions();
    switch (page) {
      case "sharing":
        return this.header().mobileSharing ? this.sharing.items() : this.viewEntries();
      case "versions":
        return versions ? versionMenuEntries(versions) : [];
      case "view":
        return this.viewEntries();
      default:
        return page satisfies never;
    }
  }

  /** The row that leads to rows of this component: a submenu, or a page of the compact menu. */
  private group(
    page: OwnPage,
    label: string,
    icon: IconName,
    more: Pick<MenuItem, "disabled" | "onOpenChange" | "title"> = {},
  ): MenuItem {
    const shared = { ...more, label, icon: iconFor(icon), closeOnSelect: false };
    return this.compact()
      ? { ...shared, id: `compact:open-${page}`, details: SESSION_MENU_VIEWS.page }
      : { ...shared, id: `submenu:${page}`, children: () => this.ownPage(page) };
  }

  private versionsGroup(): readonly MenuEntry[] {
    const versions = this.versions();
    return versions &&
      (!versions.hidden || this.versionsOpen() || this.menu.page() === "versions")
      ? [
          this.group("versions", t("chat.sessionHeader.branches"), "history", {
            title: versions.disabledReason ?? undefined,
            onOpenChange: (open) => this.versionsOpen.set(open),
          }),
        ]
      : [];
  }

  private sessionPage(): readonly MenuEntry[] {
    return draw(this.menu.entries());
  }

  private root(): readonly MenuEntry[] {
    const quick = this.quickEntries();
    const view = this.group("view", t("chat.view.menu"), "eye");
    if (!this.session()) {
      const bubbles = this.source.viewOptions().some(({ id }) => id === "speech-bubbles");
      return [
        ...quick,
        ...(bubbles || this.layoutActions().length ? [view] : []),
        ...this.versionsGroup(),
      ];
    }
    const { parts } = this.menu;
    const header = this.header();
    const board = this.board();
    const sharing = header.mobileSharing;
    return [
      ...(header.mergedChrome
        ? [item("open-command-palette", t("chat.openCommandPalette"), "search")]
        : []),
      ...((header.mergedChrome || board) && header.onOpenDetails
        ? [item("session-details", t("chat.sessionDetails.menu"), "listChecks")]
        : []),
      ...(header.mergedChrome ? draw([separator("palette-divider")]) : []),
      ...(board
        ? [
            {
              kind: "content" as const,
              id: "board-heading",
              content: { component: BoardWidgetMenuHeading, inputs: { widget: board.widget } },
            },
            ...(board.canMutate
              ? boardWidgetMenuEntries({
                  widget: board.widget,
                  tabs: board.tabs,
                  disabled: false,
                }).map((entry) => ({ ...entry, id: `board-widget:${entry.id}` }))
              : []),
            ...draw([separator("board-divider")]),
          ]
        : []),
      ...(this.compact() && sharing && canManageChatSessionSharing(sharing.session)
        ? [
            this.group("sharing", t("chat.sessionSharing.menu"), "users", {
              disabled: Boolean(sharing.openDisabledReason),
              title: sharing.openDisabledReason,
            }),
          ]
        : []),
      ...quick.filter(({ id }) => id === "quick:open-split-view"),
      view,
      ...this.versionsGroup(),
      ...draw([
        separator("view-divider"),
        ...parts.primary(),
        separator("primary-divider"),
        ...parts.organization(),
      ]),
      ...quick.filter(({ id }) => id !== "quick:open-split-view"),
      ...draw([separator("organization-divider"), ...parts.advanced()]),
    ];
  }

  private phoneRoot(): readonly MenuEntry[] {
    const native = this.root().filter(isItem);
    const rows = native.filter(({ id }) => !HIDDEN_ON_PHONE.has(id));
    const first = FIRST_ON_PHONE.flatMap((id) => rows.filter((row) => row.id === id));
    const session = this.session();
    const subtitle = (id: string) => {
      const owner = session?.currentOwner;
      return id === "compact:open-assign-owner"
        ? (owner?.label ?? owner?.id ?? t("sessionsView.unassigned"))
        : id === "compact:open-group"
          ? session?.session.category
          : undefined;
    };
    const labelled = [...first, ...rows.filter((row) => !first.includes(row))].map((row) => {
      const label = plainLabel(row.label);
      return { ...row, label, shortcutHidden: true, content: phoneLabel(label, subtitle(row.id)) };
    });
    if (!session) {
      return labelled;
    }
    const link = native.filter(({ id }) => id === "copy-session-link");
    const copies = this.menu.parts.compact("copy");
    return [
      ...labelled,
      ...draw([separator("mobile-copy-divider")]),
      {
        id: "mobile-copy",
        label: t("common.copy"),
        icon: iconFor("copy"),
        closeOnSelect: false,
        children: () => [
          ...link.map((row) => ({ ...row, shortcutHidden: true })),
          ...PHONE_COPIES.flatMap(([id, label]) =>
            draw(copies.filter((copy) => copy.id === id)).map((copy) => ({
              ...copy,
              label: t(label),
            })),
          ),
        ],
      },
      {
        ...item("mobile-advanced", t("sessionsView.advanced"), "settings"),
        closeOnSelect: false,
        details: SESSION_MENU_VIEWS.page,
      },
    ];
  }
}

const draw = (entries: readonly SessionMenuEntry[]) => drawSessionMenu(entries, SESSION_MENU_VIEWS);

const item = (id: string, label: string, icon: IconName): MenuItem => ({
  id,
  label,
  icon: iconFor(icon),
});

const phoneLabel = (label: string, subtitle: string | null | undefined) => ({
  component: SessionActionsLabel,
  inputs: { label, subtitle },
});
