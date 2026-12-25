import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SkillWorkshopStore } from "../state/skill-workshop.store";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** Shows its content once the open file is read. Until then it says so, or why that failed. */
@Component({
  selector: "app-workshop-read-state",
  imports: [InlineAlert, RetryAction, SettingsEmpty, TranslatePipe],
  template: `
    @let viewer = store.viewer();
    @if (viewer?.result) {
      <ng-content />
    } @else if (viewer?.error !== undefined) {
      <app-inline-alert tone="danger">
        {{ message() }}
        <app-retry-action
          data-alert-action
          [label]="'skillWorkshop.retry' | t"
          (retry)="store.open(viewer.target)"
        />
      </app-inline-alert>
    } @else {
      <app-settings-empty live [message]="'skillWorkshop.viewer.loading' | t" />
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopReadState {
  protected readonly store = inject(SkillWorkshopStore);
  protected readonly message = computed(() => formatUiError(this.store.viewer()?.error));
}
