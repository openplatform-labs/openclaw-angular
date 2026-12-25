import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { readConfigValue } from "@ui/pages/search/search-config.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ConfigNode } from "../../../shared/config-form/config-node";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { searchConfigFields, searchFieldParams } from "../state/search-config-fields";
import { SEARCH_CONFIG_PATH, SearchPageStore } from "../state/search-page.store";

/** Limits and times of every search, whichever provider answers. */
@Component({
  selector: "app-search-advanced",
  imports: [ConfigNode, SettingsDisclosure, TranslatePipe],
  template: `
    @if (fields().length) {
      <app-settings-disclosure
        class="config-advanced-disclosure"
        setting="search.advanced"
        [label]="'searchPage.advanced' | t"
      >
        @for (field of fields(); track field.key) {
          <app-config-node [params]="field.params" />
        }
      </app-settings-disclosure>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchAdvanced {
  private readonly store = inject(SearchPageStore);
  private readonly scope = this.store.scope();

  protected readonly fields = computed(() =>
    searchConfigFields(this.store, {
      schema:
        this.store.schema().root?.properties?.["tools"]?.properties?.["web"]?.properties?.[
          "search"
        ],
      path: [...SEARCH_CONFIG_PATH],
      value: asNullableRecord(readConfigValue(this.store.config(), SEARCH_CONFIG_PATH)),
      commit: (path, value) => this.store.patch(this.scope, path, value),
    })
      .filter(({ property }) => property !== "enabled" && property !== "provider")
      .map((field) => ({ key: JSON.stringify(field.path), params: searchFieldParams(field) })),
  );
}
