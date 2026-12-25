import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { PlacementMachineSetting } from "../../../../pages/sessions/state/operations/placement-choice";
import { IconDirective } from "../../../carbon/icon.directive";
import { Menu, type MenuItem } from "../../../floating/menu";
import { MenuTrigger } from "../../../floating/menu-trigger.directive";

export type PlacementSettingChange = {
  readonly kind: PlacementMachineSetting["kind"];
  readonly id: string;
};

/** The operating system and the size of the chosen cloud machine. */
@Component({
  selector: "app-placement-machine-settings",
  imports: [IconDirective, Menu, MenuTrigger],
  template: `
    @for (row of rows(); track row.kind) {
      <div class="session-move__config-row">
        <span>{{ row.label }}</span>
        @if (row.items.length > 1) {
          <button
            type="button"
            class="session-move__config-trigger"
            [appMenuTrigger]="menu"
            [attr.aria-label]="row.label + ': ' + row.value"
          >
            <span>{{ row.value }}</span>
            @if (row.shape) {
              <span class="session-move__shape">{{ row.shape }}</span>
            }
            <svg [appIcon]="chevron"></svg>
          </button>
          <app-menu
            #menu
            placement="bottom-end"
            [label]="row.label"
            [items]="row.items"
            (itemSelect)="settingChange.emit({ kind: row.kind, id: $event.detail.id })"
          />
        } @else {
          <span class="session-move__fixed-value">
            {{ row.value }}
            @if (row.shape) {
              <span class="session-move__shape">{{ row.shape }}</span>
            }
          </span>
        }
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: "session-move__configuration" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlacementMachineSettings {
  readonly settings = input.required<readonly PlacementMachineSetting[]>();
  readonly settingChange = output<PlacementSettingChange>();

  protected readonly chevron = iconData.chevronDown;
  protected readonly rows = computed(() =>
    this.settings().map(({ choices, kind, label, selectedId }) => {
      const selected =
        choices.length > 1 ? choices.find(({ id }) => id === selectedId) : choices[0];
      return {
        kind,
        label,
        value: selected?.label ?? selectedId,
        shape: kind === "machine" ? selected?.details : undefined,
        items: choices.map((choice): MenuItem => ({
          id: choice.id,
          label: choice.label,
          type: "radio",
          checked: choice.id === selectedId,
          disabled: choice.disabled,
          details: choice.details,
        })),
      };
    }),
  );
}
