import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from "@angular/core";
import type { TalkCatalogResult } from "@openclaw/gateway-protocol";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { navigateToSpeechSettings } from "@ui/pages/chat/voice-api-key-navigation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { voiceApiKeyMessage } from "../../../pages/chat/session-features/session-notices";

registerEnglishCatalog(registerChatComposerEnglish);

/** Why a reply was not read aloud. Offers the settings when only the API key is missing. */
@Component({
  selector: "app-read-aloud-status",
  imports: [TranslatePipe],
  template: `
    @if (cause(); as cause) {
      @if (cause.provider) {
        <span class="chat-send-status" role="status">
          <span>{{ keyMessage() }}</span>
          <button class="chat-send-status__action" type="button" (click)="configure()">
            {{ "chat.composer.configureCapability" | t }}
          </button>
        </span>
      } @else {
        <span role="status">{{ text() }}</span>
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .chat-send-status {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 0.5em;
      align-items: center;
      order: 0;
      min-width: 0;
      color: var(--text);
      font-size: 12px;
      line-height: 1.2;
      overflow-wrap: anywhere;
    }

    .chat-send-status__action {
      padding: 0;
      border: 0;
      border-radius: 0;
      background: none;
      color: var(--muted);
      font: inherit;
      text-decoration: underline;
      cursor: var(--cursor-action);
    }

    .chat-send-status__action:hover {
      color: var(--text);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadAloudStatus {
  readonly error = input.required<unknown>();
  readonly sessionKey = input<string>();

  private readonly context = inject(APPLICATION_CONTEXT);
  /** Undefined until the gateway said whether a key is missing. */
  protected readonly cause = signal<{ readonly provider?: string } | undefined>(undefined);
  protected readonly text = computed(() => formatUiError(this.error()));
  protected readonly keyMessage = computed(() =>
    voiceApiKeyMessage("speech", this.cause()?.provider ?? ""),
  );

  constructor() {
    effect((onCleanup) => {
      const error = this.error();
      const sessionKey = this.sessionKey();
      const provider =
        error instanceof GatewayRequestError
          ? asOptionalRecord(error.details)?.["unconfiguredSpeechProvider"]
          : undefined;
      if (typeof provider !== "string" || !sessionKey) {
        this.cause.set({});
        return;
      }
      let current = true;
      onCleanup(() => (current = false));
      this.cause.set(undefined);
      void this.needsKey(provider, sessionKey).then((needed) => {
        if (current) {
          this.cause.set(needed ? { provider } : {});
        }
      });
    });
  }

  protected configure(): void {
    navigateToSpeechSettings(this.context);
  }

  private async needsKey(provider: string, sessionKey: string): Promise<boolean> {
    const catalog = await this.context.gateway.snapshot.client
      ?.request<TalkCatalogResult>("talk.catalog", { sessionKey })
      .catch(() => undefined);
    return Boolean(
      catalog?.speech.providers.some((entry) => entry.id === provider && entry.apiKeyRequired),
    );
  }
}
