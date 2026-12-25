import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { readMessageWorkContext } from "@openclaw-src/chat/work-context.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { useMessageStyles } from "./message-styles";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

const FIELDS = ["title", "page", "agentId", "workspace", "file", "selection"] as const;

/** What the person had open when this message was sent, if it was attached. */
@Component({
  selector: "app-message-work-context",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (snapshot(); as snapshot) {
      <details class="chat-context-attachment">
        <summary class="chat-context-attachment__summary">
          <span aria-hidden="true"><svg [appIcon]="layers"></svg></span>
          {{ snapshot.title || ("chat.messages.attachedContext.label" | t) }}
          <span class="chat-context-attachment__chevron" aria-hidden="true"
            ><svg [appIcon]="chevron"></svg
          ></span>
        </summary>
        <div class="chat-context-attachment__body">
          <p>{{ "chat.messages.attachedContext.captured" | t }}</p>
          <dl>
            @for (field of fields(); track field.name) {
              <dt>{{ field.label }}</dt>
              <dd>{{ field.value }}</dd>
            }
          </dl>
          <details class="chat-context-attachment__technical">
            <summary>{{ "chat.messages.attachedContext.technical" | t }}</summary>
            <pre>{{ technical() }}</pre>
          </details>
          <p>{{ "chat.messages.attachedContext.reference" | t }}</p>
        </div>
      </details>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageWorkContext {
  readonly message = input.required<unknown>();

  protected readonly layers = iconFor("layers");
  protected readonly chevron = iconFor("chevronRight");
  protected readonly snapshot = computed(() => readMessageWorkContext(this.message())?.snapshot);
  protected readonly fields = computed(() =>
    FIELDS.flatMap((name) => {
      const value = this.snapshot()?.[name];
      return value ? [{ name, value, label: t(`chat.messages.attachedContext.${name}`) }] : [];
    }),
  );
  protected readonly technical = computed(() => JSON.stringify(this.snapshot(), null, 2));

  constructor() {
    useMessageStyles();
  }
}
