import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/** The picture of every skill that an agent learned. */
@Component({
  selector: "app-workshop-tile",
  imports: [IconDirective],
  template: `<svg [appIcon]="wand"></svg>`,
  host: { class: "sw-tile", "[class.sw-tile--page]": "page()", "aria-hidden": "true" },
  styles: `
    /* From ui/src/styles/skill-workshop.css. */
    :host {
      display: grid;
      flex: none;
      place-items: center;
      box-sizing: border-box;
      width: 40px;
      height: 40px;
      border-radius: calc(10px * var(--openclaw-corner-radius-scale));
      background: var(--card);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 6%, transparent);
      color: color-mix(in srgb, var(--text) 45%, transparent);
    }

    svg {
      width: 17px;
      height: 17px;
    }

    :host(.sw-tile--page) {
      width: 100%;
      height: 100%;
      border-radius: inherit;
      background: none;
      box-shadow: none;

      svg {
        width: 26px;
        height: 26px;
      }
    }

    @media (forced-colors: active) {
      :host {
        color: CanvasText;
      }

      :host:not(.sw-tile--page) {
        outline: 1px solid GrayText;
        outline-offset: -1px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopTile {
  /** Fills the frame of the detail page. */
  readonly page = input(false, { transform: flag });
  protected readonly wand = iconFor("wandSparkles");
}
