import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { PLUGIN_PREVIEW_SIZE } from "@ui/pages/plugins/plugin-overview-previews.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CatalogPageSentinel } from "../../../shared/cards/catalog-page-sentinel";
import { categoryIcon } from "../../../shared/cards/category-icons";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import {
  CatalogChip,
  CatalogChips,
  CatalogSection,
} from "../../../shared/settings-kit/catalog-discovery";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { iconFor } from "../../../shared/ui/icons";
import { SearchField } from "../../../shared/ui/search-field";
import { PluginRetryError } from "../detail/retry-error";
import type { PluginsPageModel } from "../state/plugins-page-state";
import type { PluginsView } from "../state/plugins-view";
import { PluginCatalogCardView } from "./catalog-card";
import { CatalogCardTemplate, CatalogShelf, PluginCatalogGrid } from "./catalog-grid";
import { CatalogSkeletonCard, outlines, PluginCatalogSkeleton } from "./catalog-skeleton";

registerEnglishCatalog(registerPluginManagementEnglish);

const INTENT_ICONS = {
  all: iconFor("layoutGrid"),
  featured: iconFor("star"),
  trending: iconFor("barChart"),
};

/**
 * The plugin catalog: search, categories, and the plugins as shelves or as one list.
 * `openEntry` names a plugin that was clicked.
 */
@Component({
  selector: "app-plugin-catalog-results",
  imports: [
    CatalogCardTemplate,
    CatalogChip,
    CatalogChips,
    CatalogPageSentinel,
    CatalogSection,
    CatalogShelf,
    CatalogSkeletonCard,
    CdsButton,
    InlineAlert,
    PanelEmptyState,
    PluginCatalogCardView,
    PluginCatalogGrid,
    PluginCatalogSkeleton,
    PluginRetryError,
    SearchField,
    TranslatePipe,
  ],
  templateUrl: "./catalog-results.html",
  styleUrl: "./catalog-results.css",
  host: {
    role: "region",
    class: "plugin-catalog-results plugin-catalog-results--rows",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginCatalogResultsView {
  readonly page = input.required<PluginsPageModel>();
  readonly view = input.required<PluginsView>();
  readonly openEntry = output<string>();

  protected readonly label = computed(() => t("pluginsPage.exploreTitle"));
  protected readonly results = computed(() => this.view().results);
  protected readonly query = computed(() => this.page().discovery.read().query);
  /** Undefined after a further page was read: only the first one can leave a hole. */
  protected readonly initialCount = computed(() => {
    const found = this.results().results();
    if (!found || this.page().discovery.read().reads.more) {
      return undefined;
    }
    return found.split ? found.official.length + found.community.length : found.items.length;
  });

  protected readonly icons = { search: iconFor("search"), plug: iconFor("plug") };
  protected readonly intentIcons = INTENT_ICONS;
  protected readonly categoryIcon = categoryIcon;
  protected readonly preview = PLUGIN_PREVIEW_SIZE;
  protected readonly loadingSections = [
    { id: "featured", title: "pluginsPage.featuredTitle" },
    { id: "trending", title: "pluginsPage.intentTrending" },
  ] as const;
  protected readonly outlines = outlines;
  protected readonly chipOutlines = outlines(22);

  protected viewAll(section: string): void {
    if (section === "featured" || section === "trending") {
      this.view().selectIntent(section);
    } else {
      this.view().selectCategory(section);
    }
  }
}
