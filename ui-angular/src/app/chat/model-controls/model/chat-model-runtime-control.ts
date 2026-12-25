import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { RuntimeChoice } from "./runtime-choice";

/**
 * Where the models of the shown provider run, with an explanation of each place.
 *
 * Port of ChatModelRuntimeControl in ui/src/pages/chat/components/chat-model-settings.tsx.
 */
@Component({
  selector: "app-chat-model-runtime-control",
  imports: [IconDirective, Popover, PopoverBody, PopoverTrigger, Tooltip, TranslatePipe],
  template: `
    <span class="chat-controls__settings-label">
      {{ "chat.modelControls.runsOn" | t }}
      @if (choices().length > 1) {
        <button
          type="button"
          class="chat-controls__runtime-info"
          [appPopoverTrigger]="info"
          [attr.aria-label]="'chat.modelControls.runsOn' | t"
        >
          <svg [appIcon]="icons.info"></svg>
        </button>
        <app-popover
          #info
          panelClass="chat-controls__settings-popover chat-controls__runtime-details"
          placement="top-start"
          [label]="'chat.modelControls.runsOn' | t"
        >
          <ng-template appPopoverBody>
            <div class="chat-controls__runtime-details-content">
              <div class="chat-controls__runtime-details-header">
                <span>{{ "chat.modelControls.runsOn" | t }}</span>
                <button
                  type="button"
                  class="chat-controls__runtime-details-close"
                  [attr.aria-label]="'common.close' | t"
                  (click)="info.close()"
                >
                  <svg [appIcon]="icons.close"></svg>
                </button>
              </div>
              @for (choice of choices(); track choice.runtime) {
                <div>
                  <div class="chat-controls__runtime-detail-label">{{ choice.label }}</div>
                  <div class="chat-controls__runtime-detail-copy">{{ choice.detail }}</div>
                </div>
              }
            </div>
          </ng-template>
        </app-popover>
      }
    </span>
    <div
      class="chat-controls__runtime-segments"
      role="group"
      [attr.aria-label]="'chat.modelControls.runsOn' | t"
    >
      @for (choice of choices(); track choice.runtime) {
        <button
          type="button"
          class="chat-controls__runtime-option"
          [class.chat-controls__runtime-option--active]="choice.selected"
          [appTooltip]="choice.tooltip"
          [attr.data-chat-model-runtime]="choice.runtime ?? ''"
          [attr.aria-pressed]="choice.selected"
          [attr.aria-disabled]="disabled() || choice.blocked"
          (click)="$event.stopPropagation(); choose(choice)"
        >
          {{ choice.label }}
        </button>
      }
    </div>
  `,
  styleUrls: ["./styles/settings-popover.css", "./styles/runtime-settings.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "chat-controls__runtime-row" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelRuntimeControl {
  readonly choices = input.required<readonly RuntimeChoice[]>();
  readonly disabled = input(false);
  readonly runtimeSelect = output<RuntimeChoice>();

  protected readonly icons = { info: iconFor("info"), close: iconFor("x") };

  protected choose(choice: RuntimeChoice): void {
    if (!this.disabled() && !choice.blocked && !choice.selected) {
      this.runtimeSelect.emit(choice);
    }
  }
}
