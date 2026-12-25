import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Spinner } from "../../../shared/ui/spinner";
import { ChildSessionLoadError } from "./child-session-load-error";
import { PinnedSessionSection } from "./pinned-session-section";
import { SessionListError } from "./session-list-error";
import { ownerReader, type SessionListHost } from "./session-list-host";

/**
 * What stands above every list of sessions: the start of the agent, errors, the place to drop a
 * child session out of its parent, and the pinned sessions. The list itself is the content.
 */
@Component({
  selector: "app-session-list-frame",
  imports: [ChildSessionLoadError, PinnedSessionSection, SessionListError, Spinner, TranslatePipe],
  template: `
    @if (startingUp()) {
      <div
        class="sidebar-session-empty-hint sidebar-session-empty-hint--startup"
        role="status"
        aria-live="polite"
      >
        <app-spinner />
        {{ "agentStartup.short" | t }}
      </div>
    }
    @for (key of homeLoadKeys(); track key) {
      <app-child-session-load-error [host]="host()" [parentKey]="key" />
    }
    @if (drag().child) {
      <div class="sidebar-session-root-drop" data-session-root-drop="" role="status">
        {{ "sessionsView.moveToTopLevel" | t }}
      </div>
    }
    <app-session-list-error [host]="host()" />
    <app-pinned-session-section [host]="host()" />
    <ng-content />
  `,
  styleUrl: "./styles/list.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sidebar-sessions",
    "[class.sidebar-sessions--removal-drop]": "drag().removal",
    "(dragover)": "host().owner.sessionOrganizer.handleSessionListDragOver($event)",
    "(dragleave)": "host().owner.sessionOrganizer.handleSessionListDragLeave($event)",
    "(drop)": "host().owner.sessionOrganizer.handleSessionListDrop($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionListFrame {
  readonly host = input.required<SessionListHost>();

  private readonly read = ownerReader(this.host, () => undefined);

  protected readonly startingUp = this.read(
    ({ sessionData, sidebarSnapshot }) => sessionData.sessionsStartingUp && !sidebarSnapshot,
  );
  protected readonly drag = this.read(
    ({ sessionOrganizer }) => ({
      child: sessionOrganizer.isDraggingChildSession,
      removal: sessionOrganizer.sessionListRemovalDrop,
    }),
    (a, b) => a.child === b.child && a.removal === b.removal,
  );
  /** Children of the home session have no row of their own above them. */
  protected readonly homeLoadKeys = this.read((owner): readonly string[] => {
    const home = owner.sidebarAgentsMode === "roster" ? null : owner.mainSessionRow();
    if (!home) {
      return [];
    }
    const { childLoadParentKeys } = owner.projectHomeSession(home, owner.expandedAgentId());
    return childLoadParentKeys?.length ? childLoadParentKeys : [home.key];
  });
}
