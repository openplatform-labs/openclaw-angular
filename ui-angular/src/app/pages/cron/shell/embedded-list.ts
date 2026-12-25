import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SidebarAutomations } from "../../../shell/sidebar/views/sidebar-automations";
import { viewHost } from "../../../shell/sidebar/views/sidebar-view-host";

/** The list of the sidebar as a page, for the apps that show this page without the sidebar. */
@Component({
  selector: "app-cron-embedded-list",
  imports: [SidebarAutomations],
  template: `<app-sidebar-automations [host]="host" />`,
  host: { class: "cron-overview-list" },
  styles: `
    :host {
      --sidebar-group-gap: var(--space-4);
      --sidebar-inset: 8px;
      --sidebar-lead: 20px;
      --sidebar-row-gap: 8px;

      display: block;
      max-width: 480px;
      padding: var(--space-2) var(--space-2) var(--space-4);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronEmbeddedList {
  private readonly app = inject(APPLICATION_CONTEXT);

  protected readonly host = viewHost(() => ({
    basePath: this.app.basePath,
    activeRouteId: "cron" as const,
    onNavigate: this.app.navigate,
  }));
}
