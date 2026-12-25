import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { registerDebugEnglish } from "@ui/i18n/locales/en-debug.ts";
import { formatTimeMs } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { JsonView } from "../../shared/content-views/json-view";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsRow } from "../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsStatus } from "../../shared/settings-kit/settings-status";
import { Button } from "../../shared/ui/button";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { DebugPageStore } from "./state/debug-page.store";
import { bindDebugPaneHistory, type PaneHistory } from "./state/pane-history";
import { DebugLanes } from "./view/debug-lanes";
import { DebugRpc } from "./view/debug-rpc";

registerEnglishCatalog(registerDebugEnglish);

/** What the gateway reports about itself, a form for any of its methods, and its latest events. */
@Component({
  selector: "app-debug-page",
  imports: [
    Button,
    DebugLanes,
    DebugRpc,
    JsonView,
    SettingsEmpty,
    SettingsPage,
    SettingsPageHeader,
    SettingsRow,
    SettingsSection,
    SettingsStatus,
    SettingsWorkspace,
    TranslatePipe,
  ],
  providers: [DebugPageStore],
  templateUrl: "./debug.page.html",
  styles: `
    :host {
      display: block;
    }

    /* An error of one or two lines takes the place of the description and moves nothing. */
    .debug-read-feedback {
      display: block;
      min-block-size: 2lh;

      > [role="alert"] > app-settings-status {
        vertical-align: top;
      }
    }

    app-json-view {
      width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugPage {
  readonly routeId = input.required<string>();
  protected readonly store = inject(DebugPageStore);
  private readonly lanes = viewChild.required(DebugLanes);
  private readonly models = viewChild.required("models", { read: ElementRef<HTMLElement> });

  protected readonly snapshots = computed(() => {
    const { status, health, heartbeat } = this.store.data();
    return [
      { id: "status", title: t("debug.status"), value: status ?? {} },
      { id: "health", title: t("debug.health"), value: health ?? {} },
      { id: "heartbeat", title: t("debug.lastHeartbeat"), value: heartbeat ?? {} },
    ];
  });

  constructor() {
    const status = computed((): RoutePageStatus => ({ kind: "ready" }));
    inject(ROUTE_PAGE, { optional: true })?.connect({
      status,
      reload: () => this.store.refresh(),
    });
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let history: PaneHistory | undefined;
    afterNextRender(() => {
      history = bindDebugPaneHistory({
        host,
        panes: () => ({
          lanes: this.lanes().pane().nativeElement,
          models: this.models().nativeElement.querySelector("pre"),
        }),
        scope: () => this.store.historyScope(),
        ready: () => this.store.historyReady(),
      });
      this.store.attachHistory(history);
    });
    inject(DestroyRef).onDestroy(() => history?.stop());
  }

  /** Empty for a time that is no date. */
  protected eventTime(ts: number): string {
    return formatTimeMs(ts, undefined, "");
  }
}
