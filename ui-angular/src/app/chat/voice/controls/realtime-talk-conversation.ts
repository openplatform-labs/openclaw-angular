import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { RealtimeTalkConversationEntry } from "@ui/pages/chat/talk/conversation-state.ts";
import { parkedSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createDocumentVisibility } from "../../../shared/content/platform";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatComposerEnglish);

/**
 * What was said in a Talk and is not a message yet. For the rows of the transcript with the kind
 * `realtime`, whose object has these three values.
 *
 * Port of ui/src/pages/chat/components/chat-realtime-controls.tsx.
 */
@Component({
  selector: "app-realtime-talk-conversation",
  imports: [TranslatePipe],
  template: `
    @if (shown().length > 0) {
      <div
        class="agent-chat__voice-turns"
        role="log"
        [attr.aria-label]="'chat.composer.voiceTranscript' | t"
      >
        @for (entry of shown(); track entry.id) {
          <div
            class="agent-chat__voice-turn"
            [class.agent-chat__voice-turn--user]="entry.role === 'user'"
            [class.agent-chat__voice-turn--assistant]="entry.role === 'assistant'"
            [attr.data-role]="entry.role"
          >
            <span class="agent-chat__voice-turn-speaker">{{
              entry.role === "user" ? speaker() || ("chat.reactions.you" | t) : assistantName()
            }}</span>{{ " " }}
            <span class="agent-chat__voice-turn-text">{{ entry.text }}</span>
            @if (entry.isStreaming) {
              <span
                class="agent-chat__voice-turn-stream"
                role="img"
                [attr.aria-label]="'chat.composer.stillListening' | t"
              ></span>
            }
          </div>
        }
      </div>
    }
  `,
  styleUrl: "./styles/voice-turns.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RealtimeTalkConversation {
  readonly entries = input.required<readonly RealtimeTalkConversationEntry[]>();
  readonly assistantName = input.required<string>();
  readonly userName = input<string | null>();

  protected readonly speaker = computed(() => this.userName()?.trim());
  protected readonly shown = parkedSignal(() => this.entries(), createDocumentVisibility());
}
