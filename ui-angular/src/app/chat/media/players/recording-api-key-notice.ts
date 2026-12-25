import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { navigateToModelProvider } from "@ui/pages/model-providers/navigation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { voiceApiKeyMessage } from "../../../pages/chat/session-features/session-notices";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";

registerEnglishCatalog(registerChatComposerEnglish);

/** A recording could not be written down, because its provider has no API key. */
@Component({
  selector: "app-recording-api-key-notice",
  imports: [Button, InlineAlert, TranslatePipe],
  template: `
    <app-inline-alert tone="warning">
      {{ message() }}
      <button
        appButton
        data-alert-action
        type="button"
        kind="tertiary"
        size="sm"
        (click)="configure()"
      >
        {{ "chat.composer.configureCapability" | t }}
      </button>
    </app-inline-alert>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordingApiKeyNotice {
  readonly provider = input.required<string>();
  readonly agentId = input<string>();

  private readonly context = inject(APPLICATION_CONTEXT);
  protected readonly message = computed(() => voiceApiKeyMessage("recording", this.provider()));

  protected configure(): void {
    navigateToModelProvider(this.context, this.agentId() ?? null, this.provider());
  }
}
