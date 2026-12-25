import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import { SessionGlyph, sessionRunVisibility } from "../../../shared/session-view/session-glyph";
import { showsSession, type RosterCard, type RosterHost } from "./roster-host";
import { ownerReader } from "./sidebar-view-host";

/** A pinned agent above the roster. Its tooltip has the last thing that the agent said. */
@Component({
  selector: "div[appSidebarPinnedAgent]",
  imports: [AgentIdentityAvatar, SessionGlyph, Tooltip, TranslatePipe],
  template: `
    <a
      class="sidebar-pinned-agent__link"
      [attr.data-agent-id]="card().id"
      [attr.href]="card().href"
      [attr.aria-label]="card().name"
      [attr.aria-current]="current() ? 'page' : null"
      [appTooltip]="details"
      [appTooltipOptions]="{ placement: 'right-start', class: 'sidebar-pinned-agent__tooltip' }"
      (click)="open($event)"
    >
      <span class="sidebar-pinned-agent__avatar" aria-hidden="true">
        <app-session-glyph circular [running]="card().activeNow" [runVisibility]="runVisibility">
          <openclaw-agent-identity-avatar [agent]="card()" />
        </app-session-glyph>
      </span>
      <span class="sidebar-pinned-agent__name">{{ card().name }}</span>
    </a>
    <ng-template #details>
      <span class="sidebar-pinned-agent__card">
        <span class="sidebar-pinned-agent__card-header">
          <span class="sidebar-pinned-agent__avatar" aria-hidden="true">
            <openclaw-agent-identity-avatar [agent]="card()" />
          </span>
          <span>{{ card().name }}</span>
        </span>
        <span class="sidebar-pinned-agent__preview">{{
          card().assistantPreview ||
            ((loading() ? "common.loading" : "agentsHome.noAssistantMessage") | t)
        }}</span>
      </span>
    </ng-template>
  `,
  styleUrl: "./styles/pinned-agents.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sidebar-pinned-agent session-row-host",
    "[attr.data-pinned-agent]": "card().id",
    "(contextmenu)": "contextMenu.emit($event)",
    "(keydown)": "contextMenu.emit($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPinnedAgent {
  readonly host = input.required<RosterHost>();
  readonly card = input.required<RosterCard>();
  readonly loading = input(false);
  readonly contextMenu = output<MouseEvent | KeyboardEvent>();

  protected readonly runVisibility = sessionRunVisibility;
  private readonly mainKey = computed(() => this.card().mainKey);
  protected readonly current = ownerReader(this.host, this.mainKey)(showsSession);

  protected open(event: MouseEvent): void {
    handleNavigationClick(event, () => this.host().owner.openMainSession(this.card().id));
  }
}
