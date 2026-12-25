import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { ChatModelControls } from "../../../chat/model-controls";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createCronModelOptions, type CronModelProps, savedThinkingLevels } from "./model-controls";

/** The model that runs the prompt, and how much it reasons, with the pickers of the message box. */
@Component({
  selector: "app-cron-model-pickers",
  imports: [ChatModelControls, TranslatePipe],
  template: `
    <app-chat-model-controls [props]="options()" />
    @if (savedLevels(); as levels) {
      <span class="cron-help" role="status"
        >{{ "cron.errors.payloadThinkingUnsupportedExisting" | t }} {{ levels.join(", ") }}</span
      >
    }
  `,
  // The rows of the model list need the first file, which only the other pickers bring along.
  styleUrls: [
    "../../../chat/model-controls/picker/styles/picker-option.css",
    "./model-pickers.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { class: "cron-prompt__run-controls" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronModelPickers {
  readonly props = input.required<CronModelProps>();

  protected readonly options = createCronModelOptions(this.props);
  protected readonly savedLevels = computed(() => savedThinkingLevels(this.props()));
}
