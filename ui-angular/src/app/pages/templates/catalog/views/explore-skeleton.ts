import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { CatalogShelf } from "../../../plugins/discovery/catalog-grid";
import { CatalogSkeletonCard, outlines } from "../../../plugins/discovery/catalog-skeleton";
import { TEMPLATES_SKELETON } from "../templates-explore";

registerEnglishCatalog(registerTemplatesEnglish);

/** The shelves of the overview while they load. */
@Component({
  selector: "app-templates-overview-skeleton",
  imports: [CatalogShelf, CatalogSkeletonCard],
  template: `
    @for (section of sections; track section) {
      <section aria-hidden="true">
        <header class="plugin-catalog-section__header"><span class="skeleton"></span></header>
        <div appCatalogShelf>
          @for (card of cards; track card) {
            <div appCatalogSkeletonCard data-templates-placeholder></div>
          }
        </div>
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: inherit;
    }

    section {
      display: grid;
      gap: 10px;
    }

    header {
      display: flex;
      align-items: center;
      min-height: 32px;
    }

    .skeleton {
      width: 120px;
      height: 14px;
      border-radius: var(--radius-sm);
    }
  `,
  host: {
    role: "status",
    "aria-busy": "true",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatesOverviewSkeleton {
  protected readonly label = computed(() => t("templatesCatalog.loading"));
  protected readonly sections = outlines(TEMPLATES_SKELETON.overview.sections);
  protected readonly cards = outlines(TEMPLATES_SKELETON.overview.cards);
}
