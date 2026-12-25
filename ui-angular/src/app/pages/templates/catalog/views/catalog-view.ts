import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { ChatImportBoundary } from "../../../../chat/tools/cards/chat-import-boundary";
import { SettingsPage } from "../../../../shared/settings-kit/settings-page";
import { PluginDetailLoadingHero } from "../../../plugins/detail/detail-loading";
import { detailView } from "../../templates-mounts";
import { TemplatesPageService } from "../templates-page.service";
import { TEMPLATES_CATALOG } from "./catalog.token";
import { TemplatesExploreView } from "./explore-view";

/** The catalog, or the template that is open in it. It keeps an unfinished Add between the two. */
@Component({
  selector: "app-templates-catalog",
  imports: [ChatImportBoundary, PluginDetailLoadingHero, SettingsPage, TemplatesExploreView],
  template: `
    @if (catalog.detailShown()) {
      <app-chat-import-boundary [source]="detail" [fallback]="outline" />
    } @else {
      <app-templates-explore />
    }

    <ng-template #outline>
      <app-settings-page wide>
        <div
          class="plugin-catalog-detail plugin-catalog-detail--rail plugin-catalog-detail--loading"
        >
          <div class="plugin-catalog-detail__back skeleton" aria-hidden="true"></div>
          <app-plugin-detail-loading-hero />
        </div>
      </app-settings-page>
    </ng-template>
  `,
  providers: [
    { provide: TEMPLATES_CATALOG, useFactory: () => inject(TemplatesCatalogView).catalog },
  ],
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatesCatalogView {
  readonly catalog = inject(TemplatesPageService).createCatalog();
  protected readonly detail = detailView;
}
