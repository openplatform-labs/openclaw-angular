import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/** Leads from the search back to the quick reactions. */
@Component({
  selector: "button[appReactionBackButton]",
  imports: [IconDirective, TranslatePipe],
  template: `
    <span class="sr-only">{{ "chat.reactions.back" | t }}</span>
    <svg [appIcon]="arrow"></svg>
  `,
  host: { class: "back", type: "button" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReactionBackButton {
  protected readonly arrow = iconFor("arrowLeft");
}
