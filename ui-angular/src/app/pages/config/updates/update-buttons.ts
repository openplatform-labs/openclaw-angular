import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import magicWand from "@carbon/icons/es/magic-wand/16.js";
import { Button } from "../../../shared/ui/button";
import type { UpdateButton } from "./updates-view";

const QUIET: ReadonlySet<UpdateButton["name"]> = new Set(["hold", "report"]);

/** The commands beside the state of an update. */
@Component({
  selector: "app-update-buttons",
  imports: [Button],
  template: `
    @for (button of buttons(); track button.name) {
      <button
        appButton
        type="button"
        [kind]="button.primary ? 'primary' : quiet.has(button.name) ? 'ghost' : 'tertiary'"
        [icon]="button.name === 'diagnose' ? magicWand : undefined"
        [class.updates-check]="button.name === 'check'"
        [attr.data-command]="button.name"
        [attr.title]="button.title || null"
        [busy]="button.busy"
        [disabled]="button.disabled && !button.busy"
        (click)="button.run()"
      >
        {{ button.label }}
      </button>
    }
  `,
  host: { class: "updates-actions" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateButtons {
  readonly buttons = input.required<readonly UpdateButton[]>();

  protected readonly quiet = QUIET;
  protected readonly magicWand = magicWand;
}
