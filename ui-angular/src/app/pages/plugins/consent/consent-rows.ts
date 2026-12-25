import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import type { ConsentRow } from "./consent-model";

@Component({
  selector: "app-consent-rows",
  imports: [SettingsRow],
  template: `
    @for (row of rows(); track row.label) {
      <app-settings-row
        info
        stacked="narrow"
        [label]="row.label"
        [description]="row.description ?? null"
      >
        <span class="value" [class.code]="row.code" [class.warning]="row.warning"
          >{{ row.value }}
          @if (row.hint) {
            <span class="hint">{{ row.hint }}</span>
          }
        </span>
      </app-settings-row>
    }
  `,
  styles: `
    /* The rows stand directly in the card, which draws the lines between them. */
    :host {
      display: contents;
    }

    .value {
      color: var(--text);
      font-size: var(--control-ui-text-sm);
      overflow-wrap: anywhere;
    }

    .code {
      font-family: var(--mono);
      font-size: var(--control-ui-text-xs);
    }

    .warning {
      color: var(--warn);
    }

    .hint {
      display: block;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsentRows {
  readonly rows = input.required<readonly ConsentRow[]>();
}
