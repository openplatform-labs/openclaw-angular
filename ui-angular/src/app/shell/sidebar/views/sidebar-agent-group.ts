import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { parkedSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { Menu } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import { SessionGlyph, sessionRunVisibility } from "../../../shared/session-view/session-glyph";
import { TeamSessionSlots } from "../../../shared/session-view/team-session-slots-view";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import type { RenderableSessionSection } from "../sessions/session-list-host";
import { SessionSection } from "../sessions/session-section";
import { showsSession, type RosterCard, type RosterHost } from "./roster-host";
import { ownerReader } from "./sidebar-view-host";

/** An agent of the roster: the link to its main session, its state, and its other sessions. */
@Component({
  selector: "section[appSidebarAgentGroup]",
  imports: [
    AgentIdentityAvatar,
    IconDirective,
    MenuTrigger,
    SessionGlyph,
    SessionSection,
    Spinner,
    TeamSessionSlots,
    TranslatePipe,
  ],
  template: `
    <div
      class="sidebar-agent-roster__header session-row-host"
      [class.sidebar-agent-roster__header--current]="view().current"
      [class.sidebar-agent-roster__header--sessions]="section()"
      (contextmenu)="contextMenu.emit($event)"
      (keydown)="contextMenu.emit($event)"
    >
      <a
        class="sidebar-agent-roster__row"
        [attr.data-agent-id]="card().id"
        [attr.href]="card().href"
        [attr.aria-current]="view().current ? 'page' : null"
        (click)="open($event)"
      >
        <span class="sidebar-agent-roster__avatar" aria-hidden="true">
          @if (deleting()) {
            <app-spinner />
          } @else {
            <app-session-glyph
              circular
              [running]="card().activeNow"
              [runVisibility]="runVisibility"
            >
              <openclaw-agent-identity-avatar [agent]="card()" />
            </app-session-glyph>
          }
        </span>
        <span class="sidebar-agent-roster__copy">
          <span class="sidebar-agent-roster__name">{{ card().name }}</span>
          @if (card().assistantPreview; as preview) {
            <span class="sidebar-agent-roster__preview">{{ preview }}</span>
          }
          @if (card().activeNow) {
            <span class="sr-only">{{ "agentsHome.working" | t }}</span>
          }
        </span>
      </a>
      <span class="sidebar-agent-roster__signals">
        <app-team-session-slots
          includeChildren
          statusOnly
          [rows]="rows()"
          [groupConflicts]="conflicts()"
        />
      </span>
      <span class="sidebar-agent-roster__actions">
        <button
          type="button"
          class="sidebar-agent-roster__action"
          [attr.data-agent-menu]="card().id"
          [attr.aria-label]="'agentsHome.agentOptions' | t: { agent: card().name }"
          [appMenuTrigger]="menu()"
        >
          <svg [appIcon]="icons.more"></svg>
        </button>
        @if (section(); as section) {
          <button
            type="button"
            class="sidebar-agent-roster__action"
            [attr.aria-label]="'chat.sidebar.agentSessions' | t: { agent: card().name }"
            [attr.aria-expanded]="!view().collapsed"
            (click)="host().owner.toggleSection(section.id)"
          >
            <svg [appIcon]="view().collapsed ? icons.closed : icons.opened"></svg>
          </button>
        }
      </span>
    </div>
    @if (section(); as section) {
      <app-session-section [host]="host()" [section]="section" />
    }
  `,
  styleUrls: ["./styles/agent-roster.css", "./styles/agent-roster-actions.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sidebar-agent-roster__group",
    "[class.sidebar-agent-roster__group--windowed]": "top() !== undefined",
    "[style.top]": "top()",
    "[attr.data-agent-group]": "card().id",
    "[attr.aria-label]": "card().name",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAgentGroup {
  readonly host = input.required<RosterHost>();
  readonly card = input.required<RosterCard>();
  /** The sessions beside the main one. */
  readonly section = input<RenderableSessionSection>();
  readonly deleting = input(false);
  /** Distance from the top of a windowed list. */
  readonly top = input<string>();
  /** While the sidebar shows something else, the row keeps what it had. */
  readonly presented = input(true);
  /** The menu of all agents. It finds the agent by `data-agent-menu` on its trigger. */
  readonly menu = input.required<Menu>();
  readonly contextMenu = output<MouseEvent | KeyboardEvent>();

  protected readonly runVisibility = sessionRunVisibility;
  protected readonly icons = {
    more: iconFor("moreHorizontal"),
    opened: iconFor("chevronDown"),
    closed: iconFor("chevronRight"),
  };

  private readonly read = ownerReader(this.host, () => ({
    id: this.card().id,
    sectionId: this.section()?.id,
  }));
  protected readonly view = this.read(
    (owner, { id, sectionId }) => ({
      current: showsSession(owner, owner.selectedAgentMainSessionKey(id)),
      collapsed: sectionId !== undefined && owner.collapsedSessionSections.has(sectionId),
    }),
    (a, b) => a.current === b.current && a.collapsed === b.collapsed,
  );
  private readonly liveMain = this.read((owner, { id }) => owner.visibleHomeSession(id));
  private readonly main = parkedSignal(this.liveMain, this.presented);
  protected readonly rows = computed(() => {
    const main = this.main();
    return [...(main ? [main] : []), ...(this.section()?.rows ?? [])];
  });
  protected readonly conflicts = computed(() =>
    this.rows().reduce((count, row) => count + (row.workspaceConflictCount ?? 0), 0),
  );

  protected open(event: MouseEvent): void {
    const { owner } = untracked(this.host);
    handleNavigationClick(event, () => owner.openMainSession(this.card().id));
  }
}
