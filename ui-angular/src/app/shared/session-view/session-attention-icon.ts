import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { SidebarSessionAttention } from "@ui/components/app-sidebar-session-types.ts";
import {
  sessionAttentionIconName,
  sessionAttentionTooltipParts,
} from "@ui/components/session-attention-presentation.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { Tooltip } from "../floating/tooltip.directive";
import { SessionCssIcon } from "./session-css-icon";

/** Why a session needs the user: a question, an approval, a failure, or what the agent asks for. */
@Component({
  selector: "app-session-attention-icon",
  imports: [SessionCssIcon, Tooltip],
  template: `
    @if (attention().kind !== "none") {
      <span
        class="sidebar-session-attention__icon"
        [class]="'sidebar-session-attention__icon--' + attention().kind"
        [attr.data-session-attention]="attention().kind"
        [attr.role]="label() ? 'img' : null"
        [attr.aria-label]="label()"
        [attr.aria-hidden]="label() ? null : 'true'"
        [attr.tabindex]="label() ? 0 : null"
        [appTooltip]="parts().preview ? details : parts().status"
        [appTooltipOptions]="{ placement: 'right', openOnClick: true }"
        (focusin)="keepFocus($event)"
        (click)="keepClick($event)"
      >
        <i [appSessionCssIcon]="icon()" [size]="iconSize()" [stroke]="1.75"></i>
      </span>
    }
    <ng-template #details>
      <span class="sidebar-session-attention-tooltip">
        <strong>{{ parts().status }}</strong>
        <span class="sidebar-session-attention-tooltip__preview">{{ parts().preview }}</span>
        @if (parts().more; as more) {
          <span>{{ more }}</span>
        }
      </span>
    </ng-template>
  `,
  styleUrl: "./styles/session-attention-icon.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionAttentionIcon {
  readonly attention = input.required<SidebarSessionAttention>();
  readonly size = input(12);

  protected readonly parts = computed(
    (): { status?: string; preview?: string; more?: string } =>
      sessionAttentionTooltipParts(this.attention(), t),
  );
  protected readonly label = computed(() => {
    const { status, preview, more } = this.parts();
    return [status, preview, more].filter(Boolean).join("\n") || null;
  });
  protected readonly icon = computed(() => sessionAttentionIconName(this.attention()));
  /** 12 is the size of the class, which the team slots change. */
  protected readonly iconSize = computed(() => (this.size() === 12 ? undefined : this.size()));

  protected keepFocus(event: Event): void {
    if (this.label()) {
      event.stopPropagation();
    }
  }

  protected keepClick(event: Event): void {
    if (this.label()) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
}
