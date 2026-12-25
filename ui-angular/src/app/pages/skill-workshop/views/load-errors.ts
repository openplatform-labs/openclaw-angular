import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RetryAction } from "../../../shared/settings-kit/links";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SkillWorkshopStore } from "../state/skill-workshop.store";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** Says that the configuration, which has the learning mode, or the skills could not be read. */
@Component({
  selector: "app-workshop-load-errors",
  imports: [InlineAlert, RetryAction, TranslatePipe],
  template: `
    @for (message of messages(); track $index) {
      <app-inline-alert tone="danger">
        {{ message }}
        <app-retry-action
          data-alert-action
          [label]="'skillWorkshop.retry' | t"
          [disabled]="store.listRead().pending"
          (retry)="store.retry()"
        />
      </app-inline-alert>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopLoadErrors {
  protected readonly store = inject(SkillWorkshopStore);
  protected readonly messages = computed(() => {
    const { error } = this.store.listRead();
    return [this.store.configError(), error === undefined ? null : formatUiError(error)]
      .filter((reason) => reason)
      .map((reason) => `${t("skillWorkshop.loadError")} ${reason}`);
  });
}
