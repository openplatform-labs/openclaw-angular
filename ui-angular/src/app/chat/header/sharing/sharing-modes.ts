import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { SessionVisibility } from "@ui/api/types.ts";
import { strokeIconData, type IconData } from "@ui/components/icon-data-types.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { VISIBILITY_LABEL_KEYS } from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { IconDirective } from "../../../shared/carbon/icon.directive";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatSessionSharingEnglish);

export const VISIBILITY_DESCRIPTION_KEYS: Record<SessionVisibility, string> = {
  shared: "chat.sessionSharing.sharedDescription",
  "read-only": "chat.sessionSharing.readOnlyDescription",
  suggest: "chat.sessionSharing.suggestDescription",
  draft: "chat.sessionSharing.draftDescription",
};

const READ_ONLY_TEXT = strokeIconData([
  [
    "path",
    {
      d: "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",
    },
  ],
  ["path", { d: "M7 11h10M7 15h6M7 7h8" }],
]);

export function visibilityIcon(visibility: SessionVisibility, external = false): IconData {
  switch (visibility) {
    case "draft":
      return iconData.messageCircle;
    case "shared":
      return iconData.users;
    case "suggest":
      return iconData.messageSquarePlus;
    case "read-only":
      return external ? iconData.eye : iconData.messageSquare;
  }
}

/** Who can see a session, as an icon. `external` is the one outside of the sharing panel. */
@Component({
  selector: "app-chat-session-sharing-mode-icon",
  imports: [IconDirective],
  template: `
    <svg
      [appIcon]="icon()"
      [class.chat-pane__sharing-draft-glyph]="visibility() === 'draft'"
    ></svg>
  `,
  styles: `
    .chat-pane__sharing-draft-glyph {
      stroke-dasharray: 3 3;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionSharingModeIcon {
  readonly visibility = input.required<SessionVisibility>();
  readonly external = input(false, { transform: booleanAttribute });
  protected readonly icon = computed(() => visibilityIcon(this.visibility(), this.external()));
}

/** Icon, name and explanation of one kind of access, for a row of the desktop panel. */
@Component({
  selector: "app-chat-session-sharing-mode",
  imports: [ChatSessionSharingModeIcon, IconDirective, TranslatePipe],
  template: `
    <span class="chat-pane__sharing-mode-icon">
      @if (visibility() === "read-only") {
        <svg [appIcon]="readOnly"></svg>
      } @else {
        <app-chat-session-sharing-mode-icon [visibility]="visibility()" />
      }
    </span>
    <span class="chat-pane__sharing-mode-text">
      <span>{{ labels[visibility()] | t }}</span>
      <span class="chat-pane__sharing-description">{{ descriptions[visibility()] | t }}</span>
    </span>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionSharingMode {
  readonly visibility = input.required<SessionVisibility>();
  protected readonly labels = VISIBILITY_LABEL_KEYS;
  protected readonly descriptions = VISIBILITY_DESCRIPTION_KEYS;
  protected readonly readOnly = READ_ONLY_TEXT;
}
