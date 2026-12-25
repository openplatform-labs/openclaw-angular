import {
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import type { ChatView } from "../view";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

/** Explains that a run stopped at the usage limit of a ChatGPT plan, and what to do about it. */
@Component({
  selector: "app-chatgpt-usage-limit",
  imports: [
    Button,
    IconButton,
    IconDirective,
    ModalActions,
    ModalDialog,
    ProviderIcon,
    TranslatePipe,
  ],
  template: `
    @if (limit().view(); as view) {
      <openclaw-modal-dialog
        class="chatgpt-usage-limit-modal"
        [open]="open()"
        [label]="view.title"
        [description]="view.body"
        (modalCancel)="limit().close()"
      >
        <div class="chatgpt-usage-limit">
          <button
            appIconButton
            class="chatgpt-usage-limit__close"
            [icon]="icons.close"
            [label]="'common.close' | t"
            [tooltip]="false"
            (click)="limit().close()"
          ></button>
          <app-provider-icon provider="openai" class="chatgpt-usage-limit__logo" [size]="64" />
          <h2>{{ view.title }}</h2>
          <p>{{ view.body }}</p>
          @if (view.copyState === "copied") {
            <p role="status">{{ "chat.usageLimit.copied" | t }}</p>
          } @else if (view.copyState === "failed") {
            <p role="alert">{{ "chat.usageLimit.copyFailed" | t }}</p>
            <blockquote>{{ view.request }}</blockquote>
          }
          <openclaw-modal-actions>
            @if (view.manageUrl; as url) {
              <a
                appButton
                class="chatgpt-usage-limit__action"
                target="_blank"
                rel="noreferrer"
                [href]="url"
              >
                {{ "chat.usageLimit.manage" | t }}
                <svg [appIcon]="icons.external"></svg>
              </a>
            } @else {
              <button
                appButton
                class="chatgpt-usage-limit__action"
                type="button"
                [disabled]="view.copying"
                (click)="limit().copyRequest()"
              >
                {{ "chat.usageLimit.copy" | t }}
              </button>
            }
          </openclaw-modal-actions>
        </div>
      </openclaw-modal-dialog>
    }
  `,
  styleUrl: "./styles/usage-limit.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatGPTUsageLimit {
  readonly limit = input.required<ChatView["usageLimit"]>();
  /** `usageLimitOpen` of the view: a conversation that is not on screen shows no dialog. */
  readonly open = input.required<boolean>();

  protected readonly icons = { close: iconFor("x"), external: iconFor("externalLink") };
}
