import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { ChannelsProps } from "../state/channel-props";
import { WhatsAppFirstMessage } from "./whatsapp-first-message";
import { WhatsAppLink } from "./whatsapp-link";

/** After the setup of WhatsApp: links the phone, and then waits for its first message. */
@Component({
  selector: "app-whatsapp-setup",
  imports: [WhatsAppFirstMessage, WhatsAppLink],
  template: `
    @if (view().channels.whatsappLoginConnected === true) {
      <app-whatsapp-first-message [view]="view()" [accountId]="accountId()" />
    } @else {
      <app-whatsapp-link [view]="view()" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WhatsAppSetup {
  readonly view = input.required<ChannelsProps>();
  readonly accountId = input.required<string>();
}
