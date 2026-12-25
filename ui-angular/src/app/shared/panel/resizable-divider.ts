import { ChangeDetectionStrategy, Component } from "@angular/core";
import { ResizableDivider } from "../../shell/frame/resizable-divider.directive";

/**
 * The line between two areas that can be moved with the pointer and the arrow keys:
 *
 *     <app-resizable-divider
 *       [splitRatio]="ratio()"
 *       [minRatio]="0.2"
 *       [maxRatio]="0.6"
 *       (resized)="ratio.set($event)"
 *       (resizeEnded)="save()"
 *     />
 *
 * The directive has the behaviour, this component the look. `--resize-handle-line-inline` (or
 * `-block` for a horizontal line) moves the line inside the handle, for a divider on an edge.
 */
@Component({
  selector: "app-resizable-divider",
  template: "",
  hostDirectives: [
    {
      directive: ResizableDivider,
      inputs: [
        "splitRatio",
        "minRatio",
        "maxRatio",
        "label",
        "orientation",
        "measureRatio",
        "measureSize",
      ],
      outputs: ["resizeStarted", "resized", "resizeEnded"],
    },
  ],
  styles: `
    :host {
      --line: var(--resize-handle-line-size, 1px);
      --active-line: var(--resize-handle-active-line-size, 2px);

      position: relative;
      flex: none;
      width: var(--resize-handle-size, 6px);
      cursor: col-resize;
      touch-action: none;
      user-select: none;
    }

    :host([aria-orientation="horizontal"]) {
      width: auto;
      height: var(--resize-handle-size, 6px);
      cursor: row-resize;
    }

    /* A larger area to grab than the one that takes up space. */
    :host::before {
      position: absolute;
      inset: 0 -4px;
      content: "";
    }

    :host([aria-orientation="horizontal"])::before {
      inset: -4px 0;
    }

    :host::after {
      position: absolute;
      inset-block: 0;
      inset-inline-start: var(--resize-handle-line-inline, calc(50% - var(--line) / 2));
      width: var(--line);
      background: var(--resize-handle-rest-color, var(--border));
      content: "";
      transition:
        background 150ms ease-out,
        width 150ms ease-out,
        height 150ms ease-out;
    }

    :host([aria-orientation="horizontal"])::after {
      inset-block: var(--resize-handle-line-block, calc(50% - var(--line) / 2)) auto;
      inset-inline: 0;
      width: auto;
      height: var(--line);
    }

    :host(:hover)::after,
    :host(.dragging)::after,
    :host(:focus-visible)::after {
      width: var(--active-line);
      background: var(--resize-handle-active-color, currentColor);
    }

    :host([aria-orientation="horizontal"]:hover)::after,
    :host([aria-orientation="horizontal"].dragging)::after,
    :host([aria-orientation="horizontal"]:focus-visible)::after {
      width: auto;
      height: var(--active-line);
    }

    /* Inside, because the edge of a panel cuts off what is outside. */
    :host(:focus-visible) {
      outline-offset: -2px;
    }

    @media (prefers-reduced-motion: reduce) {
      :host::after {
        transition: none;
      }
    }

    @media (forced-colors: active) {
      :host::after {
        background: CanvasText;
        forced-color-adjust: none;
      }

      :host(:hover)::after,
      :host(.dragging)::after,
      :host(:focus-visible)::after {
        background: Highlight;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelDivider {}
