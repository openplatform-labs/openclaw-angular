import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { createSettingsTargetArrival } from "../../core/adapters/settings-target";
import { createSaveIndicatorInput } from "../../pages/config/shell/save-indicator";
import { ShellFrame } from "../frame/shell-frame";
import { SettingsSaveIndicator } from "./settings-save-indicator";

/**
 * The save state below a page of the settings. It also brings the setting that the address names
 * into view, once the page shows it. LazySettingsFeedback loads it.
 */
@Component({
  selector: "app-shell-settings-feedback",
  imports: [SettingsSaveIndicator],
  template: `<openclaw-settings-save-indicator [state]="saveState()" />`,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellSettingsFeedback {
  private readonly frame = inject(ShellFrame);
  protected readonly saveState = createSaveIndicatorInput(this.frame.context);

  constructor() {
    createSettingsTargetArrival(() => {
      this.frame.shellRevision();
      return this.frame.routeOutlet;
    });
  }
}
