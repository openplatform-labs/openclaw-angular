import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { registerPluginConsentEnglish } from "@ui/i18n/locales/en-plugin-consent.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { TemplateDetailGroup } from "../../parts/detail-group";
import type { TemplatePackageConsent } from "../template-package-consent";

registerEnglishCatalog(registerPluginConsentEnglish);

/** What the import allows one package to do, and what is known against it. */
@Component({
  selector: "app-template-package-consent",
  imports: [InlineAlert, TemplateDetailGroup, TranslatePipe],
  template: `
    @if (consent().grants.length > 0) {
      <app-template-detail-group [heading]="'pluginConsent.grantsTitle' | t">
        <ul>
          @for (grant of consent().grants; track $index) {
            <li>{{ grant }}</li>
          }
        </ul>
      </app-template-detail-group>
    }
    @if (consent().warning; as warning) {
      <app-inline-alert tone="warning">
        <span class="warning">{{ warning }}</span>
      </app-inline-alert>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 20px;
      min-width: 0;
    }

    ul {
      margin: 0;
      padding-inline-start: 20px;
    }

    .warning {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatePackageConsentView {
  readonly consent = input.required<TemplatePackageConsent>();
}
