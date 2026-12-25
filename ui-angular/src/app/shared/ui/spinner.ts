import { ChangeDetectionStrategy, Component, input } from "@angular/core";

/** Decoration: say what is busy with text, or with `aria-busy` on the part that waits. */
@Component({
  selector: "app-spinner",
  template: "",
  host: { "aria-hidden": "true", "[style.width.px]": "size()", "[style.height.px]": "size()" },
  styles: `
    :host {
      display: inline-block;
      flex: none;
      background: currentColor;
      mask: var(--spinner-mask);
      animation: app-spin 0.7s linear infinite;
    }

    @keyframes app-spin {
      to {
        rotate: 360deg;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      :host {
        animation: none;
      }
    }

    @media (forced-colors: active) {
      :host {
        background: CanvasText;
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Spinner {
  readonly size = input(12);
}
