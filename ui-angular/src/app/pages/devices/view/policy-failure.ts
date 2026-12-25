import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { flag } from "../../../shared/carbon/carbon-element";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";

/** A row in place of settings that could not be read. */
@Component({
  selector: "app-policy-failure",
  imports: [RetryAction, SettingsRow, SettingsStatus],
  template: `
    <app-settings-row info class="device-policy__action" [description]="message()">
      <span data-row-label role="alert">
        <app-settings-status kind="danger" [label]="heading()" />
      </span>
      <app-retry-action [disabled]="busy()" (retry)="retry.emit()" />
    </app-settings-row>
  `,
  styleUrl: "./styles/policy.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PolicyFailure {
  readonly heading = input.required<string>();
  readonly message = input.required<string>();
  readonly busy = input(false, { transform: flag });
  readonly retry = output();
}
