import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import type { RunValue } from "./run-labels";

/** A name from the record, in its own direction of writing. */
@Component({
  selector: "app-run-ref",
  template: `<bdi class="run-inspector__ref" dir="ltr" [class.mono]="mono()">{{ value() }}</bdi>`,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunRef {
  readonly value = input.required<string | number>();
  readonly mono = input(false);
}

/** Names on the left, what the record has for them on the right. */
@Component({
  selector: "app-run-values",
  imports: [RunRef],
  template: `
    <dl class="run-inspector__values">
      @for (item of values(); track $index) {
        <div>
          <dt>{{ item.label }}</dt>
          <dd>
            @if (item.href; as href) {
              <a data-app-route [href]="href"
                ><app-run-ref [value]="item.value" [mono]="item.ref === 'mono'"
              /></a>
            } @else if (item.ref) {
              <app-run-ref [value]="item.value" [mono]="item.ref === 'mono'" />
            } @else {
              {{ item.value }}
            }
          </dd>
        </div>
      }
    </dl>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunValues {
  readonly values = input.required<readonly RunValue[]>();
}
