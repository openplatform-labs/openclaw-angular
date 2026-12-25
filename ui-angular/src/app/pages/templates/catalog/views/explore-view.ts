import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { PLUGINS_HUB_PANEL_ID } from "@ui/pages/plugins/plugins-hub.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { templateCategoryIcon } from "../../../../shared/cards/category-icons";
import {
  CatalogChip,
  CatalogChips,
  CatalogSection,
} from "../../../../shared/settings-kit/catalog-discovery";
import { SettingsPage } from "../../../../shared/settings-kit/settings-page";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { SearchField } from "../../../../shared/ui/search-field";
import {
  CatalogCardTemplate,
  CatalogShelf,
  PluginCatalogGrid,
} from "../../../plugins/discovery/catalog-grid";
import { PluginCatalogSkeleton } from "../../../plugins/discovery/catalog-skeleton";
import { PluginsHubHeader } from "../../../plugins/hub/plugins-hub-header";
import { TemplateUploadView } from "../../import/views/upload-view";
import { TEMPLATES_SKELETON, type TemplateShelf } from "../templates-explore";
import { TemplatesPageService } from "../templates-page.service";
import { TEMPLATES_CATALOG } from "./catalog.token";
import { TemplatesOverviewSkeleton } from "./explore-skeleton";
import { TemplateCard } from "./template-card";

registerEnglishCatalog(registerTemplatesEnglish);
registerEnglishCatalog(registerPluginManagementEnglish);

/** Search, categories and the templates that match. */
@Component({
  selector: "app-templates-explore",
  imports: [
    CatalogCardTemplate,
    CatalogChip,
    CatalogChips,
    CatalogSection,
    CatalogShelf,
    CdsButton,
    InlineAlert,
    PluginCatalogGrid,
    PluginCatalogSkeleton,
    PluginsHubHeader,
    SearchField,
    SettingsPage,
    TemplateCard,
    TemplatesOverviewSkeleton,
    TemplateUploadView,
    TranslatePipe,
  ],
  templateUrl: "./explore-view.html",
  styleUrl: "./explore-view.css",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatesExploreView {
  protected readonly service = inject(TemplatesPageService);
  protected readonly explore = this.service.createExplore(inject(TEMPLATES_CATALOG).openDetails);
  protected readonly state = this.explore.state;
  protected readonly resultOutlines = TEMPLATES_SKELETON.results.cards;
  protected readonly categoryIcon = templateCategoryIcon;
  protected readonly panel = computed(() => ({
    id: PLUGINS_HUB_PANEL_ID,
    labelledBy: this.service.hubTabs().length > 0 ? "plugins-tab-templates" : null,
  }));

  protected items(shelf: TemplateShelf) {
    return shelf.entries.map((entry) => ({ id: entry.packageName, entry }));
  }
}
