import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { SkillLibraryModel } from "./library-state";

/** What went wrong or was saved: in the dialog that is open, or else on the page. */
@Component({
  selector: "app-skill-library-feedback",
  imports: [InlineAlert],
  template: `
    @if (error(); as error) {
      <app-inline-alert tone="danger">{{ error }}</app-inline-alert>
    }
    @if (notice(); as notice) {
      <app-inline-alert tone="success">{{ notice }}</app-inline-alert>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      min-width: 0;
      overflow-wrap: anywhere;

      &:empty {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillLibraryFeedback {
  readonly library = input.required<SkillLibraryModel>();
  readonly dialog = input<"editor" | "import">();

  protected readonly error = computed(() => {
    const { state, local } = this.library();
    return this.dialog() || (!state.draft && !local().importOpen) ? state.error : null;
  });
  protected readonly notice = computed(() => {
    const { state } = this.library();
    const dialog = this.dialog();
    return dialog === "editor" || (!dialog && !state.draft) ? state.notice : null;
  });
}
