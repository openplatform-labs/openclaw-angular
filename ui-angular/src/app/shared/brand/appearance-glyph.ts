import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import {
  normalizeSessionColorValue,
  SESSION_ICON_GLYPH_IDS,
  SESSION_ICON_SVG_DATA_URL_PREFIX,
} from "@openclaw/gateway-protocol/session-agent-status";
import { IconDirective } from "../carbon/icon.directive";

const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/iu;

/** The CSS color of a stored appearance: one of the session colors or a hex color. "" for others. */
export function appearanceColor(value: string | null | undefined): string {
  const color = normalizeSessionColorValue(value ?? "");
  if (color) {
    return `var(--session-color-${color})`;
  }
  const raw = value?.trim() ?? "";
  return HEX_COLOR.test(raw) ? raw : "";
}

/**
 * The icon somebody chose for a session, board or card: a picture, one of the drawn icons or an
 * emoji. It is as large as the text around it and has no accessible name, so say beside it what it
 * stands for.
 */
@Component({
  selector: "openclaw-appearance-glyph",
  imports: [IconDirective],
  template: `
    @if (picture(); as source) {
      <img alt="" aria-hidden="true" [src]="source" />
    } @else if (drawing(); as drawing) {
      <svg [appIcon]="drawing"></svg>
    } @else {
      {{ icon()?.trim() || fallback() }}
    }
  `,
  styles: `
    openclaw-appearance-glyph {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 1em;
      height: 1em;
      color: var(--appearance-color, inherit);
    }

    openclaw-appearance-glyph > :is(svg, img) {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.--appearance-color]": "cssColor()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppearanceGlyph {
  readonly icon = input<string | null>(null);
  /** Null is the muted color. Without the input the glyph has the color of the text around it. */
  readonly color = input<string | null | undefined>();
  /** Shown without an icon, such as an initial. */
  readonly fallback = input("");

  protected readonly picture = computed(() => {
    const icon = this.icon()?.trim();
    return icon?.startsWith(SESSION_ICON_SVG_DATA_URL_PREFIX) ? icon : undefined;
  });
  protected readonly drawing = computed(() => {
    const glyph = SESSION_ICON_GLYPH_IDS.find((id) => id === this.icon()?.trim());
    return glyph && iconData[glyph];
  });
  protected readonly cssColor = computed(() => {
    const color = this.color();
    return color === undefined ? null : appearanceColor(color) || "var(--muted)";
  });
}
