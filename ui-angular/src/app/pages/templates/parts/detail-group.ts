import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";

/** A part of an item in a review: `<app-template-detail-group [heading]>…</…>`. */
@Component({
  selector: "app-template-detail-group",
  template: `
    @if (heading()) {
      <h3>{{ heading() }}</h3>
    }
    <div class="template-creator__detail-panel"><ng-content /></div>
  `,
  styleUrl: "./detail-group.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "template-creator__detail-group" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateDetailGroup {
  readonly heading = input("");
}
