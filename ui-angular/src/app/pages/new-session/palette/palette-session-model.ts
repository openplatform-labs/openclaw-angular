import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { NewSessionModelControl } from "../composer/view/model-control";
import type { PaletteSessionView } from "./palette-session-view";

/** The model of the session that the command palette starts, without its effort. */
@Component({
  selector: "app-palette-session-model",
  imports: [NewSessionModelControl],
  template: `
    <app-new-session-model-control
      [control]="session().options.draft.place.modelControl"
      [options]="options()"
      [showEffort]="false"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaletteSessionModel {
  readonly session = input.required<PaletteSessionView>();
  /** The session is being created. */
  readonly sending = input(false);

  protected readonly options = computed(() => {
    const { context, draft } = this.session().options;
    const { place } = draft;
    return {
      agent: place.selectedAgent(),
      agentId: place.agentId,
      context,
      sending: this.sending(),
    };
  });
}
