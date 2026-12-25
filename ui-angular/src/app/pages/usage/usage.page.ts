import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from "@angular/core";
import { registerUsageEnglish } from "@ui/i18n/locales/en-usage.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { HubPageHeader } from "../../shared/settings-kit/hub-page-header";
import { mediaQuery, NARROW } from "../../shared/settings-kit/media-query";
import { SettingsPage, SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { UsageAgentScope } from "./shell/agent-scope";
import { UsagePhoneActions } from "./shell/phone-actions";
import { UsageView } from "./shell/usage-view";
import { UsagePageStore } from "./state/usage-page.store";

registerEnglishCatalog(registerUsageEnglish);

/** Tokens, cost and activity of the sessions, and what the providers report about their plans. */
@Component({
  selector: "app-usage-page",
  imports: [
    HubPageHeader,
    InlineAlert,
    SettingsPage,
    SettingsWorkspace,
    UsageAgentScope,
    UsagePhoneActions,
    UsageView,
  ],
  providers: [UsagePageStore],
  template: `
    <app-hub-page-header active="usage" docsUrl="https://docs.openclaw.ai/concepts/usage-tracking">
      @if (store.canRead()) {
        <ng-container ngProjectAs="[data-header-action]">
          @if (phone()) {
            <app-usage-phone-actions />
          } @else {
            <app-usage-agent-scope />
          }
        </ng-container>
      }
    </app-hub-page-header>
    <app-settings-workspace>
      @if (store.canRead()) {
        <app-usage-view [phone]="phone()" />
      } @else {
        <app-settings-page wide>
          <app-inline-alert tone="warning">{{ store.deniedMessage() }}</app-inline-alert>
        </app-settings-page>
      }
    </app-settings-workspace>
  `,
  styles: `
    /* The title and the button of the header stay in one row on a phone. */
    @media (max-width: 640px) {
      app-hub-page-header.hub-page-header--untabbed {
        grid-template-areas: "title actions";
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: start;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsagePage {
  readonly routeId = input.required<string>();
  protected readonly store = inject(UsagePageStore);
  protected readonly phone = mediaQuery(NARROW);

  constructor() {
    // Only until the first answer. Later the page says by itself that it loads.
    const opening = linkedSignal<boolean, boolean>({
      source: this.store.report.showSkeleton,
      computation: (loading, previous) => loading && previous?.value !== false,
    });
    const status = computed((): RoutePageStatus => ({ kind: opening() ? "pending" : "ready" }));
    inject(ROUTE_PAGE, { optional: true })?.connect({
      status,
      reload: () => this.store.refresh(),
    });
  }
}
