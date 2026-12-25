import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerLogsEnglish } from "@ui/i18n/locales/en-logs.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CdsButton } from "../../shared/carbon/elements/button";
import { PanelRefreshStatus } from "../../shared/panel/refresh-status";
import { mediaQuery, NARROW } from "../../shared/settings-kit/media-query";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsStatus } from "../../shared/settings-kit/settings-status";
import { RefreshButton } from "../../shared/ui/refresh-button";
import { reportShellLayout } from "../../shell/frame/page-layout";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { LogsStore } from "./state/logs.store";
import { LogStream } from "./view/log-stream";
import { LogsToolbar } from "./view/logs-toolbar";

registerEnglishCatalog(registerLogsEnglish);

/** The end of the log file of the gateway, read every two seconds while the page is visible. */
@Component({
  selector: "app-logs-page",
  imports: [
    CdsButton,
    LogsToolbar,
    LogStream,
    PanelRefreshStatus,
    RefreshButton,
    SettingsPage,
    SettingsPageHeader,
    SettingsStatus,
    SettingsWorkspace,
    TranslatePipe,
  ],
  providers: [LogsStore],
  template: `
    <app-settings-page-header [heading]="'tabs.logs' | t" [subtitle]="'gatewayLogs.subtitle' | t">
      @if (!phone()) {
        <ng-container ngProjectAs="[data-page-action]">
          <app-refresh-button
            [label]="'common.refresh' | t"
            [busy]="store.loading()"
            [disabled]="!store.connected() || store.pending()"
            (refresh)="store.refresh()"
          />
          <cds-button
            kind="tertiary"
            size="sm"
            [disabled]="!store.canExport()"
            (click)="store.exportRows()"
            >{{ store.exportLabel() }}</cds-button
          >
        </ng-container>
      }
    </app-settings-page-header>
    <app-settings-workspace fillHeight>
      <app-settings-page wide>
        <app-panel-refresh-status class="logs-refresh-status" [status]="store.status()" />
        <div class="logs-layout">
          <app-logs-toolbar />
          <div class="settings-group logs-card"><app-log-stream /></div>
          <div class="logs-footer">
            @if (store.file(); as file) {
              <span class="logs-footer__file">{{ "gatewayLogs.file" | t: { file } }}</span>
            }
            @if (store.truncated()) {
              <app-settings-status kind="warn" [label]="'gatewayLogs.truncated' | t" />
            }
          </div>
        </div>
      </app-settings-page>
    </app-settings-workspace>
  `,
  styleUrl: "./logs.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogsPage {
  readonly routeId = input.required<string>();
  protected readonly store = inject(LogsStore);
  protected readonly phone = mediaQuery(NARROW);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const status = computed((): RoutePageStatus => ({ kind: "ready" }));
    inject(ROUTE_PAGE, { optional: true })?.connect({
      status,
      reload: () => this.store.refresh(),
    });
    reportShellLayout(() => ({ logsPage: true }));
    // The page does not scroll, so an offset of the page before would stay.
    afterNextRender(() => {
      const content = host.closest<HTMLElement>(".content");
      if (content) {
        content.scrollTop = 0;
        content.scrollLeft = 0;
      }
    });
  }
}
