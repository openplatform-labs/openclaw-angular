import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";

/** `<span class="session-unread-dot"></span>`: something in the session is new to the user. */
@Component({
  selector: ".session-unread-dot",
  template: "",
  styles: `
    .session-unread-dot {
      display: inline-block;
      width: 7px;
      height: 7px;
      flex: 0 0 auto;
      border-radius: var(--radius-full);
      background: var(--accent);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 14%, transparent);
    }

    @media (forced-colors: active) {
      .session-unread-dot {
        background: Highlight;
        forced-color-adjust: none;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { role: "img", "[attr.aria-label]": "label()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionUnreadDot {
  protected readonly label = () => t("sessionsView.unread");
}
