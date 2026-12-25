import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { templateTrustWarning } from "../template-trust-warning";
import { TEMPLATES_CATALOG } from "./catalog.token";

registerEnglishCatalog(registerTemplatesEnglish);

/** ClawHub's warning about a release, which the reader has to accept before it is added. */
@Component({
  selector: "app-template-add-feedback",
  imports: [CdsButton, InlineAlert, TranslatePipe],
  template: `
    @if (warning(); as warning) {
      <section class="templates-add-consent" [attr.aria-label]="'templatesCatalog.trustReview' | t">
        <app-inline-alert
          class="templates-trust-warning"
          tone="warning"
          role="alert"
          [heading]="warning.kind === 'audit' ? warning.title : ''"
        >
          @if (warning.kind === "audit") {
            <span>{{ warning.overview }}</span>
            @if (warning.detailsUrl; as url) {
              {{ " "
              }}<a target="_blank" rel="noopener noreferrer" [href]="url">{{
                "templatesTrustWarning.details" | t
              }}</a>
            }
          } @else {
            <span>{{ warning.text }}</span>
          }
        </app-inline-alert>
        <div class="template-actions templates-add-consent__actions">
          <cds-button size="sm" kind="secondary" (click)="catalog.cancelConsent()">{{
            "common.cancel" | t
          }}</cds-button>
          <cds-button
            size="sm"
            [disabled]="catalog.applying()"
            (click)="catalog.confirmConsent()"
            >{{ "templatesCatalog.addAnyway" | t }}</cds-button
          >
        </div>
      </section>
    }
  `,
  styles: `
    :host:empty {
      display: none;
    }

    .templates-add-consent {
      display: grid;
      gap: 12px;
      min-width: 0;
    }

    .template-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: flex-end;
    }

    span {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    a {
      color: inherit;
      text-decoration: underline;
    }

    @media (max-width: 640px) {
      a {
        display: inline-block;
        margin-block: -7px;
        padding-block: 7px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateAddFeedback {
  protected readonly catalog = inject(TEMPLATES_CATALOG);
  protected readonly warning = computed(() => {
    const warning = this.catalog.consentWarning();
    return warning ? templateTrustWarning(warning) : null;
  });
}
