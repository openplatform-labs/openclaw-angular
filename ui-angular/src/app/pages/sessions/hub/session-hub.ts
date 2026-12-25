import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type Signal,
  ViewEncapsulation,
} from "@angular/core";
import { type SessionHubTab, sessionHubTabs } from "@ui/pages/sessions/session-hub-tabs.ts";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { HubPageTabs } from "../../../shared/settings-kit/hub-page-header";

export type { SessionHubTab };

/** The pages that Sessions, Projects and Worktrees reach through each other's tabs. */
export function injectSessionHub(active: SessionHubTab): {
  readonly tabs: Signal<HubPageTabs<SessionHubTab>>;
  readonly open: (tab: SessionHubTab) => void;
} {
  const context = inject(APPLICATION_CONTEXT);
  const hub = () => sessionHubTabs(active, (tab) => context.navigate(tab));
  return {
    tabs: computed(() => {
      i18nRevision();
      const { id, items, ariaLabel } = hub();
      return { id, label: ariaLabel, items };
    }),
    open: (tab) => hub().onSelect(tab),
  };
}

/**
 * The frame of a page of the hub, a toolbar above a list of rows:
 *
 *     <section appSessionHub aria-label="…">
 *       <div class="sessions-controls" role="toolbar">…</div>
 *       <div class="session-list">…</div>
 *     </section>
 *
 * It brings the styles of these classes, and those of `.session-row` and its parts.
 */
@Component({
  selector: "section[appSessionHub]",
  template: `<ng-content />`,
  styleUrls: ["./styles/hub.css", "./styles/rows.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "sessions-hub" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionHub {}
