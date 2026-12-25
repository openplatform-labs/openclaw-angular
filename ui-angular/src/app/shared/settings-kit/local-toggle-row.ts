import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  viewChild,
} from "@angular/core";
import { UI_APPEARANCE_DEFAULTS } from "@ui/app/settings.ts";
import { SettingsService } from "../../core/settings/settings.service";
import { flag } from "../carbon/carbon-element";
import type { SettingIdentifier } from "./row-inputs";
import { SettingsToggleRow } from "./settings-toggle-row";

export type LocalTogglePreference =
  | "chatShowTaskProgress"
  | "chatCollapseTaskProgress"
  | "sidebarLiveActivity"
  | "sessionDeleteConfirm"
  | "lobsterPetVisits"
  | "lobsterPetSounds";

/**
 * A preference of this browser that is on or off. Reads and stores it itself, under the id
 * `local.<preference>`:
 *
 *     <app-local-toggle-row preference="sidebarLiveActivity" [label]="…" [description]="…" />
 */
@Component({
  selector: "app-local-toggle-row",
  imports: [SettingsToggleRow],
  template: `
    <app-settings-toggle-row
      [setting]="setting()"
      [label]="label()"
      [description]="description()"
      [checked]="checked()"
      [disabled]="disabled()"
      (act)="act.emit($event)"
      (checkedChange)="store($event)"
      (focus)="arrive($event)"
    >
      <ng-content select="[data-row-description]" ngProjectAs="[data-row-description]" />
    </app-settings-toggle-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocalToggleRow {
  readonly preference = input.required<LocalTogglePreference>();
  readonly label = input.required<string>();
  readonly description = input<string>();
  readonly disabled = input(false, { transform: flag });
  /** The person used the switch. */
  readonly act = output<boolean>();

  private readonly settings = inject(SettingsService);
  private readonly row = viewChild.required(SettingsToggleRow);
  protected readonly setting = computed((): SettingIdentifier => `local.${this.preference()}`);
  protected readonly checked = computed(
    () => this.settings.settings()[this.preference()] ?? UI_APPEARANCE_DEFAULTS[this.preference()],
  );

  protected store(checked: boolean): void {
    this.settings.patch({ [this.preference()]: checked });
  }

  /** The menu of the task progress links to this row. Its switch then takes the focus at once. */
  protected arrive(event: FocusEvent): void {
    if (event.target !== event.currentTarget || this.preference() !== "chatShowTaskProgress")
      return;
    const { hash, search } = document.location;
    if (hash !== "#local.chatShowTaskProgress") return;
    if (new URLSearchParams(search).get("from") !== "task-progress") return;
    this.row().focus({ preventScroll: true });
  }
}
