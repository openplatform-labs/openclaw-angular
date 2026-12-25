import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type {
  NewSessionModelControl as ModelControlOwner,
  NewSessionModelRenderOptions,
} from "@ui/pages/new-session/model-control.ts";
import { ChatModelControls } from "../../../../chat/model-controls";
import { createNewSessionModelControlView } from "../model-control-view";

/**
 * The model and the effort of a session that does not exist yet.
 *
 *     <app-new-session-model-control
 *       [control]="place.modelControl"
 *       [options]="{ agent, agentId, context, sending }"
 *       [showEffort]="false"
 *     />
 */
@Component({
  selector: "app-new-session-model-control",
  imports: [ChatModelControls],
  template: `<app-chat-model-controls [props]="props()" [showEffort]="showEffort()" />`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionModelControl {
  readonly control = input.required<ModelControlOwner>();
  readonly options = input.required<NewSessionModelRenderOptions>();
  readonly showEffort = input(true);

  private readonly view = createNewSessionModelControlView(() => ({
    ...this.options(),
    control: this.control(),
    showEffort: this.showEffort(),
  }));
  protected readonly props = computed(() => {
    // A failed or finished discovery changes what the list says.
    this.view.catalogRead();
    return {
      ...this.view.controls(),
      initialDefaultsPending: this.view.initialDefaultsPending(),
    };
  });
}
