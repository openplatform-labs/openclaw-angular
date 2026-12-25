import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { SettingsPage } from "../../shared/settings-kit/settings-page";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { PluginDetailLoadingHero } from "../plugins/detail/detail-loading";
import { TemplatesPageService } from "./catalog";
import { TemplatesCatalogView } from "./catalog/views/catalog-view";

registerEnglishCatalog(registerTemplatesEnglish);
registerEnglishCatalog(registerTemplateCreatorEnglish);

@Component({
  selector: "app-templates-page",
  imports: [
    InlineAlert,
    PluginDetailLoadingHero,
    SettingsPage,
    TemplatesCatalogView,
    TranslatePipe,
  ],
  providers: [TemplatesPageService],
  template: `
    @switch (service.view()) {
      @case ("loading") {
        <app-settings-page wide>
          <section
            class="plugin-catalog-detail plugin-catalog-detail--rail plugin-catalog-detail--loading"
            role="status"
            [attr.aria-label]="'templatesCatalog.loading' | t"
          >
            <div class="plugin-catalog-detail__back skeleton" aria-hidden="true"></div>
            <app-plugin-detail-loading-hero />
          </section>
        </app-settings-page>
      }
      @case ("disabled") {
        <app-settings-page wide>
          <app-inline-alert tone="warning" role="status">{{
            "templatesCatalog.disabled" | t
          }}</app-inline-alert>
        </app-settings-page>
      }
      @case ("opening-draft") {
        <app-settings-page wide>
          <p role="status">{{ "templatesDraft.openingChat" | t }}</p>
        </app-settings-page>
      }
      @case ("catalog") {
        <app-templates-catalog />
      }
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatesPage {
  readonly routeId = input.required<string>();
  protected readonly service = inject(TemplatesPageService);
}
