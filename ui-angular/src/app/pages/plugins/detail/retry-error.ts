import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RetryAction } from "../../../shared/settings-kit/links";
import { InlineAlert } from "../../../shared/ui/inline-alert";

registerEnglishCatalog(registerPluginManagementEnglish);

/** Something of a plugin did not load or save: the reason, and "Try again". */
@Component({
  selector: "app-plugin-retry-error",
  imports: [InlineAlert, RetryAction, TranslatePipe],
  template: `
    <app-inline-alert tone="danger">
      {{ error() }}
      <app-retry-action
        data-alert-action
        [label]="'pluginsPage.tryAgain' | t"
        (retry)="retry.emit()"
      />
    </app-inline-alert>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginRetryError {
  readonly error = input.required<string>();
  readonly retry = output();
}
