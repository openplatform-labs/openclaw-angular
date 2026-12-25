import { ChangeDetectionStrategy, Component, output } from "@angular/core";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { openChatRewindConfirmation } from "../../transcript/view/rewind-confirmation";
import { MessageActionButton } from "./message-action-button";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

/** Goes back to before this message, after a question that the reader can turn off. */
@Component({
  selector: "app-rewind-button",
  imports: [MessageActionButton, TranslatePipe],
  template: `
    <button
      appMessageActionButton
      class="chat-group-rewind"
      icon="refresh"
      [label]="'chat.messages.rewind' | t"
      (click)="ask($event)"
    ></button>
  `,
  host: { class: "chat-confirm-wrap chat-rewind-wrap" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RewindButton {
  readonly rewind = output();

  protected ask(event: Event): void {
    openChatRewindConfirmation(event.currentTarget as HTMLElement, () => this.rewind.emit());
  }
}
