import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import {
  SESSION_ICON_GLYPH_IDS,
  SESSION_ICON_SVG_DATA_URL_PREFIX,
} from "@openclaw/gateway-protocol/session-agent-status";
import { IconDirective } from "../carbon/icon.directive";
import { iconFor } from "../ui/icons";
import { SessionCssIcon } from "./session-css-icon";

/** The icon somebody chose for a session, in a glyph: a picture, a drawn icon or an emoji. */
@Component({
  selector: "app-session-icon",
  imports: [IconDirective, SessionCssIcon],
  template: `
    @if (picture()) {
      <span class="session-glyph__icon" aria-hidden="true">
        <img alt="" aria-hidden="true" [src]="icon()" />
      </span>
    } @else if (glyph(); as name) {
      <span class="session-glyph__icon" aria-hidden="true">
        @if (inlineGlyph()) {
          <svg [appIcon]="iconFor(name)"></svg>
        } @else {
          <i [appSessionCssIcon]="name" [stroke]="1.75"></i>
        }
      </span>
    } @else {
      <span class="session-glyph__emoji" aria-hidden="true">{{ icon() }}</span>
    }
  `,
  styles: `
    .session-glyph__icon {
      display: inline-flex;
      color: var(--muted);
    }

    .session-glyph__icon,
    .session-glyph__icon > * {
      width: 16px;
      height: 16px;
    }

    .session-glyph__icon img {
      object-fit: contain;
    }

    .sidebar-recent-session .session-glyph__icon .session-css-icon {
      width: 15px;
      height: 15px;
    }

    .session-glyph__emoji {
      font-size: 15px;
      line-height: 1;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionIcon {
  readonly icon = input.required<string>();
  /** As an `<svg>` whose strokes a style can change, instead of a mask. */
  readonly inlineGlyph = input(false, { transform: booleanAttribute });

  protected readonly iconFor = iconFor;
  protected readonly picture = computed(() =>
    this.icon().startsWith(SESSION_ICON_SVG_DATA_URL_PREFIX),
  );
  protected readonly glyph = computed(() =>
    SESSION_ICON_GLYPH_IDS.find((id) => id === this.icon()),
  );
}
