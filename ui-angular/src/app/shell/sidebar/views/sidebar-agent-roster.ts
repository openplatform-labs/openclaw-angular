import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { pathForAgentPanel } from "@ui/app-route-paths.ts";
import { togglePinnedAgent } from "@ui/app/bootstrap-navigation-preferences.ts";
import { registerAgentsHomeEnglish } from "@ui/i18n/locales/en-agents-home.ts";
import { canDeleteAgent, deleteAgent } from "@ui/lib/agents/delete-agent.ts";
import { handleContextMenuEvent } from "@ui/lib/keyboard-shortcuts.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { templateCreatorAction } from "@ui/pages/templates/creator-owner.ts";
import { canCreateTemplateDraft } from "@ui/pages/templates/draft-navigation.ts";
import { parkedSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { Menu, type MenuItem, type MenuItemContext } from "../../../shared/floating/menu";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import { SessionListFrame } from "../sessions/session-list-frame";
import { SessionSection } from "../sessions/session-section";
import { readRosterCards, showsSession, type RosterCard, type RosterHost } from "./roster-host";
import { createRosterWindow } from "./roster-window";
import { SidebarAgentGroup } from "./sidebar-agent-group";
import { SidebarPinnedAgent } from "./sidebar-pinned-agent";
import { ownerReader } from "./sidebar-view-host";

registerEnglishCatalog(registerAgentsHomeEnglish);

const ITEM_CLASS = "sidebar-customize-menu__item";

/**
 * The agents instead of the session list: the pinned ones, those with sessions beside their main
 * one, and the rest. While the sidebar shows something else it stays as it is.
 */
@Component({
  selector: "openclaw-sidebar-agent-roster",
  imports: [
    Menu,
    SessionListFrame,
    SessionSection,
    SidebarAgentGroup,
    SidebarPinnedAgent,
    Spinner,
    TranslatePipe,
  ],
  template: `
    <app-session-list-frame [host]="host()">
      <div class="sidebar-agent-roster" #roster>
        @if (state().failed) {
          <button type="button" class="sidebar-agent-roster__link" (click)="retry()">
            {{ "agentsHome.loadFailed" | t }}
          </button>
        }
        @if (state().loading && cards().length === 0) {
          <span
            role="status"
            class="skeleton skeleton-line"
            [attr.aria-label]="'common.loading' | t"
          ></span>
        }
        @if (pinned().length > 0) {
          <section class="sidebar-pinned-agents" [attr.aria-label]="'agentsHome.pinnedAgents' | t">
            @for (card of pinned(); track card.id) {
              <div
                appSidebarPinnedAgent
                [host]="host()"
                [card]="card"
                [loading]="state().loading"
                (contextMenu)="openContextMenu($event, card.id)"
              ></div>
            }
          </section>
        }
        @for (card of withSessions(); track card.id) {
          <section
            appSidebarAgentGroup
            [host]="host()"
            [card]="card"
            [section]="sections().get(sectionId(card.id))"
            [deleting]="deleting().has(card.id)"
            [presented]="presented()"
            [menu]="actions"
            (contextMenu)="openContextMenu($event, card.id)"
            (focusin)="window.focus(card.id)"
          ></section>
        }
        @if (sections().get("agent:multi"); as section) {
          <app-session-section [host]="host()" [section]="section" />
        }
        <div #list class="sidebar-agent-roster__window" [style.height]="window.height()">
          @for (entry of window.rows(); track entry.row.id) {
            <section
              appSidebarAgentGroup
              [host]="host()"
              [card]="entry.row"
              [top]="entry.top"
              [deleting]="deleting().has(entry.row.id)"
              [presented]="presented()"
              [menu]="actions"
              (contextMenu)="openContextMenu($event, entry.row.id)"
              (focusin)="window.focus(entry.row.id)"
            ></section>
          }
        </div>
        <app-menu
          #actions
          transient
          panelClass="sidebar-customize-menu sidebar-agent-roster__menu"
          [placement]="contextFor() ? 'bottom-start' : 'bottom-end'"
          [label]="'agentsHome.agentOptions' | t: { agent: menuCard()?.name ?? '' }"
          [items]="items"
          (beforeShow)="beforeMenu()"
          (openChange)="menuChanged($event)"
          (itemSelect)="run($event.detail.id)"
        />
        <ng-template #spinner><app-spinner /></ng-template>
      </div>
    </app-session-list-frame>
  `,
  styleUrls: ["./styles/agent-roster.css", "./styles/pinned-agents.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAgentRoster {
  readonly host = input.required<RosterHost>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly changes = inject(ChangeDetectorRef);
  private readonly menu = viewChild.required(Menu);
  private readonly spinner = viewChild.required<TemplateRef<MenuItemContext>>("spinner");
  private readonly roster = viewChild.required<ElementRef<HTMLElement>>("roster");
  private readonly list = viewChild<ElementRef<HTMLElement>>("list");
  private readonly read = ownerReader(this.host, () => undefined);

  protected readonly presented = this.read(
    (owner) =>
      owner.navigationVisible && owner.navigationView === "sessions" && !owner.contextualSidebar,
  );
  private readonly liveCards = this.read((owner) => readRosterCards(owner, this.context));
  protected readonly cards = parkedSignal(this.liveCards, this.presented);
  private readonly liveState = this.read(
    ({ sessionData: { rosterLoadFailed, rosterSnapshot } }) => ({
      failed: Boolean(
        rosterLoadFailed || rosterSnapshot?.error || rosterSnapshot?.subscriptionError,
      ),
      loading: rosterSnapshot?.loading === true,
    }),
    (a, b) => a.failed === b.failed && a.loading === b.loading,
  );
  protected readonly state = parkedSignal(this.liveState, this.presented);
  protected readonly sections = parkedSignal(
    () =>
      new Map(
        this.host()
          .list()
          .sections.filter((section) => section.totalRowCount > 0)
          .map((section) => [section.id, section]),
      ),
    this.presented,
  );
  private readonly preferences = storeSignal(
    this.context.navigation,
    () => this.context.navigation.snapshot.pinnedAgentIds,
  );
  private readonly pinnedIds = parkedSignal(() => new Set(this.preferences()), this.presented);
  private readonly agents = storeSignal(this.context.agents, () => ({
    isDeleting: (id: string) => this.context.agents.isDeleting(id),
  }));
  private readonly gateway = storeSignal(this.context.gateway, () => ({}));
  protected readonly deleting = computed(() => {
    const { isDeleting } = this.agents();
    return new Set(this.cards().flatMap(({ id }) => (isDeleting(id) ? id : [])));
  });

  protected readonly sectionId = (agentId: string) => `agent:${agentId}:recent` as const;
  protected readonly pinned = computed(() =>
    this.cards().filter((card) => this.pinnedIds().has(card.id)),
  );
  protected readonly withSessions = computed(() =>
    this.cards().filter((card) => this.sections().has(this.sectionId(card.id))),
  );
  /** Only these have one height, so only these can be left out while they are off screen. */
  private readonly rest = computed(() =>
    this.cards().filter(
      (card) => !this.pinnedIds().has(card.id) && !this.sections().has(this.sectionId(card.id)),
    ),
  );
  private readonly currentId = ownerReader(
    this.host,
    this.cards,
  )((owner, cards) =>
    cards.find((card) => showsSession(owner, owner.selectedAgentMainSessionKey(card.id))),
  );
  protected readonly window = createRosterWindow({
    rows: this.rest,
    activeId: () => this.currentId()?.id,
    scroll: () => this.host().scroll,
    list: () => this.list()?.nativeElement,
  });

  /** The agent of a menu that was opened with a right click. */
  protected readonly contextFor = signal<string | null>(null);
  protected readonly menuCard = computed(() => {
    const id = this.contextFor() ?? this.menu().trigger()?.dataset["agentMenu"];
    return this.cards().find((card) => card.id === id);
  });
  protected readonly items = (): MenuItem[] => {
    const card = this.menuCard();
    return card ? this.itemsFor(card) : [];
  };
  /** The links to an agent before it was pinned or unpinned, which moves it. */
  private moved: { id: string; links: readonly Element[] } | undefined;

  constructor() {
    afterNextRender(() => {
      this.menu().overlay.surface.dataset["chatAutotypeExempt"] = "";
    });
    // A menu goes with its agent, and does not stay over another view.
    afterRenderEffect(() => {
      if (this.menu().isOpen() && (!this.menuCard() || !this.presented())) {
        untracked(() => this.menu().close("none"));
      }
    });
    afterRenderEffect(() => {
      this.pinned();
      this.window.rows();
      untracked(() => this.focusMoved());
    });
  }

  protected retry(): void {
    void this.host().owner.sessionData.refreshSidebarSessions();
  }

  protected openContextMenu(event: MouseEvent | KeyboardEvent, id: string): void {
    const row = event.currentTarget;
    const link = row instanceof Element ? row.querySelector<HTMLElement>("[data-agent-id]") : null;
    handleContextMenuEvent(event, link, (anchor, x, y) => {
      this.host().owner.dismissTransientMenus();
      this.menu().close("none");
      this.contextFor.set(id);
      // The menu reads its placement as it opens.
      this.changes.detectChanges();
      if (!this.menu().openAt({ x, y }, { returnTarget: anchor ?? undefined })) {
        this.contextFor.set(null);
      }
    });
  }

  protected beforeMenu(): void {
    if (!this.contextFor()) {
      this.host().owner.dismissTransientMenus();
    }
  }

  protected menuChanged(open: boolean): void {
    if (!open) {
      this.contextFor.set(null);
    }
  }

  protected run(id: string): void {
    const card = this.menuCard();
    const { context } = this;
    if (!card) {
      return;
    }
    switch (id) {
      case "pin":
        this.moved = { id: card.id, links: this.linksTo(card.id) };
        this.window.focus(card.id);
        togglePinnedAgent(context.navigation, card.id);
        break;
      case "sessions":
        context.agentSelection.setScope(card.id);
        this.host().owner.onNavigate?.("sessions");
        break;
      case "create-template":
        templateCreatorAction(context, card.id)?.();
        break;
      case "settings":
        context.navigate("agents", {
          pathname: pathForAgentPanel(card.id, null, context.basePath),
        });
        break;
      case "delete":
        void deleteAgent(context, card);
        break;
    }
  }

  private itemsFor({ id }: RosterCard): MenuItem[] {
    this.gateway();
    const pinned = this.pinnedIds().has(id);
    const deleting = this.deleting().has(id);
    const template = canCreateTemplateDraft(this.context)
      ? [
          {
            id: "create-template",
            label: t("templatesDraft.title"),
            class: ITEM_CLASS,
            icon: iconFor("share"),
          },
        ]
      : [];
    return [
      {
        id: "pin",
        label: t(pinned ? "nav.unpin" : "nav.pin"),
        class: pinned ? `${ITEM_CLASS} sidebar-agent-roster__pin--pinned` : ITEM_CLASS,
        icon: iconFor("pin"),
      },
      {
        id: "sessions",
        label: t("agentsHome.viewSessions"),
        class: ITEM_CLASS,
        icon: iconFor("listTree"),
      },
      ...template,
      { id: "settings", label: t("nav.settings"), class: ITEM_CLASS, icon: iconFor("settings") },
      {
        id: "delete",
        label: t("common.delete"),
        class: ITEM_CLASS,
        icon: deleting ? this.spinner() : iconFor("trash"),
        variant: "danger",
        disabled: deleting || !canDeleteAgent(this.context, id),
        attributes: { "aria-busy": deleting || undefined },
      },
    ];
  }

  private linksTo(id: string): Element[] {
    return [...this.roster().nativeElement.querySelectorAll(`[data-agent-id="${CSS.escape(id)}"]`)];
  }

  /** The agent is in another part of the roster now, and takes the focus along. */
  private focusMoved(): void {
    const { moved } = this;
    const link = moved && this.linksTo(moved.id).find((element) => !moved.links.includes(element));
    if (link instanceof HTMLElement) {
      this.moved = undefined;
      link.focus();
    }
  }
}
