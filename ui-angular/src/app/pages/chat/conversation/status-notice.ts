import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { StatusNotice } from "../view/notice-content";

const ICONS = { info: iconFor("info"), problem: iconFor("alertTriangle") };

/**
 * One fact about the session as a card. The host is the card, and its owner adds the class that
 * names it:
 *
 *     <app-chat-status-notice class="chat-provider-policy-notice" [notice]="notice" />
 */
@Component({
  selector: "app-chat-status-notice",
  imports: [IconDirective],
  template: `
    <span class="chat-composer-neighbor-card__icon" aria-hidden="true">
      <svg [appIcon]="icon()"></svg>
    </span>
    <div class="chat-composer-neighbor-card__copy">
      <strong>{{ notice().title }}</strong>
      <span>{{ notice().body }}</span>
    </div>
  `,
  host: {
    class: "chat-composer-neighbor-card",
    "[class.chat-composer-neighbor-card--info]": 'notice().tone === "info"',
    "[class.chat-composer-neighbor-card--warn]": 'notice().tone === "warn"',
    "[class.chat-composer-neighbor-card--danger]": 'notice().tone === "danger"',
    "[attr.role]": "notice().role",
    "[attr.title]": "notice().tooltip",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusNoticeCard {
  readonly notice = input.required<StatusNotice>();

  protected readonly icon = computed(() =>
    this.notice().tone === "info" ? ICONS.info : ICONS.problem,
  );
}
