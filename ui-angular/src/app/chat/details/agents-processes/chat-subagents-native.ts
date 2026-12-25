import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { SubagentsPanelData } from "@ui/pages/chat/subagents-panel-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

/** The subagents that the runtime of the agent starts itself. They have no session to open. */
@Component({
  selector: "app-chat-subagents-native",
  imports: [TranslatePipe],
  template: `
    @if (snapshot() || error()) {
      <section
        class="chat-subagents__native"
        [attr.aria-label]="'chat.subagentsPanel.nativeTitle' | t"
      >
        <h3>{{ "chat.subagentsPanel.nativeTitle" | t }}</h3>
        <p class="chat-subagents__hint">{{ "chat.subagentsPanel.nativeCoverage" | t }}</p>
        @if (error(); as error) {
          <div class="chat-subagents__error" role="alert">
            <span>{{ error }}</span>
            <span class="chat-subagents__hint">{{ "chat.subagentsPanel.nativeRetry" | t }}</span>
          </div>
        }
        <div role="list">
          @for (row of snapshot()?.children; track row.id) {
            <div class="chat-subagents__item" role="listitem">
              <div class="chat-subagents__item-heading">
                <span class="chat-subagents__activity">{{ row.label }}</span>
              </div>
              <div class="chat-subagents__metadata">
                <span>{{ "chat.subagentsPanel.nativeStatus." + row.status | t }}</span>
              </div>
            </div>
          }
        </div>
        @if (snapshot()?.children?.length === 0) {
          <p class="chat-subagents__hint">{{ "chat.subagentsPanel.nativeEmpty" | t }}</p>
        }
        @if (snapshot()?.truncated) {
          <p class="chat-subagents__hint">{{ "chat.subagentsPanel.nativeTruncated" | t }}</p>
        }
      </section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSubagentsNative {
  readonly snapshot = input.required<SubagentsPanelData["nativeSnapshot"]>();
  readonly error = input.required<SubagentsPanelData["nativeError"]>();
}
