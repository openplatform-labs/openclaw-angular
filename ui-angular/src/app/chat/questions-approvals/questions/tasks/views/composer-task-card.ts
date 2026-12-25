import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../../../../shared/carbon/icon.directive";
import { Button } from "../../../../../shared/ui/button";
import type { ComposerTaskSlot } from "../task-card";

/**
 * Work on the draft by a plugin and the text that it proposes: `createComposerTaskSlot`. Nothing in
 * it takes the focus, and using a text only puts it into the draft.
 */
@Component({
  selector: "app-composer-task-card",
  imports: [Button, IconDirective],
  templateUrl: "./composer-task-card.html",
  styleUrl: "./composer-task-card.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerTaskCardView {
  readonly slot = input.required<ComposerTaskSlot>();
  protected readonly icons = iconData;
}
