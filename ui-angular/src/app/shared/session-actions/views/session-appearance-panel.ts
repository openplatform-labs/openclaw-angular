import { ChangeDetectionStrategy, Component, effect, input, viewChild } from "@angular/core";
import { AppearanceGlyph } from "../../brand/appearance-glyph";
import { AppearancePicker } from "../../brand/appearance-picker";
import type { SessionAppearance } from "../menu/session-appearance";

/** Chooses the icon and the color of a session, in a menu or on a page of its own. */
@Component({
  selector: "app-session-appearance-panel",
  imports: [AppearanceGlyph, AppearancePicker],
  template: `
    @if (layout() === "page") {
      <div class="identity">
        <span
          ><openclaw-appearance-glyph [icon]="picker().icon()" [color]="picker().color()"
        /></span>
        <strong>{{ picker().label() }}</strong>
      </div>
    }
    @for (generation of [picker().generation()]; track generation) {
      <openclaw-appearance-picker
        allowSvg
        [layout]="layout()"
        [icon]="picker().icon()"
        [color]="picker().color()"
        [iconDisabled]="picker().iconDisabled()"
        [colorDisabled]="picker().colorDisabled()"
        (appearanceChange)="picker().change($event)"
      />
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .identity {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      padding: 12px 12px 24px;

      > span {
        display: grid;
        flex: none;
        place-items: center;
        width: 30px;
        height: 30px;
        font-size: 26px;
      }

      > strong {
        min-width: 0;
        overflow: hidden;
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionAppearancePanel {
  readonly picker = input.required<SessionAppearance>();
  /** "page" fills a phone screen and names the session. */
  readonly layout = input<"menu" | "page">("menu");

  private readonly view = viewChild(AppearancePicker);

  constructor() {
    effect((onCleanup) => {
      const view = this.view();
      if (view) {
        onCleanup(this.picker().attach(view));
      }
    });
  }
}
