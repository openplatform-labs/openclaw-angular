import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import { MiddleTruncated } from "../../../shared/ui/middle-truncated";

/** A part of the query. When it is too long its start and end stay readable. */
@Component({
  selector: "app-usage-query-text",
  imports: [MiddleTruncated],
  template: `<app-middle-truncated [head]="head()" [tail]="text().slice(head().length)" />`,
  styles: `
    :host {
      display: block;
      min-width: 0;
      overflow: hidden;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QueryText {
  readonly text = input.required<string>();
  protected readonly head = computed(() =>
    truncateUtf16Safe(this.text(), Math.max(0, this.text().length - 12)),
  );
}
