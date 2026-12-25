import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
  type TemplateRef,
} from "@angular/core";
import { normalizeSessionColorValue } from "@openclaw/gateway-protocol/session-agent-status";
import { resolveControlUiAvatarAuth } from "@ui/app/control-ui-auth.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import type {
  CatalogBackingSessionDisplay,
  CatalogRowControls,
} from "@ui/components/app-sidebar-session-catalogs.ts";
import {
  canWriteSidebarGroups,
  sidebarSessionMetaId,
  sidebarSessionStateId,
  type SidebarRecentSession,
} from "@ui/components/app-sidebar-session-types.ts";
import { describeSessionState } from "@ui/components/session-leading-indicator.ts";
import { sidebarSessionBadgeFacts } from "@ui/components/session-row-badge-presentation.ts";
import {
  resolveSidebarSessionSubtitle,
  sidebarSessionRowSubtitleParams,
} from "@ui/components/session-row-subtitle.ts";
import { sameSidebarPresentation } from "@ui/components/sidebar-projection-cache.ts";
import { handleContextMenuEvent } from "@ui/lib/keyboard-shortcuts.ts";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import { presenceMatchesProfile, projectPresencePayload } from "@ui/lib/presence-users.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { writeSessionDragData } from "@ui/lib/sessions/drag.ts";
import {
  canArchiveSessionRow,
  canToggleSessionPin,
  resolveUiConfiguredMainKey,
} from "@ui/lib/sessions/session-key.ts";
import { formatSessionSnoozeWakeTime, isSessionSnoozed } from "@ui/lib/sessions/session-snooze.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { HoverMarquee } from "../../../shared/identity/hover-marquee";
import {
  EMPTY_VIEWER_IDENTITIES,
  resolveSessionLeadingState,
  SessionCssIcon,
  SessionLeadingIndicator,
  SessionRowBadges,
  sessionRunVisibility,
  SidebarSessionSubtitle,
  ViewerFacepile,
} from "../../../shared/session-view";
import { iconFor } from "../../../shared/ui/icons";
import { ownerReader, publication, type SessionListHost } from "./session-list-host";
import { SidebarSessionRename } from "./sidebar-session-rename";

/** The row of one session. Use `app-session-tree`, which also shows its child sessions. */
@Component({
  selector: "app-recent-session",
  imports: [
    HoverMarquee,
    IconDirective,
    NgTemplateOutlet,
    SessionCssIcon,
    SessionLeadingIndicator,
    SessionRowBadges,
    SidebarSessionRename,
    SidebarSessionSubtitle,
    TranslatePipe,
    ViewerFacepile,
  ],
  templateUrl: "./recent-session.html",
  styleUrls: [
    "./styles/row.css",
    "./styles/row-text.css",
    "./styles/row-states.css",
    "./styles/row-actions.css",
    "./styles/row-touch.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sidebar-recent-session session-row-host",
    "[class]": "classes()",
    "[style.--session-color]": "color() ? `var(--session-color-${color()})` : null",
    "[attr.data-session-key]": "session().key",
    "[attr.data-catalog-session-key]": "display()?.catalogIdentityKey",
    "[attr.role]": 'listItem() ? "listitem" : null',
    "[attr.draggable]": "draggable() && !rename()",
    "(dragstart)": "startDrag($event)",
    "(dragend)": "organizer.finishSessionDrag()",
    "(dragover)": "drag($event)",
    "(dragleave)": "dragLeave($event)",
    "(drop)": "drag($event)",
    "(contextmenu)": "openMenu($event)",
    "(keydown)": "openMenu($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecentSession {
  readonly host = input.required<SessionListHost>();
  readonly session = input.required<SidebarRecentSession>();
  /** Set when the row stands for a session of a catalog. */
  readonly display = input<CatalogBackingSessionDisplay>();
  readonly pinReorder = input(false, { transform: booleanAttribute });
  readonly listItem = input(true, { transform: booleanAttribute });
  readonly icon = input<TemplateRef<unknown> | false>();

  private readonly read = ownerReader(this.host, () => {
    this.display();
    return this.session();
  });
  private readonly row = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly link = viewChild<ElementRef<HTMLElement>>("link");
  private readonly children = viewChild<ElementRef<HTMLElement>>("children");
  private readonly pin = viewChild<ElementRef<HTMLElement>>("pin");
  private readonly archive = viewChild<ElementRef<HTMLElement>>("archive");
  private readonly menu = viewChild<ElementRef<HTMLElement>>("menu");

  /** The title as it was when the edit began. */
  private readonly injector = inject(Injector);
  protected readonly rename = signal<SidebarRecentSession | null>(null);

  // State of the row

  protected readonly team = this.read(({ sidebarAgentsMode }) => sidebarAgentsMode === "roster");
  /** The list is that of the last visit. */
  protected readonly cached = this.read(({ sidebarSnapshot }) => Boolean(sidebarSnapshot));
  private readonly route = computed(() => this.host().rowRoute(() => this.session().key));
  protected readonly highlighted = computed(() => this.route()()?.highlighted === true);
  protected readonly href = this.read((owner, session) => owner.sidebarSessionHref(session));
  protected readonly personallyPinned = this.read(({ sessionOrganizer }, { key }) =>
    sessionOrganizer.isPersonalSessionPin(key),
  );
  protected readonly childrenExpanded = this.read((owner, session) =>
    owner.isSessionChildrenExpanded(session),
  );
  protected readonly childCount = computed(() => {
    const { childLoadParentKeys, childSessionKeys, snapshot } = this.session();
    return childLoadParentKeys?.length ? (snapshot?.childCount ?? childSessionKeys.length) : 0;
  });
  protected readonly childToggleLabel = computed(() =>
    t(
      this.childrenExpanded() ? "sessionsView.hideChildSessions" : "sessionsView.showChildSessions",
      { count: String(this.childCount()), session: this.session().label },
    ),
  );
  /** The open menu is a signal of the menus, not a publication of the list. */
  protected readonly menuOpen = computed(() => {
    const host = this.host();
    publication(host)();
    return host.owner.sidebarMenus.sessionMenu?.session.key === this.session().key;
  });

  // What the user may do

  protected readonly archivable = this.read(
    ({ sessionDataContext }, session) =>
      session.archived === true ||
      canArchiveSessionRow(
        session,
        resolveUiConfiguredMainKey({
          agentsList: sessionDataContext?.agents.state.agentsList,
          hello: sessionDataContext?.gateway.snapshot.hello,
        }),
      ),
  );
  protected readonly archiving = this.read((owner, { key, archived, sharingRole }) => {
    const access = owner.readSessionMutationAccess({
      method: "sessions.patch",
      params: { key, archived: !archived },
      sessionScope: true,
      session: { sharingRole },
    });
    const pending = owner.sessionDataContext?.sessions.archiveVisibility(key) === "pending";
    return access.allowed
      ? { enabled: this.archivable() && !pending, reason: undefined }
      : { enabled: false, reason: access.reason };
  }, sameSidebarPresentation);
  protected readonly archiveLabel = computed(() =>
    t(this.session().archived ? "sessionsView.restoreSession" : "sessionsView.archiveSession"),
  );
  protected readonly showPin = computed(() => {
    const { snapshot, pinnable } = this.session();
    return snapshot ? snapshot.pinnable !== false : pinnable;
  });
  protected readonly pinToggleable = computed(() => canToggleSessionPin(this.session()));
  /** Whether the session can become the child of another one. */
  private readonly movable = this.read(
    ({ sessionDataContext }, session) =>
      !session.snapshot &&
      !session.archived &&
      !session.incognito &&
      Boolean(session.sessionId) &&
      this.archivable() &&
      readSessionMethodAccess(sessionDataContext?.gateway.snapshot ?? null, {
        method: "sessions.patch",
        params: { key: session.key, sidebarParentKey: session.key },
        sessionScope: true,
        session,
      }).allowed,
  );
  protected readonly draggable = this.read(
    (owner, { pinnable }) => pinnable || this.movable() || canWriteSidebarGroups(owner),
  );

  // The start of the row: the owner of the session, or its icon

  private readonly self = this.read(({ sessionDataContext }) =>
    sessionDataContext ? gatewayPresentationScope(sessionDataContext.gateway).displayUser : null,
  );
  protected readonly owner = this.read((owner, session) => {
    const archived = owner.sessionsStatusFilter === "archived";
    const attribution: "archived" | "owned" | "created" = archived
      ? "archived"
      : session.owner?.assignedAt !== undefined
        ? "owned"
        : "created";
    const actor = !owner.sessionOwnershipVisibility.avatars
      ? undefined
      : archived
        ? session.archivedBy
        : session.owner?.actor;
    const identity = actor?.identity;
    const viewing =
      identity?.type === "profile"
        ? projectPresencePayload(owner.sessionData.presencePayload).users.some(
            (user) =>
              presenceMatchesProfile(user, identity) && user.watchedSessions.includes(session.key),
          )
        : undefined;
    const repeatedBySection =
      owner.sessionsGrouping === "person" && !session.pinned && !archived && !this.team();
    const self = this.self();
    const repeatedByFilter =
      !archived &&
      identity?.type === "profile" &&
      identity.id === (self?.identity?.id ?? self?.id) &&
      (owner.sessionInvolvingMeFilterActive || owner.sessionOwnerFilterId === actor?.id) &&
      (session.participantCount ?? session.participants?.length ?? 0) === 0;
    return {
      actor: repeatedByFilter || (repeatedBySection && viewing !== true) ? undefined : actor,
      attribution,
      viewing,
    };
  }, sameSidebarPresentation);
  /** Tokens for pictures that need a login. They stay in this computed. */
  protected readonly avatarAuth = this.read(({ sessionDataContext }) => {
    const gateway = sessionDataContext?.gateway;
    return resolveControlUiAvatarAuth({
      hello: gateway?.snapshot.hello,
      settings: gateway?.connection,
      password: gateway?.connection.password,
    });
  }, sameSidebarPresentation);
  protected readonly leading = computed(() => {
    const icon = this.icon();
    return resolveSessionLeadingState({
      session: this.session(),
      ownerActor: this.owner().actor,
      icon: icon ? "own" : icon,
    });
  });
  protected readonly runVisibility = sessionRunVisibility;
  protected readonly noIdentities = EMPTY_VIEWER_IDENTITIES;

  // The second line and the end of the row

  private readonly subtitleInput = this.read((owner, session) => {
    const saved = session.snapshot ? session.snapshotSubtitle : undefined;
    const input = saved ? null : sidebarSessionRowSubtitleParams(owner, session, this.display());
    return { input, value: saved ?? (input ? owner.sessionProjection.heldSubtitle(input) : null) };
  }, sameSidebarPresentation);
  protected readonly subtitle = computed(
    (): { subtitle?: string; narration?: string; toolName?: string } => {
      const { input, value } = this.subtitleInput();
      return value ?? (input ? resolveSidebarSessionSubtitle(input) : {});
    },
  );
  protected readonly presence = this.read(
    ({ sessionData }) => ({
      payload: sessionData.presencePayload,
      instanceId: sessionData.presenceInstanceId,
      self: this.self(),
    }),
    (a, b) => a.payload === b.payload && a.instanceId === b.instanceId && a.self === b.self,
  );
  private readonly draft = this.read(
    (owner, session) => session.hasComposerDraft === true && !owner.routeOpensDraft(session),
  );
  protected readonly badges = computed(() => {
    const session = this.session();
    const facts = sidebarSessionBadgeFacts(
      this.host().pullRequests,
      session,
      session.pullRequest ?? this.display()?.pullRequest,
    );
    return { ...session, ...facts, hasComposerDraft: this.draft() };
  });
  protected readonly stateDescription = computed(() => describeSessionState(this.session()));
  protected readonly stateId = computed(() => sidebarSessionStateId(this.session().key));
  protected readonly snooze = this.read((owner, session) => {
    const { sessionsStatusFilter } = owner;
    const until = session.snoozedUntil;
    return until !== undefined &&
      !session.isChild &&
      (sessionsStatusFilter === "snoozed" || sessionsStatusFilter === "all") &&
      isSessionSnoozed(session, owner.gatewayTimeForSavedPin(session) ?? Date.now())
      ? {
          id: sidebarSessionMetaId(session.key),
          title: t("sessionsView.snoozeWakes", { time: formatSessionSnoozeWakeTime(until) }),
          time: formatSessionSnoozeWakeTime(until, new Date(), true),
        }
      : undefined;
  }, sameSidebarPresentation);
  protected readonly describedBy = computed(
    () =>
      [this.stateDescription() ? this.stateId() : undefined, this.snooze()?.id]
        .filter(Boolean)
        .join(" ") || null,
  );

  protected readonly color = computed(() => normalizeSessionColorValue(this.session().color ?? ""));
  private readonly marks = this.read(({ sessionOrganizer, selectedSessionKeys }, { key }) => {
    const drop = sessionOrganizer.sidebarZoneDropTarget;
    return {
      drop: drop?.entry === `session:${key}` ? drop.position : undefined,
      nest: sessionOrganizer.parentDropTarget === key,
      dragging: sessionOrganizer.draggingSessionKey === key,
      selected: selectedSessionKeys.has(key),
    };
  }, sameSidebarPresentation);
  protected readonly classes = computed(() => {
    const session = this.session();
    const { drop, nest, dragging, selected } = this.marks();
    const team = this.team();
    const draft = session.visibility === "draft";
    const attention = (team ? (session.ownAttention ?? session.attention) : session.attention).kind;
    const block = "sidebar-recent-session";
    return classNames({
      [`reorder-drop-${drop}`]: drop && this.pinReorder(),
      [`${block}--team`]: team,
      [`${block}--colored`]: this.color(),
      [`${block}--child`]: session.isChild,
      [`${block}--nest`]: nest,
      [`${block}--single-line`]:
        team || (!this.subtitle().subtitle && !session.channelPresentation),
      "sidebar-session--archived": session.archived,
      [`${block}--active`]: this.highlighted(),
      [`${block}--selected`]: selected,
      "session-row-host--pinned": this.personallyPinned(),
      "session-row-host--running": this.leading().running,
      "session-row-host--draft": draft,
      "session-row-host--draft-owner": draft && session.draftOwnedBySelf,
      "session-row-host--draft-other": draft && !session.draftOwnedBySelf,
      [`${block}--attention-danger`]: attention === "error",
      [`${block}--attention-amber`]: !["error", "none", "question"].includes(attention),
      "reorder-dragging": dragging,
      [`${block}--naming`]: session.titlePending,
      [`${block}--menu-open`]: this.menuOpen(),
    });
  });

  protected readonly icons = {
    archive: iconFor("archive"),
    archiveRestore: iconFor("archiveRestore"),
    chevronDown: iconFor("chevronDown"),
    chevronRight: iconFor("chevronRight"),
    gitFork: iconFor("gitFork"),
    moreHorizontal: iconFor("moreHorizontal"),
    pin: iconFor("pin"),
  };

  constructor() {
    const previousFocus = document.activeElement;
    const controls = this.controls();
    let release: (() => void) | undefined;
    afterNextRender(() => {
      this.organizer.restorePromotionFocus?.(this.session(), controls);
      release = this.display()?.rowRef?.(this.row, controls, previousFocus);
    });
    inject(DestroyRef).onDestroy(() => release?.());
  }

  protected get organizer() {
    return this.host().owner.sessionOrganizer;
  }

  /** The controls as they are when somebody reads them. */
  private controls(): CatalogRowControls {
    const { link, children, pin, archive, menu } = this;
    return {
      get link() {
        return link()?.nativeElement;
      },
      get children() {
        return children()?.nativeElement;
      },
      get pin() {
        return pin()?.nativeElement;
      },
      get archive() {
        return archive()?.nativeElement;
      },
      get menu() {
        return menu()?.nativeElement;
      },
    };
  }

  // Actions

  protected openMenu(event: MouseEvent | KeyboardEvent): void {
    if (event.target instanceof HTMLInputElement) {
      return;
    }
    handleContextMenuEvent(event, this.link()?.nativeElement ?? null, (trigger, x, y) => {
      if (!this.cached()) {
        this.host().owner.sidebarMenus.openSessionMenu(this.session(), x, y, trigger);
      }
    });
  }

  protected toggleMenu(event: MouseEvent): void {
    event.stopPropagation();
    if (event.currentTarget instanceof HTMLElement) {
      this.host().owner.toggleSessionMenu(this.session(), event.currentTarget);
    }
  }

  protected toggleArchived(event: MouseEvent): void {
    event.stopPropagation();
    const session = this.session();
    if (session.archived) {
      void this.organizer.patchSession(session, { archived: false }, { sessionScope: true });
    } else {
      void this.organizer.archiveSessionWithUndo(session, this.row);
    }
  }

  protected beginRename(event: MouseEvent): void {
    if (
      !this.rename() &&
      !this.cached() &&
      !this.session().snapshot &&
      shouldHandleNavigationClick(event)
    ) {
      event.preventDefault();
      this.rename.set({ ...this.session() });
    }
  }

  protected endRename(): void {
    const { activeElement } = document;
    this.rename.set(null);
    if (activeElement instanceof HTMLInputElement && this.row.contains(activeElement)) {
      // With the field, the focus would be gone.
      afterNextRender(() => this.link()?.nativeElement.focus({ preventScroll: true }), {
        injector: this.injector,
      });
    }
  }

  // Dragging

  protected startDrag(event: DragEvent): void {
    if (!this.draggable() || this.rename()) {
      event.preventDefault();
      return;
    }
    if (event.dataTransfer) {
      const session = this.session();
      writeSessionDragData(event.dataTransfer, session.key, session.label);
      this.organizer.startSessionDrag(session, this.pinReorder());
    }
  }

  protected drag(event: DragEvent): void {
    const session = this.session();
    if (this.pinReorder() && !this.organizer.isDraggingChildSession) {
      this.organizer.sectionDrag(event, "pinned", undefined, false, session.key);
    } else {
      this.organizer.dragOverSession(event, session, this.movable());
    }
  }

  protected dragLeave(event: DragEvent): void {
    this.organizer.leaveSession(event, this.session().key);
    if (this.pinReorder()) {
      this.organizer.handleSidebarZoneDragLeave(event);
    }
  }
}

function classNames(names: Record<string, unknown>): string {
  return Object.keys(names)
    .filter((name) => names[name])
    .join(" ");
}
