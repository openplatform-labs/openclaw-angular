import { ChangeDetectionStrategy, Component } from "@angular/core";
import { CdsTag } from "../../../shared/carbon/elements/tag";

/** Marks a meeting that is being recorded: `<app-live-tag>In progress</app-live-tag>`. */
@Component({
  selector: "app-live-tag",
  imports: [CdsTag],
  template: `
    <cds-tag type="green" size="sm"
      ><span class="dot" aria-hidden="true"></span><ng-content
    /></cds-tag>
  `,
  host: { class: "meetings-live" },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }

    cds-tag {
      margin: 0;
    }

    .dot {
      display: inline-block;
      width: 6px;
      height: 6px;
      margin-inline-end: 6px;
      border-radius: var(--radius-full);
      background: currentColor;
      vertical-align: middle;
      animation: meetings-live-pulse 2s ease-in-out infinite;
    }

    @keyframes meetings-live-pulse {
      50% {
        opacity: 0.35;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .dot {
        animation: none;
      }
    }

    @media (forced-colors: active) {
      .dot {
        background: CanvasText;
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiveTag {}
