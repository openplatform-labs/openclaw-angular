import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { SessionVisibility } from "@ui/api/types.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { VISIBILITY_LABEL_KEYS } from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { IconDirective } from "../../../shared/carbon/icon.directive";

registerEnglishCatalog(registerChatSessionEnglish);

/** The row in the details of a session on a phone that leads to the sharing page. */
@Component({
  selector: "app-chat-session-sharing-options",
  imports: [IconDirective, TranslatePipe],
  template: `
    <button
      type="button"
      class="chat-sharing-options"
      [disabled]="!!openDisabledReason()"
      [attr.aria-description]="openDisabledReason()"
      (click)="open.emit()"
    >
      <svg class="chat-sharing-options__icon" [appIcon]="icons.sharingOptions"></svg>
      <span class="chat-sharing-options__label">{{
        "chat.sessionSharing.sharingOptions" | t
      }}</span>
      <span class="chat-sharing-options__value">
        @if (publicShare()) {
          <svg class="chat-sharing-options__public-icon" [appIcon]="icons.globe"></svg>
        }
        <span>{{ value() | t }}</span>
      </span>
      <svg class="chat-sharing-options__chevron" [appIcon]="icons.chevronRight"></svg>
    </button>
  `,
  styleUrl: "./styles/sharing-options.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionSharingOptions {
  readonly visibility = input.required<SessionVisibility>();
  readonly publicShare = input.required<boolean>();
  readonly openDisabledReason = input<string>();
  readonly open = output();

  protected readonly icons = iconData;
  protected readonly value = computed(() =>
    this.publicShare()
      ? "chat.sessionSharing.publicIndicator"
      : VISIBILITY_LABEL_KEYS[this.visibility()],
  );
}
