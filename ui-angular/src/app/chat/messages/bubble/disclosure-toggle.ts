import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

/** "Show more" and "Show less" below a message that is cut. */
@Component({
  selector: "button[appDisclosureToggle]",
  imports: [IconDirective, TranslatePipe],
  template: `
    {{ (expanded() ? "chat.messages.showLess" : "chat.messages.showMore") | t }}
    <svg aria-hidden="true" [appIcon]="chevron()"></svg>
  `,
  host: {
    class: "chat-message-disclosure__toggle",
    type: "button",
    "[attr.aria-expanded]": "expanded()",
    "[attr.aria-controls]": "controls()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DisclosureToggle {
  readonly expanded = input.required<boolean>();
  /** The id of the element that opens. */
  readonly controls = input<string>();

  protected readonly chevron = computed(() =>
    iconFor(this.expanded() ? "chevronUp" : "chevronDown"),
  );
}
