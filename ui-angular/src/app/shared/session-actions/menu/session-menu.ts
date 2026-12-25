import {
  afterNextRender,
  computed,
  DestroyRef,
  inject,
  Injector,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import {
  SessionMenuActions,
  type SessionMenuActionsState,
} from "@ui/components/session-menu-actions.ts";
import {
  compactSessionMenuViewForValue,
  type CompactSessionMenuView,
} from "@ui/components/session-menu-compact.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { createSessionOwnerMenu, type SessionOwnerMenu } from "../substitutes/session-owner-menu";
import {
  backRow,
  createSessionMenuEntries,
  separator,
  type SessionMenuEntries,
  type SessionMenuEntriesOptions,
} from "./session-menu-entries";
import type {
  SessionMenuAction,
  SessionMenuActionKind,
  SessionMenuEntry,
  SessionMenuProps,
} from "./session-menu.types";

/** What the menu needs from the view that draws it. An `app-menu` is one. */
export type SessionMenuView = {
  /** False when something kept the menu open. */
  close(): boolean;
  focusFirst(): void;
  readonly overlay: { readonly surface: HTMLElement };
};

export type SessionMenuOptions = SessionMenuEntriesOptions & {
  /** By default the owners are loaded for this menu. */
  readonly ownerMenu?: SessionOwnerMenu;
  /** Another first page. By default that of the sidebar and of the sessions page. */
  readonly root?: (entries: SessionMenuEntries) => readonly SessionMenuEntry[];
  /** More pages of the compact menu. The row `compact:open-<name>` leads to one. */
  readonly pages?: Readonly<Record<string, () => readonly SessionMenuEntry[]>>;
  /** Handles the rows that the menu does not know. True for one that is handled. */
  readonly select?: (id: string) => boolean;
};

/**
 * The menu of one or many sessions, ready to be drawn:
 *
 *     menu = createSessionMenu(this.props);
 *     entries = computed(() => drawSessionMenu(this.menu.entries(), this.views));
 *
 *     <app-menu #view transient [label]="menu.label()" [items]="entries()" [escape]="menu.escape"
 *       (beforeShow)="menu.opened(view)" (itemSelect)="menu.itemSelect($event)"
 *       (afterHide)="menu.closed()" />
 */
export type SessionMenu = {
  readonly label: Signal<string>;
  readonly entries: Signal<readonly SessionMenuEntry[]>;
  /** The page of the compact menu. Always "root" in the menu with submenus. */
  readonly page: Signal<string>;
  /** The groups of rows, for a menu that puts them together itself, and what its views show. */
  readonly parts: SessionMenuEntries;
  /** Loads what the menu shows and starts at its first page. */
  opened(view: SessionMenuView): void;
  closed(): void;
  /** Takes the `itemSelect` of `app-menu`. */
  itemSelect(event: CustomEvent<{ readonly id: string }>): void;
  select(id: string): void;
  close(): void;
  /** Runs before the menu uses an Escape. True when something inside has used it. */
  readonly escape: (event: KeyboardEvent) => boolean;
};

/** Needs an injection context. `readProps` may read signals, and is also called after onClose. */
export function createSessionMenu(
  readProps: () => SessionMenuProps,
  options: SessionMenuOptions = {},
): SessionMenu {
  const injector = inject(Injector);
  const props = computed(readProps);
  const page = signal<CompactSessionMenuView>("root");
  const ownPage = signal<string | null>(null);
  const state = computed((): SessionMenuActionsState => ({
    ...props(),
    worktreePath: props().work?.worktreePath ?? null,
  }));
  let view: SessionMenuView | undefined;
  let anchor: SessionMenuProps["anchor"] | undefined;
  let stopKeys: (() => void) | undefined;

  const release = () => {
    stopKeys?.();
    stopKeys = undefined;
    view = undefined;
    anchor = undefined;
  };
  inject(DestroyRef).onDestroy(release);

  /** Tells the owner once per opening, and not when it has already opened the menu elsewhere. */
  const notifyClosed = () => {
    const openedAt = anchor;
    release();
    const current = untracked(props);
    if (openedAt && openedAt === current.anchor) {
      current.onClose();
    }
  };
  const close = () => {
    if (view?.close() !== false) {
      notifyClosed();
    }
  };
  const focusCurrentView = () =>
    afterNextRender(
      {
        write: () => {
          if (page() !== "icon" || !entries.appearance.focusFirst()) {
            view?.focusFirst();
          }
        },
      },
      { injector },
    );

  const ownerMenu = options.ownerMenu ?? createSessionOwnerMenu();
  const actions = new SessionMenuActions(
    focusCurrentView,
    state,
    (action) => untracked(props).onAction(action),
    close,
    ownerMenu,
  );
  const entries = createSessionMenuEntries(actions, ownerMenu, state, options);
  actions.openCustomSnooze = () => entries.customSnooze.show();
  actions.customSnoozeKeydown = (event) => entries.customSnooze.keydown(event);

  const disabled = (kind: SessionMenuActionKind, extra = false) =>
    props().disabled || extra || Boolean(props().actionDisabledReasons[kind]);
  const run = (action: SessionMenuAction) => {
    const { onAction } = props();
    close();
    onAction(action);
  };

  const batch = () => props().selectionCount > 1;
  const nestedSession = (): SessionMenuEntry[] => {
    const nested = props().nestedSession;
    return nested && !batch()
      ? [
          {
            id: "new-nested-session",
            label: t(
              nested.creating
                ? "sessionsView.creatingNestedSession"
                : "sessionsView.newNestedSession",
            ),
            icon: iconData.plus,
            disabled: props().disabled || nested.creating || Boolean(nested.disabledReason),
            title: nested.disabledReason,
            closeOnSelect: false,
          },
        ]
      : [];
  };
  const plugins = (): SessionMenuEntry[] =>
    batch()
      ? []
      : props().pluginActions.map((plugin) => ({
          id: `plugin:${plugin.id}`,
          label: plugin.label,
          icon: iconData.plug,
          disabled: disabled("plugin", plugin.disabled),
          title: props().actionDisabledReasons.plugin,
          closeOnSelect: false,
        }));
  const stopCloudWorker = (): SessionMenuEntry[] =>
    props().cloudWorkerStopAllowed && !batch()
      ? [
          {
            id: "stop-cloud-worker",
            label: props().cloudWorkerStopLabel || t("sessionsView.stopCloudWorker"),
            icon: iconData.stop,
            variant: "danger",
            disabled: disabled("stop-cloud-worker"),
            title: props().actionDisabledReasons["stop-cloud-worker"],
            closeOnSelect: false,
          },
        ]
      : [];

  const select = (id: string) => {
    const next = compactSessionMenuViewForValue(id);
    const own = id.startsWith("compact:open-") ? id.slice("compact:open-".length) : "";
    if (next) {
      entries.prepareView(next);
      ownPage.set(null);
      page.set(next);
      actions.focusCurrentView();
      return;
    }
    if (options.pages && Object.hasOwn(options.pages, own)) {
      ownPage.set(own);
      options.select?.(id);
      actions.focusCurrentView();
      return;
    }
    if (actions.handleSelect(id)) {
      return;
    }
    if (id.startsWith("plugin:")) {
      const plugin = props().pluginActions.find((candidate) => id === `plugin:${candidate.id}`);
      if (plugin && !batch() && !disabled("plugin", plugin.disabled)) {
        run({ kind: "plugin", id: plugin.id });
      }
    } else if (id === "new-nested-session") {
      const nested = props().nestedSession;
      if (nested && !props().disabled && !nested.creating && !nested.disabledReason) {
        nested.onCreate();
      }
    } else if (id === "stop-cloud-worker" && !disabled("stop-cloud-worker")) {
      run({ kind: "stop-cloud-worker" });
    } else {
      options.select?.(id);
    }
  };

  // The appearance picker leaves its own text field on Escape.
  const keydown = (event: KeyboardEvent) =>
    actions.handleKeydown(event, { showIconGrid: () => entries.appearance.prepare() });

  const root = (): readonly SessionMenuEntry[] =>
    options.root?.(entries) ?? [
      ...entries.primary(),
      ...nestedSession(),
      separator("primary-divider"),
      ...entries.organization(),
      ...plugins(),
      separator("advanced-divider"),
      ...stopCloudWorker(),
      ...(batch() ? [entries.deleteAction()] : entries.advanced()),
    ];

  return {
    label: computed(() =>
      batch()
        ? t("chat.sidebar.sessionMenuMany", { count: String(props().selectionCount) })
        : t("chat.sidebar.sessionMenu", { session: props().session.label }),
    ),
    entries: computed(() => {
      if (!props().compact) {
        return root();
      }
      const own = ownPage();
      if (own !== null) {
        return [
          backRow("compact:back"),
          separator("back-divider"),
          ...(options.pages?.[own]?.() ?? []),
        ];
      }
      return page() === "root" ? root() : entries.compact(page());
    }),
    page: computed(() => ownPage() ?? page()),
    parts: entries,
    opened: (opened) => {
      release();
      view = opened;
      anchor = untracked(props).anchor;
      stopKeys = listen(opened.overlay.surface, "keydown", keydown, true);
      ownPage.set(null);
      page.set("root");
      untracked(actions.loadOwners);
    },
    closed: () => {
      entries.customSnooze.close();
      actions.advanced.close();
      notifyClosed();
    },
    itemSelect: (event) => {
      // The action closes the menu, if it does; a disabled one leaves it open.
      event.preventDefault();
      select(event.detail.id);
    },
    select,
    close,
    escape: keydown,
  };
}
