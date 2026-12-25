import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";

/** Something that failed, as the last row of its section. A retry button goes between the tags. */
@Component({
  selector: "app-profile-error-row",
  imports: [SettingsRow],
  template: `
    @if (message(); as message) {
      <app-settings-row info class="identity-error" [error]="message"
        ><ng-content
      /></app-settings-row>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileErrorRow {
  readonly message = input.required<string | null>();
}
