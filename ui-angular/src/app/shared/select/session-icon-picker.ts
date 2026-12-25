import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { AppearanceGlyph } from "../brand/appearance-glyph";
import { type AppearanceChange, AppearancePicker } from "../brand/appearance-picker";
import { IconDirective } from "../carbon/icon.directive";

export type { AppearanceChange };

/**
 * The icon and the color of a session: `AppearancePicker` with everything a session can have. In a
 * menu it is the picker alone, on a page of a phone the session stands above it with its icon.
 */
@Component({
  selector: "openclaw-session-icon-picker",
  imports: [AppearanceGlyph, AppearancePicker, IconDirective],
  template: `
    @if (layout() === "page") {
      <div class="identity">
        <span class="glyph" aria-hidden="true">
          @if (icon()) {
            <openclaw-appearance-glyph [icon]="icon()" [color]="color() ?? undefined" />
          } @else {
            <svg [appIcon]="none"></svg>
          }
        </span>
        <span class="name">{{ sessionLabel() }}</span>
      </div>
    }
    <openclaw-appearance-picker
      allowSvg
      [icon]="icon()"
      [color]="color()"
      [layout]="layout()"
      [disabled]="disabled()"
      [iconDisabled]="iconDisabled()"
      [colorDisabled]="colorDisabled()"
      (appearanceChange)="appearanceChange.emit($event)"
    />
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .identity {
      display: flex;
      gap: 12px;
      align-items: center;
      padding: 12px 12px 24px;
    }

    .glyph {
      display: grid;
      flex: none;
      place-items: center;
      width: 30px;
      height: 30px;
      font-size: 26px;

      svg {
        width: 26px;
        height: 26px;
      }
    }

    .name {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionIconPicker {
  readonly icon = input<string | null>(null);
  readonly color = input<string | null>(null);
  /** Shown above the grids of the page layout. */
  readonly sessionLabel = input("");
  readonly layout = input<"menu" | "page">("menu");
  readonly disabled = input(false, { transform: booleanAttribute });
  /** A text is the reason and becomes the tooltip. */
  readonly iconDisabled = input<boolean | string>(false);
  readonly colorDisabled = input<boolean | string>(false);
  readonly appearanceChange = output<AppearanceChange>();

  protected readonly none = iconData.circleX;
  private readonly picker = viewChild.required(AppearancePicker);

  focusFirst(): void {
    this.picker().focusFirst();
  }
}
