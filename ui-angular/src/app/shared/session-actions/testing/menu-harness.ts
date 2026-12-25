import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { EMPTY_SESSION_MENU_DATA } from "@ui/components/session-menu-data.ts";
import { onTestFinished, vi } from "vitest";
import {
  createSessionsFixture,
  type Handler,
} from "../../../pages/sessions/state/testing/sessions-fixture";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createSessionMenu, type SessionMenuOptions } from "../menu/session-menu";
import type {
  SessionMenuAction,
  SessionMenuEntry,
  SessionMenuItem,
  SessionMenuProps,
} from "../menu/session-menu.types";

/** Test support only. */
export function ownerProfiles(...names: string[]) {
  return {
    profiles: names.map((displayName) => ({
      id: `profile-${displayName.toLowerCase().replaceAll(" ", "-")}`,
      displayName,
      avatarMime: null,
      mergedInto: null as string | null,
      createdAt: 1,
      updatedAt: 1,
      emails: [] as string[],
      githubIdentity: null,
      hasAvatar: false,
    })),
  };
}

/** A gateway with the user Ada and the agent Research. */
export function createMenuFixture(
  handlers: Record<string, Handler> = {},
  agents = [{ id: "research:one", name: "Research" }],
) {
  const fixture = createSessionsFixture({
    "users.list": () => ownerProfiles("Ada"),
    ...handlers,
  });
  Object.assign(fixture.context.agents.state, {
    agentsList: { defaultId: "main", mainKey: "main", scope: "per-sender", agents },
  });
  fixture.emit({
    selfUser: { id: "profile-ada", name: "Ada" },
  } as Partial<ApplicationGatewaySnapshot>);
  onTestFinished(() => fixture.sessions.dispose());
  return fixture;
}

type Overrides = Partial<Omit<SessionMenuProps, "session">> & {
  session?: Partial<SessionMenuProps["session"]>;
  fixture?: ReturnType<typeof createMenuFixture>;
  options?: SessionMenuOptions;
};

export function menuProps({
  fixture: _fixture,
  options: _options,
  session: sessionOverrides,
  ...overrides
}: Overrides = {}): SessionMenuProps {
  const session = {
    ...EMPTY_SESSION_MENU_DATA,
    label: "Test session",
    sessionId: "session-123",
    ...sessionOverrides,
  };
  const archiveAllowed = overrides.archiveAllowed ?? true;
  return {
    actionDisabledReasons: {},
    anchor: { x: 100, y: 100 },
    archiveAllowed,
    cloudWorkerStopAllowed: false,
    compact: false,
    copyMarkdownAllowed: true,
    currentOwner: null,
    deleteAllowed: session.archived || archiveAllowed,
    disabled: false,
    forkDisabled: false,
    forkFromLastCompleted: false,
    groups: [],
    navigationAllowed: true,
    nestedSession: null,
    onAction: () => {},
    onClose: () => {},
    pluginActions: [],
    selectionCount: 1,
    snoozeAllowed: false,
    splitAllowed: false,
    trigger: null,
    work: null,
    ...overrides,
    session,
  };
}

const isRow = (entry: SessionMenuEntry): entry is SessionMenuItem =>
  entry.kind === undefined || entry.kind === "item";

/** The rows of these entries and, with `deep`, of their submenus. */
export function rowsOf(entries: readonly SessionMenuEntry[], deep = false): SessionMenuItem[] {
  return entries
    .filter(isRow)
    .flatMap((row) => [row, ...(deep && row.children ? rowsOf(row.children(), true) : [])]);
}

export function entryOf<Kind extends NonNullable<SessionMenuEntry["kind"]>>(
  entries: readonly SessionMenuEntry[],
  kind: Kind,
): Extract<SessionMenuEntry, { kind: Kind }> {
  const found = entries.find(
    (entry): entry is Extract<SessionMenuEntry, { kind: Kind }> => entry.kind === kind,
  );
  if (!found) {
    throw new Error(`No ${kind} in the menu`);
  }
  return found;
}

/** The menu over a view that only knows whether it is open. */
export function openMenu(overrides: Overrides = {}) {
  const fixture = overrides.fixture ?? createMenuFixture();
  const onAction = vi.fn<(action: SessionMenuAction) => void>();
  const onClose = vi.fn();
  const props = signal(menuProps({ onAction, onClose, ...overrides }));
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: fixture.context }],
  });
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  const menu = runInInjectionContext(injector, () => createSessionMenu(props, overrides.options));
  const surface = document.body.appendChild(document.createElement("div"));
  let shown = false;
  const view = {
    close: () => {
      if (shown) {
        shown = false;
        menu.closed();
      }
      return true;
    },
    focusFirst: vi.fn(),
    overlay: { surface },
  };
  const open = () => {
    shown = true;
    menu.opened(view);
    TestBed.tick();
  };
  const destroy = () => {
    if (!injector.destroyed) {
      injector.destroy();
    }
  };
  onTestFinished(() => {
    destroy();
    surface.remove();
  });
  open();

  const row = (id: string) => rowsOf(menu.entries(), true).find((entry) => entry.id === id);
  const labelled = (label: string) => {
    const found = rowsOf(menu.entries(), true).find((entry) => entry.label === label);
    if (!found) {
      throw new Error(`No row "${label}"`);
    }
    return found;
  };
  return {
    fixture,
    menu,
    onAction,
    onClose,
    props,
    surface,
    view,
    destroy,
    row,
    labelled,
    isOpen: () => shown,
    labels: () => rowsOf(menu.entries()).map(({ label }) => label),
    /** The entries of a submenu, which starts anew as it does when it opens. */
    submenu(name: string): readonly SessionMenuEntry[] {
      const parent = row(`submenu:${name}`);
      if (!parent?.children || parent.disabled) {
        throw new Error(`No submenu "${name}" to open`);
      }
      parent.onBeforeShow?.(new Event("beforeshow"));
      return row(`submenu:${name}`)?.children?.() ?? [];
    },
    /** Like a click: only a row that is there and not disabled can be selected. */
    select(id: string) {
      const target = row(id);
      if (!target || target.disabled) {
        throw new Error(`No enabled row "${id}"`);
      }
      const event = new CustomEvent("select", { cancelable: true, detail: target });
      menu.itemSelect(event);
      TestBed.tick();
      return event;
    },
    set(patch: Overrides) {
      const { session, ...rest } = patch;
      props.update((current) => ({
        ...current,
        ...rest,
        session: { ...current.session, ...session },
      }));
      TestBed.tick();
    },
    /** Opens the menu again, as the page does with a new anchor. */
    reopen() {
      view.close();
      props.update((current) => ({ ...current, anchor: { ...current.anchor } }));
      open();
    },
  };
}
