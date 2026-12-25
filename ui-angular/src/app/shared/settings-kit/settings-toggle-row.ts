import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  input,
  model,
  output,
  viewChild,
} from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { Switch } from "../ui/switch";
import { SettingsRowHost, SettingsRowInputs } from "./row-inputs";
import { SettingsRowText } from "./settings-row-text";

/** These act on their own. A click anywhere else in the row switches it. */
const CONTROLS = "app-switch, a, button, input, select, textarea, summary, label, [data-cds]";

/**
 * A setting that is on or off. The whole row switches it.
 *
 *     <app-settings-toggle-row
 *       setting="local.sidebarLiveActivity"
 *       [label]="'x.activity' | t"
 *       [(checked)]="activity"
 *       [status]="saving() ? 'saving' : null"
 *     />
 *
 * `[data-row-icon]` goes before the text, other content beside the switch.
 */
@Component({
  selector: "app-settings-toggle-row",
  imports: [SettingsRowText, Switch],
  template: `
    <ng-content select="[data-row-icon]" />
    <app-settings-row-text>
      <ng-content select="[data-row-label]" ngProjectAs="[data-row-label]" />
      <ng-content select="[data-row-description]" ngProjectAs="[data-row-description]" />
    </app-settings-row-text>
    <div class="settings-row__control" [class.cfg-default-control]="usingDefault()">
      <ng-content />
      <app-switch
        [label]="switchLabel() ?? label()"
        [description]="note()"
        [(checked)]="checked"
        [accept]="ask"
        [disabled]="disabled()"
        [pending]="pending()"
        [saving]="heldBySaving()"
        [readOnly]="!!readOnly()"
      />
    </div>
  `,
  host: {
    class: "settings-row--toggle",
    "[class.settings-row--held]": "disabled() || pending() || held()",
    "(click)": "press($event)",
  },
  providers: [{ provide: SettingsRowInputs, useExisting: forwardRef(() => SettingsToggleRow) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsToggleRow extends SettingsRowHost {
  readonly checked = model.required<boolean>();
  /** The name of the switch, when `label` is not enough or the label is markup. */
  readonly switchLabel = input<string>();
  readonly disabled = input(false, { transform: flag });
  /** The value is still loading. */
  readonly pending = input(false, { transform: flag });
  /** Asked before a change. `false` refuses it, and the switch goes back. */
  readonly accept = input<(checked: boolean) => boolean>();
  /** The person used the switch. Comes before `accept` and `checkedChange`. */
  readonly act = output<boolean>();

  protected readonly held = computed(() => this.heldBySaving() || Boolean(this.readOnly()));
  /** Spoken with the switch, because a screen reader may skip the text beside it. */
  protected readonly note = computed(() => {
    const reason = this.readOnly();
    return this.error() || (typeof reason === "string" ? reason : "") || undefined;
  });
  private readonly control = viewChild.required(Switch);

  focus(options?: FocusOptions): void {
    this.control().focus(options);
  }

  protected readonly ask = (checked: boolean): boolean => {
    this.act.emit(checked);
    return this.accept()?.(checked) ?? true;
  };

  protected press(event: MouseEvent): void {
    if (event.target instanceof Element && event.target.closest(CONTROLS)) return;
    this.control().click();
  }
}
