import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { isMarkdownBlockArtText } from "@ui/components/markdown-text.ts";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { useToolCardStyles } from "./tool-card-styles";

registerEnglishCatalog(registerChatToolLabelsEnglish);

/** Text that a tool received or returned, exactly as it is. */
@Component({
  selector: "app-tool-data-block",
  imports: [IconDirective],
  template: `
    <div class="chat-tool-card__block">
      @if (label(); as label) {
        <div class="chat-tool-card__block-header">
          <span class="chat-tool-card__block-icon"><svg [appIcon]="zap"></svg></span>
          <span class="chat-tool-card__block-label">{{ label }}</span>
        </div>
      }
      <pre
        class="chat-tool-card__block-content"
      ><code [class.markdown-block-art]="blockArt()">{{ text() }}</code></pre>
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolDataBlock {
  readonly label = input<string>();
  readonly text = input.required<string>();
  protected readonly blockArt = computed(() => isMarkdownBlockArtText(this.text()));
  protected readonly zap = iconFor("zap");

  constructor() {
    useToolCardStyles();
  }
}

let instances = 0;

/** "Raw details": the unformatted output, closed at first and drawn only while open. */
@Component({
  selector: "openclaw-chat-tool-raw",
  imports: [IconDirective, ToolDataBlock, TranslatePipe],
  template: `
    <div class="chat-tool-card__raw">
      <button
        #toggleButton
        class="chat-inline-disclosure chat-tool-card__raw-toggle"
        type="button"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="bodyId"
        (click)="toggle()"
      >
        <span>{{ "chat.toolCards.rawDetails" | t }}</span>
        <span class="chat-inline-disclosure__chevron" aria-hidden="true">
          <svg [appIcon]="chevron"></svg>
        </span>
      </button>
      <div class="chat-tool-card__raw-body" [id]="bodyId" [hidden]="!open()">
        @if (open()) {
          <app-tool-data-block [text]="text()" />
        }
      </div>
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RawOutputToggle {
  readonly text = input.required<string>();
  readonly open = signal(false);
  readonly toggleElement = viewChild.required<ElementRef<HTMLButtonElement>>("toggleButton");
  protected readonly bodyId = `chat-tool-raw-${(instances += 1)}`;
  protected readonly chevron = iconFor("chevronDown");

  constructor() {
    useToolCardStyles();
  }

  /** Returns whether the details are open now, for the menu of a widget that calls it. */
  toggle(): boolean {
    this.open.update((open) => !open);
    return this.open();
  }
}
