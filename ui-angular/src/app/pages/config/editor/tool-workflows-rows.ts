import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import type { ToolWorkflows } from "./tool-workflows";

/** Code Mode and Tool Search, above the generated form of the tools. */
@Component({
  selector: "app-tool-workflows",
  imports: [SettingsSelectRow, SettingsToggleRow],
  template: `
    @let rows = workflows();
    <app-settings-toggle-row
      setting="tools.codeMode.enabled"
      [label]="rows.codeMode.title"
      [description]="rows.codeMode.description"
      [checked]="rows.codeMode.checked"
      [disabled]="rows.disabled"
      (checkedChange)="rows.codeMode.change($event)"
    />
    <app-settings-select-row
      nested
      setting="tools.codeMode.executor"
      [label]="rows.executor.title"
      [options]="rows.executor.options"
      [value]="rows.executor.value"
      [disabled]="rows.disabled"
      (valueChange)="rows.executor.change($event)"
    >
      <span data-row-description>
        @for (line of rows.executor.description; track $index) {
          @if ($index > 0) {
            <br />
          }
          {{ line }}
        }
      </span>
    </app-settings-select-row>
    <app-settings-toggle-row
      setting="tools.toolSearch.enabled"
      [label]="rows.toolSearch.title"
      [description]="rows.toolSearch.description"
      [checked]="rows.toolSearch.checked"
      [disabled]="rows.disabled"
      (checkedChange)="rows.toolSearch.change($event)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolWorkflowsRows {
  readonly workflows = input.required<ToolWorkflows>();
}
