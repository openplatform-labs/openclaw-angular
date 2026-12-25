import { ChangeDetectionStrategy, Component } from "@angular/core";
import { InlineAlert } from "../../../shared/ui/inline-alert";

/**
 * Says that the controls of a section are not written yet. What the configuration file has for the
 * section stays editable when the section shows `<app-config-editor>` below it.
 */
@Component({
  selector: "app-unported-config-section",
  imports: [InlineAlert],
  template: `
    <div class="config-content-callout">
      <app-inline-alert tone="info">
        This part of the settings is not in this version of the interface yet.
      </app-inline-alert>
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnportedConfigSection {}
