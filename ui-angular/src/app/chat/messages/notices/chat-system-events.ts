import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import type { SystemEventGroup } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { ChatDivider } from "./chat-divider";
import { ChatNotice } from "./chat-notice";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

/** Events in the background, behind one line with their number. */
@Component({
  selector: "app-chat-system-events",
  imports: [ChatDivider, ChatNotice, IconDirective],
  template: `
    <details
      #details
      class="chat-system-events"
      [attr.data-chat-row-key]="item().key"
      (toggle)="expanded.set(details.open)"
    >
      <summary class="chat-system-events__summary">
        <span class="chat-system-events__line" aria-hidden="true"></span>
        <span class="chat-system-events__label">
          <span class="chat-system-events__chevron" aria-hidden="true"
            ><svg [appIcon]="chevron"></svg
          ></span>
          <span>{{ label() }}</span>
        </span>
        <span class="chat-system-events__line" aria-hidden="true"></span>
      </summary>
      @if (expanded()) {
        <div class="chat-system-events__body">
          @for (event of item().events; track event.key) {
            @if (event.kind === "notice") {
              <app-chat-notice [item]="event" />
            } @else {
              <app-chat-divider [item]="event" />
            }
          }
        </div>
      }
    </details>
  `,
  styleUrl: "./styles/system-events.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSystemEvents {
  readonly item = input.required<SystemEventGroup>();

  protected readonly chevron = iconFor("chevronRight");
  protected readonly expanded = signal(false);
  protected readonly label = computed(() => {
    const count = this.item().events.length;
    return t(count === 1 ? "chat.systemNotice.event" : "chat.systemNotice.events", {
      count: String(count),
    });
  });
}
