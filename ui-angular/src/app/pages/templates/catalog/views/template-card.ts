import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { TemplateCatalogEntry } from "@ui/pages/agents-home/templates-catalog-client.ts";
import { TemplateArtwork } from "../../../../shared/content-views/template-artwork-view";
import { Spinner } from "../../../../shared/ui/spinner";
import { PluginOfficialBadge } from "../../../plugins/parts/plugin-card-parts";
import { templateCard } from "../templates-explore";
import { TEMPLATES_CATALOG } from "./catalog.token";

registerEnglishCatalog(registerTemplatesEnglish);

/** One template of the catalog: `<article appTemplateCard [entry] (open)>`. */
@Component({
  selector: "article[appTemplateCard]",
  imports: [PluginOfficialBadge, Spinner, TemplateArtwork],
  template: `
    <button
      type="button"
      class="plugin-catalog-card__primary-link agents-home__template-card-link"
      [attr.aria-label]="card().reviewLabel"
      [disabled]="card().openDisabled"
      (click)="open.emit(entry())"
    ></button>
    <div class="plugin-catalog-card__content">
      <div class="plugin-catalog-row__main">
        <span class="plugin-catalog-card__art agents-home__template-art" aria-hidden="true">
          <app-template-artwork [packageName]="entry().packageName" [source]="entry().iconUrl" />
        </span>
        <div class="plugin-catalog-row__text">
          <div class="plugin-card-title-row agents-home__template-identity">
            <div class="plugin-catalog-row__name agents-home__template-name">
              <h3>
                <bdi>{{ entry().displayName }}</bdi>
              </h3>
              @if (entry().official) {
                <app-plugin-official-badge />
              }
            </div>
            <span class="plugin-card-author">{{ "@" + entry().ownerHandle }}</span>
          </div>
          <p class="installed-plugins-card__summary">{{ entry().summary }}</p>
        </div>
        <div class="plugin-catalog-card__action">
          <button
            type="button"
            class="plugin-catalog-card__install agents-home__template-add"
            [attr.aria-label]="card().addLabel"
            [attr.aria-busy]="card().adding ? 'true' : null"
            [disabled]="card().addDisabled"
            (click)="catalog.addEntry(entry())"
          >
            @if (card().adding) {
              <app-spinner [size]="14" />
            }
            {{ card().addText }}
          </button>
        </div>
      </div>
    </div>
  `,
  styleUrls: ["../../../plugins/discovery/catalog-card.css", "./template-card.css"],
  host: {
    class: "plugin-catalog-card plugin-catalog-row agents-home__template-card",
    "data-templates-entry": "",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateCard {
  readonly entry = input.required<TemplateCatalogEntry>();
  readonly open = output<TemplateCatalogEntry>();

  protected readonly catalog = inject(TEMPLATES_CATALOG);
  protected readonly card = computed(() =>
    templateCard(this.entry(), {
      addingPackageName: this.catalog.addingPackageName(),
      canAdd: this.catalog.canAdd(),
    }),
  );
}
