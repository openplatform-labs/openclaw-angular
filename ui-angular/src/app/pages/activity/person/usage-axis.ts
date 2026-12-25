import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { observeFontLoading } from "@ui/lib/reactive/font-loading.ts";
import type { PersonUsage } from "@ui/pages/activity/person-usage.ts";
import { createLayoutMeasurement } from "../../../shell/sidebar/sessions/layout-measurement";
import { usageAxisLabels } from "./usage-labels";

const GAP = 8;

/** Days below the curve. A label without room is left out, starting with the oldest. */
@Component({
  selector: "app-activity-usage-axis",
  template: `
    @for (label of labels(); track $index) {
      <span
        [class.activity-profile__joined]="$first && joined()"
        [attr.aria-hidden]="$first && joined() ? null : 'true'"
        [style.left.%]="(positions()[$index] ?? 0) * 100"
        [style.visibility]="positions()[$index] === undefined ? 'hidden' : null"
        >{{ label.text }}</span
      >
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: "activity-profile__axis" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityUsageAxis {
  readonly usage = input.required<PersonUsage>();
  readonly phone = input(false);

  private readonly axis = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly joined = computed(() => this.usage().joinedDate !== null);
  protected readonly labels = computed(() => usageAxisLabels(this.usage(), this.phone()));
  /** The left edge of each label as a fraction of the width; undefined for one without room. */
  protected readonly positions = signal<readonly (number | undefined)[]>([]);

  constructor() {
    const measure = createLayoutMeasurement(
      this.labels,
      (labels) => {
        const { width } = this.axis.getBoundingClientRect();
        const [first] = labels;
        if (!first || !width) {
          return undefined;
        }
        const bounds = labels.map(({ x }, index) => {
          const size = this.axis.children[index]?.getBoundingClientRect().width ?? 0;
          const left = Math.max(0, Math.min(width - size, x * width - size / 2));
          return { left, right: left + size };
        });
        const start = bounds[0] ?? { left: 0, right: 0 };
        const next: (number | undefined)[] = [start.left / width];
        let end = width;
        for (let index = bounds.length - 1; index > 0; index -= 1) {
          const { left, right } = bounds[index] ?? start;
          const fits = left >= start.right + GAP && right <= end;
          next[index] = fits ? left / width : undefined;
          if (fits) {
            end = left - GAP;
          }
        }
        return () => this.positions.set(next);
      },
      { targets: () => [this.axis], sync: true },
    );
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => destroyRef.onDestroy(observeFontLoading(document.fonts, measure)));
  }
}
