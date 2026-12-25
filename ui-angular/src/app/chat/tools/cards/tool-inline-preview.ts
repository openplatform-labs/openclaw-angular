import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { sliceUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import { registerChatToolContentEnglish } from "@ui/i18n/locales/en-chat-tool-content.ts";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { resolveToolCallInput } from "@ui/lib/chat/tool-call-input.ts";
import {
  isLegacyToolOutputUnavailable,
  readToolOutputText,
} from "@ui/lib/chat/tool-output-text.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { useToolCardStyles } from "./tool-card-styles";
import type { ToolCardOptions, ToolCardOutput } from "./tool-card-types";

registerEnglishCatalog(registerChatToolContentEnglish);

const PREVIEW_LINES = 3;
const PREVIEW_CHARS = 600;

/** The last lines of a command, a read or a search under its closed row. A setting turns it on. */
@Component({
  selector: "app-inline-tool-preview",
  imports: [TranslatePipe],
  template: `
    @if (preview(); as preview) {
      <div class="chat-command-trail__preview">
        <div class="chat-command-trail__preview-output">
          <pre class="chat-tool-output__text">{{ preview.text }}</pre>
        </div>
        @if (preview.more) {
          <button
            type="button"
            class="chat-command-trail__more"
            (click)="options().onToggleExpanded(card().id)"
          >
            {{
              (preview.rolling ? "chat.toolCards.previewCaptured" : "chat.toolCards.previewMore")
                | t
            }}
          </button>
        }
        @if (preview.truncated) {
          <span>{{ "chat.toolCards.previewTruncated" | t }}</span>
        }
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InlineToolPreview {
  readonly card = input.required<ToolCard>();
  readonly output = input<ToolCardOutput>();
  readonly options = input.required<Pick<ToolCardOptions, "onToggleExpanded" | "runActive">>();

  private readonly kind = computed(() => {
    const card = this.card();
    return resolveToolCallInput(card.name, asNullableRecord(card.args)).kind;
  });
  protected readonly preview = computed(() => {
    const kind = this.kind();
    if (kind !== "command" && kind !== "read" && kind !== "search") {
      return undefined;
    }
    const output = this.output();
    const card = output
      ? { ...this.card(), outputText: output.outputText, liveOutput: output.liveOutput }
      : this.card();
    const live =
      card.live && !card.completed && this.options().runActive ? card.liveOutput : undefined;
    const whole = (live?.text ?? readToolOutputText(card))?.trimEnd();
    if (!whole) {
      return undefined;
    }
    let start = whole.length;
    for (let line = 0; line < PREVIEW_LINES; line++) {
      start = start > 0 ? whole.lastIndexOf("\n", start - 1) : -1;
      if (start < 0) {
        break;
      }
    }
    const text = sliceUtf16Safe(whole, Math.max(start + 1, whole.length - PREVIEW_CHARS));
    return {
      text,
      rolling: live !== undefined,
      more: text.length < whole.length || (live?.omittedChars ?? 0) > 0,
      truncated:
        card.outputTruncated || card.catalogTruncated || isLegacyToolOutputUnavailable(card),
    };
  });

  constructor() {
    useToolCardStyles();
  }
}
