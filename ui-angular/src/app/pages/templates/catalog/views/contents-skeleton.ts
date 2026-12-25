import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerTemplatesEnglish);

/** The contents of a template while they load. */
@Component({
  selector: "app-template-contents-skeleton",
  template: `
    <div class="skeleton title"></div>
    @for (row of [1, 2, 3, 4]; track row) {
      <div class="skeleton row"></div>
    }
  `,
  host: {
    role: "status",
    "[attr.aria-label]": "label()",
  },
  styles: `
    :host {
      display: grid;
      gap: 10px;
      margin-bottom: 20px;
    }

    .title {
      width: min(220px, 60%);
      height: 22px;
    }

    .row {
      height: 58px;
    }

    @media (max-width: 560px) {
      .row {
        height: 52px;
      }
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
export class TemplateContentsSkeleton {
  protected readonly label = computed(() => t("templatesCatalog.contentsLoading"));
}
