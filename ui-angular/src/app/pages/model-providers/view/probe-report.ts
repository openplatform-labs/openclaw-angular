import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import type { probeReport } from "../state/provider-row";

/** What each model answered when the access was tested. */
@Component({
  selector: "app-probe-report",
  imports: [SettingsStatus],
  template: `
    @if (report().summary; as summary) {
      <app-settings-status [kind]="summary.kind" [label]="summary.label" />
    }
    @for (target of report().targets; track $index) {
      <div class="target">
        <span>{{ target.label }}</span>
        <span>{{ target.text }}</span>
        @if (target.error; as error) {
          <small>{{ error }}</small>
        }
      </div>
    }
  `,
  host: { class: "model-providers__probe", role: "status" },
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      min-width: 0;
      font-size: var(--control-ui-text-sm);
    }

    .target {
      display: flex;
      flex-wrap: wrap;
      gap: 2px var(--space-3);
      align-items: center;
      justify-content: space-between;
      overflow-wrap: anywhere;
    }

    small {
      flex-basis: 100%;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProbeReport {
  readonly report = input.required<NonNullable<ReturnType<typeof probeReport>>>();
}
