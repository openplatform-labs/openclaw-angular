import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { routeStatusKind, searchModelOptions } from "@ui/pages/search/search-config.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ModelPicker } from "../../../shared/model/model-picker";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { SearchPageStore } from "../state/search-page.store";

/** How the chosen agent searches with the chosen model. */
@Component({
  selector: "app-search-route",
  imports: [
    ModelPicker,
    RefreshButton,
    SettingsRow,
    SettingsSection,
    SettingsSelectRow,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    @if (store.status(); as status) {
      <app-settings-section [heading]="'searchPage.route' | t">
        <app-refresh-button
          data-section-action
          [label]="'searchPage.refresh' | t"
          [busy]="store.loading()"
          [disabled]="store.testing() || !store.gateway.connected()"
          (refresh)="store.load()"
        />
        <app-settings-select-row
          setting="search.agent"
          [label]="'searchPage.agent' | t"
          [options]="store.agents()"
          [value]="store.selectedAgent()"
          [disabled]="!store.gateway.connected()"
          [accept]="chooseAgent"
        />
        <app-settings-row
          setting="search.model"
          class="search-model"
          [label]="'searchPage.model' | t"
          [description]="status.model.runtimeLabel"
        >
          <app-model-picker
            [label]="'searchPage.model' | t"
            [options]="models()"
            [value]="store.model()"
            [disabled]="!store.gateway.connected()"
            (valueChange)="store.selectModel($event)"
          />
        </app-settings-row>
        <app-settings-row info [label]="status.route.label" [description]="status.route.reason">
          <app-settings-status [kind]="kind()" [label]="route()" />
        </app-settings-row>
      </app-settings-section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchRoute {
  protected readonly store = inject(SearchPageStore);

  protected readonly models = computed(() => {
    getLocale();
    return searchModelOptions(
      this.store.models(),
      this.store.status()?.defaultModelRef,
      t("searchPage.agentDefault"),
    );
  });
  protected readonly kind = computed(() => {
    const status = this.store.status();
    return status ? routeStatusKind(status) : "muted";
  });
  protected readonly route = computed(() => {
    getLocale();
    const kind = this.store.status()?.route.kind;
    return this.store.loading() || !kind
      ? t("searchPage.loading")
      : t(`searchPage.routeKinds.${kind}`);
  });

  protected readonly chooseAgent = (agent: string): boolean => {
    this.store.selectAgent(agent);
    return false;
  };
}
