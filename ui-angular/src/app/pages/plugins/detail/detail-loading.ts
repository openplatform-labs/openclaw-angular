import { ChangeDetectionStrategy, Component, computed, ViewEncapsulation } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { PluginMetadata } from "./metadata";

registerEnglishCatalog(registerPluginManagementEnglish);

/** Where the content of the package will be. */
@Component({
  selector: "app-plugin-detail-loading-cards",
  template: `
    <div class="skeleton"></div>
    <div class="skeleton"></div>
  `,
  host: { "aria-hidden": "true" },
  styles: `
    :host {
      display: grid;
      gap: 12px;
    }

    .skeleton {
      height: 90px;
    }

    @media (forced-colors: active) {
      .skeleton {
        outline: 1px solid GrayText;
        outline-offset: -1px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginDetailLoadingCards {}

/** Picture, name and publisher before they are known. */
@Component({
  selector: "app-plugin-detail-loading-hero",
  template: `
    <div class="plugin-catalog-detail__icon skeleton"></div>
    <div class="plugin-catalog-detail__heading">
      <div class="plugin-catalog-detail__loading-title skeleton"></div>
      <div class="plugin-catalog-detail__loading-publisher skeleton"></div>
    </div>
  `,
  styleUrls: ["./styles/shell.css", "./styles/loading.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "plugin-catalog-detail__hero", "aria-hidden": "true" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginDetailLoadingHero {}

/** The page of a plugin of which only the address is known. */
@Component({
  selector: "app-plugin-detail-loading",
  imports: [PluginDetailLoadingCards, PluginDetailLoadingHero, PluginMetadata],
  template: `
    <div class="plugin-catalog-detail__back skeleton" aria-hidden="true"></div>
    <app-plugin-detail-loading-hero />
    <div class="plugin-catalog-detail__content">
      <app-plugin-detail-loading-cards class="plugin-catalog-detail__main" />
      <aside class="plugin-catalog-detail__sidebar"><app-plugin-metadata loading /></aside>
    </div>
  `,
  styleUrls: ["./styles/shell.css", "./styles/loading.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "plugin-catalog-detail plugin-catalog-detail--rail plugin-catalog-detail--loading",
    role: "region",
    "aria-busy": "true",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginDetailLoading {
  protected readonly label = computed(() => t("pluginsPage.detailLoading"));
}
