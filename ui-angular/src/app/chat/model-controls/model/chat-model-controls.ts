import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { ChatEffortPicker } from "../context/chat-effort-picker";
import { ChatModelPicker } from "./chat-model-picker";
import { createModelControls, type ModelControlsOptions } from "./model-controls";

/**
 * The model of a chat and how much effort it makes.
 *
 *     <app-chat-model-controls [props]="modelControls()" />
 *
 * Port of ui/src/pages/chat/components/chat-model-controls.tsx.
 */
@Component({
  selector: "app-chat-model-controls",
  imports: [ChatEffortPicker, ChatModelPicker],
  template: `
    <app-chat-model-picker [options]="controls().model" />
    @if (showEffort() && controls().showEffort) {
      <app-chat-effort-picker [options]="controls().effort" />
    }
  `,
  styleUrls: ["../picker/styles/picker.css", "../picker/styles/toolbar.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-controls__session chat-controls__model chat-controls__model-settings",
    "[attr.data-model-pending]": "pending() ? 'true' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelControls {
  readonly props = input.required<ModelControlsOptions>();
  readonly showEffort = input(true);

  protected readonly controls = createModelControls(this.props);
  /** The model of the session is not known yet. */
  protected readonly pending = computed(() => {
    const { triggerStatusLabel, triggerModelLabel } = this.controls().model;
    return !(triggerStatusLabel ?? triggerModelLabel);
  });
}
