import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from "@angular/core";
import { isNativeEmbedHost } from "@ui/app/native-web-chrome.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { storeSignal } from "../../core/state/store-signal";
import { AgentScopeControl } from "../../shared/identity/agent-scope-control";
import { HubPageHeader } from "../../shared/settings-kit/hub-page-header";
import { SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { AutomationsFilter } from "../../shell/sidebar/views/automations-filter";
import { createCronInventory } from "../../shell/sidebar/views/cron-inventory";
import type { CronProps } from "./cron-props";
import { CronView } from "./shell/cron-view";
import { CronPageStore, prefetchCronInventory } from "./state";

registerEnglishCatalog(registerCronEnglish);

@Component({
  selector: "app-cron-page",
  imports: [AgentScopeControl, AutomationsFilter, CronView, HubPageHeader, SettingsWorkspace],
  providers: [CronPageStore],
  template: `
    @if (listsJobs) {
      <app-hub-page-header active="cron" docsUrl="https://docs.openclaw.ai/automation/cron-jobs">
        <openclaw-agent-scope-control
          data-header-action
          [agents]="props().agentsList?.agents ?? []"
          [selection]="store.agentSelection"
          [selectedId]="agentId()"
        />
        <app-automations-filter data-header-action />
      </app-hub-page-header>
    }
    <app-settings-workspace>
      <app-cron-view [props]="props()" />
    </app-settings-workspace>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronPage {
  readonly routeId = input.required<string>();

  protected readonly store = inject(CronPageStore);
  /** The apps show this page without the sidebar, and with it without the list. */
  protected readonly listsJobs = isNativeEmbedHost();
  protected readonly agentId = storeSignal(
    this.store.agentSelection,
    () => this.store.agentSelection.state.scopeId,
  );
  private readonly automations = createCronInventory(this.agentId);
  protected readonly props = computed((): CronProps => ({
    ...this.store.view(),
    listsJobs: this.listsJobs,
    runsInProgress: (this.automations.inventory()?.jobs ?? []).filter(
      (job) => job.runningAtMs !== undefined,
    ),
  }));

  constructor() {
    const route = inject(ROUTE_PAGE, { optional: true });
    // The page says itself what is still missing: the list, the runs and the open automation.
    route?.connect({
      status: signal<RoutePageStatus>({ kind: "ready" }),
      reload: () => this.store.actions.onRefresh(),
    });
    if (route && !route.location().search) {
      const arrival = new AbortController();
      inject(DestroyRef).onDestroy(() => arrival.abort());
      prefetchCronInventory(this.store, arrival.signal);
    }
  }
}
