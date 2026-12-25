import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createDropPreview, type DropIndicator } from "../route-page";

/** Where a dragged session would open. Source: ui/src/pages/chat/chat-drop-preview.tsx. */
@Component({
  selector: "app-chat-drop-preview",
  imports: [TranslatePipe],
  template: `
    @if (preview(); as shown) {
      <div
        class="chat-split-view__drop-indicator"
        [class.chat-split-view__drop-indicator--center]="shown.zone === 'center'"
        [class.chat-split-view__drop-indicator--reference]="shown.zone === 'reference'"
        [style.transform]="'translate(' + shown.left + 'px, ' + shown.top + 'px)'"
        [style.width.px]="shown.width"
        [style.height.px]="shown.height"
      >
        <span class="chat-split-view__drop-indicator-label">{{ label() | t }}</span>
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDropPreview {
  readonly indicator = input.required<DropIndicator>();
  /** The preview is placed inside this element. */
  readonly container = input.required<HTMLElement>();

  protected readonly preview = createDropPreview(this.indicator, this.container);
  protected readonly label = computed(() => {
    switch (this.preview()?.zone) {
      case "reference":
        return "chat.splitView.dropReference";
      case "center":
        return "chat.splitView.dropOpenHere";
      default:
        return "chat.splitView.dropSplit";
    }
  });
}
