import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";

/** Rows of a picker, or the row of pickers itself, that are on their way. */
@Component({
  selector: "app-picker-skeleton",
  imports: [TranslatePipe],
  template: `
    <span class="sr-only" role="status">{{ "common.loading" | t }}</span>
    @for (width of widths(); track width) {
      <span
        class="new-session-page__skeleton-row"
        aria-hidden="true"
        [style.animation-delay.ms]="$index * 90"
      >
        <span class="new-session-page__skeleton-icon"></span>
        <span class="new-session-page__skeleton-bar" [style.width.px]="width"></span>
      </span>
    }
  `,
  styleUrl: "./styles/skeleton.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "new-session-page__skeletons",
    "[class.new-session-page__skeletons--tray]": "tray()",
    "[class.new-session-page__environment-skeletons]": "section() !== undefined",
    "[attr.data-section]": "section()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PickerSkeleton {
  /** Stands for the triggers below the composer. */
  readonly tray = input(false, { transform: booleanAttribute });
  /** With the trigger of the checkout. */
  readonly checkout = input(false, { transform: booleanAttribute });
  readonly section = input<string>();
  protected readonly widths = computed(() =>
    this.tray() ? (this.checkout() ? [112, 84, 72] : [112, 84]) : [148, 116, 132],
  );
}
