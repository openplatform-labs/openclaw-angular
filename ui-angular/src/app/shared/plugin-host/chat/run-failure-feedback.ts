import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { ControlUiSurfaceProps } from "@openclaw-src/plugin-sdk/control-ui.ts";
import { PluginSurface } from "../view/plugin-surface";

/** Below a run that failed: what a plugin asks about it. Without a plugin it is empty. */
@Component({
  selector: "app-run-failure-feedback",
  imports: [PluginSurface],
  template: `<ng-template
    [appPluginSurface]="'run-failure-feedback'"
    [surfaceProps]="feedback()"
  />`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunFailureFeedback {
  readonly feedback = input.required<ControlUiSurfaceProps["run-failure-feedback"]>();
}
