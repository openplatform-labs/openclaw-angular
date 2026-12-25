import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SidebarNewSessionAction } from "../frame/new-session-link";
import { SidebarCollapseToggle } from "../frame/sidebar-collapse-toggle";
import type { SidebarHost } from "../frame/sidebar-context";
import { SidebarPanelFilter } from "../frame/sidebar-panel-filter";
import type { SessionListOwner } from "./session-list-host";
import { SidebarOwnerPicker } from "./sidebar-owner-picker";

/** How many filters hide sessions, for the dot at the filter button. */
export function countSidebarSessionFilters({
  sessionsStatusFilter,
}: Pick<SessionListOwner, "sessionsStatusFilter">): number {
  return Number(sessionsStatusFilter !== "active");
}

/**
 * What stands above the session list: whose sessions they are, the filters, and the buttons that
 * collapse the sidebar and start a session. Only below AppSidebar.
 */
@Component({
  selector: "app-session-list-toolbar",
  imports: [
    SidebarCollapseToggle,
    SidebarNewSessionAction,
    SidebarOwnerPicker,
    SidebarPanelFilter,
    TranslatePipe,
  ],
  template: `
    <app-sidebar-owner-picker [host]="host()" />
    <app-sidebar-panel-filter
      menu="sessionSort"
      [menus]="host().menus"
      [filtered]="filter().count > 0"
      [title]="'chat.sidebar.sortSessions' | t"
      [label]="('chat.sidebar.sortSessions' | t) + ' · ' + status()"
      [description]="('sessionsView.status' | t) + ': ' + status()"
    />
    <openclaw-sidebar-collapse-toggle (toggle)="host().owner.onToggleSidebar?.()" />
    <app-sidebar-new-session-action
      linkClass="sidebar-session-toolbar__button sidebar-new-session"
    />
  `,
  styleUrl: "./styles/section-actions.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionListToolbar {
  readonly host = input.required<SidebarHost>();

  protected readonly filter = computed(
    () => {
      const host = this.host();
      return host.select((owner) => ({
        count: countSidebarSessionFilters(owner),
        status: owner.sessionsStatusFilter,
      }))();
    },
    { equal: (a, b) => a.count === b.count && a.status === b.status },
  );
  protected readonly status = computed(() => {
    const { status } = this.filter();
    return t(status === "active" ? "common.active" : `sessionsView.${status}`);
  });
}
