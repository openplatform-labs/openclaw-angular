import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";

/** Four rows that are still loading. `grouped` keeps the place of a heading above them. */
@Component({
  selector: "app-session-skeleton-rows",
  template: `
    @if (grouped()) {
      <div class="session-list__heading"></div>
    }
    @for (delay of delays; track delay) {
      <div class="session-row session-row--skeleton">
        <span class="session-row__lead"
          ><span class="session-skeleton session-skeleton--avatar"></span
        ></span>
        <span class="session-row__main">
          <span
            class="session-skeleton session-skeleton--title"
            [style.animation-delay]="delay"
          ></span>
          <span
            class="session-skeleton session-skeleton--facts"
            [style.animation-delay]="delay"
          ></span>
        </span>
      </div>
    }
  `,
  styleUrls: ["./styles/rows.css", "./styles/skeleton.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "session-list session-list--skeleton", "aria-hidden": "true" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionSkeletonRows {
  readonly grouped = input(false, { transform: booleanAttribute });
  protected readonly delays = ["0ms", "120ms", "240ms", "360ms"];
}
